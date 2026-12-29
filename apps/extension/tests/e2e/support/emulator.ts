import {
  bytesToHex,
  deriveAuthAndStretchedKey,
  deriveKdfMaterial,
  encryptBytes,
  generateKdfSalt,
  generateKey,
} from "@kryvex/crypto";
import type {
  ItemContent,
  KdfParams,
  LoginContent,
  VaultItemDocument,
} from "@kryvex/types";
import { decryptItemContent, encryptItemContent } from "@kryvex/vault";
import { randomUUID } from "node:crypto";

const PROJECT = "demo-kryvex";
const AUTH = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
const FIRESTORE = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
// The emulator's administrator token: bypasses security rules, test-only.
const ADMIN = { authorization: "Bearer owner" };

/** Cheap parameters keep tests fast. Rules refuse them for real accounts. */
const TEST_KDF: KdfParams = {
  memoryKiB: 64,
  iterations: 1,
  parallelism: 1,
  version: 0x13,
};

type FirestoreValue = Record<string, unknown>;

function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return { integerValue: String(value) };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  return { mapValue: { fields: encodeFields(value as object) } };
}

function encodeFields(value: object): Record<string, FirestoreValue> {
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, encodeValue(child)]),
  );
}

function decodeValue(value: FirestoreValue): unknown {
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) {
    const list = value.arrayValue as { values?: FirestoreValue[] };
    return (list.values ?? []).map(decodeValue);
  }
  if ("mapValue" in value) {
    const map = value.mapValue as { fields?: Record<string, FirestoreValue> };
    return decodeFields(map.fields ?? {});
  }
  return null;
}

function decodeFields(
  fields: Record<string, FirestoreValue>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, child]) => [key, decodeValue(child)]),
  );
}

async function request(url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });
  if (!response.ok) {
    throw new Error(`${init.method} ${url}: ${await response.text()}`);
  }
  return response.json();
}

