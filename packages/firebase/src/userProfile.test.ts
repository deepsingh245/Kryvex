import { beforeEach, describe, expect, it, vi } from "vitest";

const { currentRevision, update } = vi.hoisted(() => ({
  currentRevision: { value: 0 },
  update: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: (_firestore: unknown, ...parts: string[]) => parts.join("/"),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  serverTimestamp: vi.fn(),
  setDoc: vi.fn(),
  runTransaction: async (
    _firestore: unknown,
    callback: (transaction: unknown) => Promise<void>,
  ) =>
    callback({
      get: async () => ({
        exists: () => true,
        data: () => ({ sidebarLayoutRevision: currentRevision.value }),
      }),
      update,
    }),
}));

const { saveEncryptedSidebarLayout, SidebarLayoutConflictError } =
  await import("./userProfile");
const envelope = {
  v: 1 as const,
  alg: "AES-256-GCM" as const,
  nonce: "n",
  ciphertext: "c",
};

describe("saveEncryptedSidebarLayout", () => {
  beforeEach(() => {
    currentRevision.value = 0;
    update.mockReset();
  });

  it("writes only ciphertext with the next revision", async () => {
    await saveEncryptedSidebarLayout({} as never, "alice", 0, envelope);
    expect(update).toHaveBeenCalledWith("users/alice", {
      sidebarLayout: envelope,
      sidebarLayoutRevision: 1,
    });
  });

  it("rejects a concurrent edit before writing", async () => {
    currentRevision.value = 2;
    await expect(
      saveEncryptedSidebarLayout({} as never, "alice", 1, envelope),
    ).rejects.toBeInstanceOf(SidebarLayoutConflictError);
    expect(update).not.toHaveBeenCalled();
  });
});
