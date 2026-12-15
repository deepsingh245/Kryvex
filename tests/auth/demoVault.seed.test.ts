/** Local manual-test vault. Run only through scripts/demo-emulator.mjs. */
import "fake-indexeddb/auto";
import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import {
  DEFAULT_KDF_PARAMS,
  bytesToHex,
  deriveAuthAndStretchedKey,
  deriveKdfMaterial,
  encryptBytes,
  generateKdfSalt,
  generateKey,
  wipeBytes,
} from "@kryvex/crypto";
import {
  createAttachmentDocument,
  createUserProfileDocument,
  createVaultItem,
  initializeKryvexFirebase,
  signUpWithAuthSecret,
  uploadAttachmentBlob,
} from "@kryvex/firebase";
import type { ItemContent } from "@kryvex/types";
import {
  attachmentEnvelopeToBlob,
  decryptItemContent,
  encryptAttachment,
  encryptItemContent,
} from "@kryvex/vault";

const email = "demo@kryvex.test";
const masterPassword = "KryvexDemo2026!";
const seedRun = process.env.KRYVEX_DEMO_SEED === "true";

const services = initializeKryvexFirebase(
  {
    apiKey: "demo-api-key",
    authDomain: "demo-kryvex.firebaseapp.com",
    projectId: "demo-kryvex",
    storageBucket: "demo-kryvex.appspot.com",
    appId: "demo-app-id",
  },
  { useEmulator: "true", host: "127.0.0.1" },
);

afterAll(async () => services.auth.signOut());

const field = (
  label: string,
  type: "text" | "secret" | "url" | "date",
  value: string,
) => ({ id: randomUUID(), label, type, value });
const common = (
  title: string,
  tags: string[],
  notes: string,
  pinned = false,
) => ({ title, tags, notes, pinned, customFields: [] });

const items: ItemContent[] = [
  {
    ...common(
      "Acme demo login",
      ["demo", "work"],
      "Fake service for testing login fields.",
      true,
    ),
    type: "login",
    username: "alex.demo",
    password: "DemoLogin!2026",
    passwordChangedOn: "2026-01-15",
    websites: ["https://example.com/login"],
    totp: {
      secret: "JBSWY3DPEHPK3PXP",
      issuer: "Acme Demo",
      account: "alex.demo",
    },
    customFields: [field("Account ID", "text", "ACME-1001")],
  },
  {
    ...common("Mailbox demo", ["demo", "personal"], "Example email account."),
    type: "email",
    email: "alex@example.com",
    password: "DemoEmail!2026",
    passwordChangedOn: "2026-02-10",
  },
  {
    ...common(
      "Travel checklist",
      ["demo", "travel"],
      "A secure note with multiple lines.",
    ),
    type: "secureNote",
    body: "Passport copy saved\nTickets confirmed\nEmergency contact: Example Contact",
  },
  {
    ...common(
      "Alex Example identity",
      ["demo", "personal"],
      "All details are fictional.",
    ),
    type: "identity",
    fullName: "Alex Example",
    dateOfBirth: "1990-04-12",
    email: "alex@example.com",
    phone: "+1 555 010 2345",
    address: {
      line1: "123 Example Street",
      city: "Example City",
      state: "CA",
      postalCode: "90000",
      country: "US",
    },
    idNumbers: [field("Member number", "secret", "DEMO-0001")],
  },
  {
    ...common(
      "Demo payment card",
      ["demo", "finance"],
      "Not a real payment card.",
    ),
    type: "card",
    cardholderName: "ALEX EXAMPLE",
    number: "4111111111111111",
    expiry: "12/30",
    cvv: "123",
    pin: "0000",
    brand: "Visa",
  },
  {
    ...common("Demo door PIN", ["demo", "home"], "Fictional access code."),
    type: "pin",
    value: "2468",
  },
  {
    ...common(
      "Example API key",
      ["demo", "work"],
      "No live service accepts this key.",
      true,
    ),
    type: "apiKey",
    service: "Example API",
    key: "demo_key_not_valid_123456",
    token: "demo_token_not_valid",
    endpoint: "https://api.example.com/v1",
  },
  {
    ...common(
      "Recovery codes",
      ["demo", "security"],
      "These are not real recovery codes.",
    ),
    type: "recoveryCodes",
    service: "Example Account",
    codes: [
      { code: "DEMO-1111-2222", used: false },
      { code: "DEMO-3333-4444", used: true },
      { code: "DEMO-5555-6666", used: false },
    ],
  },
  {
    ...common("Demo image", ["demo", "files"], "Tiny local sample image."),
    type: "image",
    attachmentId: "",
  },
  {
    ...common(
      "Demo PDF",
      ["demo", "files"],
      "Sample PDF for preview and download.",
    ),
    type: "pdf",
    attachmentId: "",
  },
  {
    ...common("Demo text file", ["demo", "files"], "Sample text attachment."),
    type: "file",
    attachmentId: "",
  },
  {
    ...common(
      "Demo government ID",
      ["demo", "identity"],
      "Fictional front and back samples.",
    ),
    type: "governmentId",
    frontAttachmentId: "",
    backAttachmentId: "",
  },
  {
    ...common(
      "Custom project record",
      ["demo", "work"],
      "Shows custom fields.",
    ),
    type: "custom",
    customFields: [
      field("Project", "text", "Aurora"),
      field("Portal", "url", "https://example.com/project"),
      field("Review date", "date", "2026-06-01"),
      field("Access phrase", "secret", "demo-only-phrase"),
    ],
  },
];

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=",
    "base64",
  ),
);
const text = new TextEncoder().encode(
  "Kryvex demo attachment. This file contains only fake data.\n",
);