async function writeDocument(path: string, data: object): Promise<void> {
  await request(`${FIRESTORE}/${path}`, {
    method: "PATCH",
    headers: ADMIN,
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
}

export async function emulatorIsRunning(): Promise<boolean> {
  try {
    await Promise.all([
      fetch("http://127.0.0.1:9099/"),
      fetch("http://127.0.0.1:8080/"),
      fetch("http://127.0.0.1:5001/"),
    ]);
    return true;
  } catch {
    return false;
  }
}

export interface TestAccount {
  uid: string;
  email: string;
  masterPassword: string;
  vaultKey: Uint8Array;
  /** Stores an item exactly as another Kryvex client would. */
  addItem(content: ItemContent): Promise<string>;
  /** Simulates an edit made on another device. */
  updateItem(id: string, content: ItemContent): Promise<void>;
  items(): Promise<(VaultItemDocument & { content: ItemContent })[]>;
  /** Logins saved for this website, decrypted. */
  loginsFor(website: string): Promise<SavedLogin[]>;
  profile(): Promise<Record<string, unknown>>;
  /** Changes the master password the way another Kryvex client does. */
  changeMasterPassword(
    next: string,
    /** Where that client got to before it was interrupted. */
    reached: "staged" | "applied" | "finished",
  ): Promise<void>;
}

export type SavedLogin = Omit<VaultItemDocument, "type"> & {
  content: LoginContent;
};

export function login(
  website: string,
  username: string,
  password: string,
  title = new URL(website).hostname,
): LoginContent {
  return {
    type: "login",
    title,
    username,
    password,
    websites: [website],
    tags: [],
    customFields: [],
  };
}

async function deriveCredentials(masterPassword: string) {
  const salt = generateKdfSalt();
  const { masterKey } = await deriveKdfMaterial(masterPassword, salt, TEST_KDF);
  const { authSecret, stretchedMasterKey } =
    deriveAuthAndStretchedKey(masterKey);
  return {
    authSecret,
    /** The profile fields that let this password open the vault. */
    wrap: (vaultKey: Uint8Array) => ({
      kdfSalt: bytesToHex(salt),
      kdfParams: TEST_KDF,
      protectedVaultKey: encryptBytes(stretchedMasterKey, vaultKey),
    }),
  };
}

export async function createAccount(
  settings: Record<string, unknown> = {},
): Promise<TestAccount> {
  const email = `e2e-${randomUUID()}@kryvex.test`;
  const masterPassword = `Master-${randomUUID()}!A1`;
  const vaultKey = generateKey();
  const credentials = await deriveCredentials(masterPassword);

  const { localId: uid } = (await request(
    `${AUTH}/accounts:signUp?key=demo-api-key`,
    {
      method: "POST",
      body: JSON.stringify({ email, password: credentials.authSecret }),
    },
  )) as { localId: string };

  await writeDocument(`users/${uid}`, {
    uid,
    email,
    ...credentials.wrap(vaultKey),
    settings: {
      autoLockMinutes: 15,
      clipboardClearSeconds: 30,
      biometricUnlockEnabled: false,
      ...settings,
    },
    createdAt: new Date(),
  });

  async function readItems() {
    const list = (await request(
      `${FIRESTORE}/users/${uid}/items?pageSize=300`,
      { method: "GET", headers: ADMIN },
    )) as { documents?: { fields: Record<string, FirestoreValue> }[] };
    return (list.documents ?? []).map((entry) => {
      const doc = decodeFields(entry.fields) as unknown as VaultItemDocument;
      return {
        ...doc,
        content: decryptItemContent(
          vaultKey,
          doc.wrappedItemKey,
          doc.encryptedData,
        ),
      };
    });
  }

  async function putItem(id: string, revision: number, content: ItemContent) {
    await writeDocument(`users/${uid}/items/${id}`, {
      id,
      ownerId: uid,
      type: content.type,
      revision,
      createdAt: new Date(),
      updatedAt: new Date(),
      deleted: false,
      favorite: false,
      ...encryptItemContent(vaultKey, content),
      attachmentRefs: [],
    });
  }

  async function readProfile(): Promise<Record<string, unknown>> {
    const doc = (await request(`${FIRESTORE}/users/${uid}`, {
      method: "GET",
      headers: ADMIN,
    })) as { fields: Record<string, FirestoreValue> };
    return decodeFields(doc.fields);
  }

  /** Overwrites only the named top-level fields. */
  async function patchProfile(data: Record<string, unknown>): Promise<void> {
    const mask = Object.keys(data)
      .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
      .join("&");
    await writeDocument(`users/${uid}?${mask}`, data);
  }

  return {
    uid,
    email,
    masterPassword,
    vaultKey,
    async addItem(content) {
      const id = randomUUID();
      await putItem(id, 0, content);
      return id;
    },
    async updateItem(id, content) {
      const current = (await readItems()).find((item) => item.id === id);
      await putItem(id, (current?.revision ?? 0) + 1, content);
    },
    items: readItems,
    async loginsFor(website) {
      return (await readItems()).flatMap(({ content, ...doc }) =>
        content.type === "login" && content.websites.includes(website)
          ? [{ ...doc, content }]
          : [],
      );
    },
    profile: readProfile,
    async changeMasterPassword(next, reached) {
      const changed = await deriveCredentials(next);
      const wrapped = changed.wrap(vaultKey);
      if (reached !== "finished") {
        await patchProfile({ pendingCredentialChange: wrapped });
      }
      if (reached !== "staged") {
        await request(`${AUTH}/projects/${PROJECT}/accounts:update`, {
          method: "POST",
          headers: ADMIN,
          body: JSON.stringify({ localId: uid, password: changed.authSecret }),
        });
      }
      if (reached === "finished") {
        const epoch = Number((await readProfile()).credentialEpoch ?? 0);
        await patchProfile({ ...wrapped, credentialEpoch: epoch + 1 });
      }
    },
  };
}