function pdf(): Uint8Array {
  const pdfText = "BT /F1 16 Tf 30 120 Td (Kryvex demo PDF) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(pdfText)} >>\nstream\n${pdfText}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1))
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

async function attach(
  uid: string,
  vek: Uint8Array,
  itemId: string,
  name: string,
  mimeType: string,
  bytes: Uint8Array,
) {
  const id = randomUUID();
  const { wrappedAttachmentKey, encryptedData, encryptedFileName } =
    encryptAttachment(vek, bytes, name);
  await uploadAttachmentBlob(
    services.storage,
    uid,
    id,
    attachmentEnvelopeToBlob(encryptedData),
  );
  await createAttachmentDocument(services.firestore, uid, id, {
    id,
    ownerId: uid,
    itemId,
    revision: 0,
    deleted: false,
    wrappedAttachmentKey,
    encryptedFileName,
    mimeType,
    sizeBytes: bytes.length,
    storagePath: `users/${uid}/attachments/${id}`,
  });
  return id;
}

it.skipIf(!seedRun)(
  "seeds one complete encrypted demo item per type only once",
  async () => {
    const salt = generateKdfSalt();
    const { masterKey } = await deriveKdfMaterial(
      masterPassword,
      salt,
      DEFAULT_KDF_PARAMS,
    );
    const { authSecret, stretchedMasterKey } =
      deriveAuthAndStretchedKey(masterKey);
    wipeBytes(masterKey);
    let uid: string;
    try {
      uid = (await signUpWithAuthSecret(services.auth, email, authSecret)).uid;
    } catch (error) {
      wipeBytes(stretchedMasterKey);
      if ((error as { code?: string }).code === "auth/email-already-in-use") {
        console.log("Demo account already exists; leaving its data unchanged.");
        return;
      }
      throw error;
    }
    const vek = generateKey();
    try {
      await createUserProfileDocument(services.firestore, uid, {
        email,
        kdfSalt: bytesToHex(salt),
        kdfParams: DEFAULT_KDF_PARAMS,
        protectedVaultKey: encryptBytes(stretchedMasterKey, vek),
        settings: {
          autoLockMinutes: 5,
          clipboardClearSeconds: 30,
          biometricUnlockEnabled: false,
        },
      });
      for (const original of items) {
        const id = randomUUID();
        let content: ItemContent = original;
        const refs: string[] = [];
        if (
          original.type === "image" ||
          original.type === "pdf" ||
          original.type === "file"
        ) {
          const [name, mime, bytes] =
            original.type === "image"
              ? (["demo.png", "image/png", png] as const)
              : original.type === "pdf"
                ? (["demo.pdf", "application/pdf", pdf()] as const)
                : (["demo.txt", "text/plain", text] as const);
          const attachmentId = await attach(uid, vek, id, name, mime, bytes);
          refs.push(attachmentId);
          content = { ...original, attachmentId };
        } else if (original.type === "governmentId") {
          const frontAttachmentId = await attach(
            uid,
            vek,
            id,
            "demo-id-front.png",
            "image/png",
            png,
          );
          const backAttachmentId = await attach(
            uid,
            vek,
            id,
            "demo-id-back.png",
            "image/png",
            png,
          );
          refs.push(frontAttachmentId, backAttachmentId);
          content = { ...original, frontAttachmentId, backAttachmentId };
        }
        const encrypted = encryptItemContent(vek, content);
        expect(
          decryptItemContent(
            vek,
            encrypted.wrappedItemKey,
            encrypted.encryptedData,
          ).type,
        ).toBe(content.type);
        await createVaultItem(services.firestore, uid, id, {
          id,
          ownerId: uid,
          type: content.type,
          revision: 0,
          deleted: false,
          favorite: content.type === "login" || content.type === "card",
          attachmentRefs: refs,
          ...encrypted,
        });
      }
      console.log(
        `Seeded ${items.length} demo items with five encrypted attachments.`,
      );
    } finally {
      wipeBytes(stretchedMasterKey);
      wipeBytes(vek);
    }
  },
  120_000,
);
