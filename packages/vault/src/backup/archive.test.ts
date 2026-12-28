import { describe, expect, it } from "vitest";
import {
  createBackupArchive,
  createBackupArchiveBytes,
  openBackupArchive,
} from "./archive";

describe("encrypted Kryvex backup", () => {
  const password = "correct horse battery staple";
  const item = {
    content: {
      type: "file" as const,
      title: "Private file",
      tags: [],
      customFields: [],
      pinned: true,
      attachmentId: "old-file",
    },
    favorite: true,
    attachments: [
      {
        originalId: "old-file",
        name: "private.txt",
        mimeType: "text/plain",
        bytes: new TextEncoder().encode("secret attachment"),
      },
    ],
  };

  it("round trips an item, pin, favorite, and attachment", async () => {
    const blob = (await createBackupArchive(
      [
        item,
        {
          content: {
            type: "login",
            title: "Account",
            username: "alice",
            password: "secret",
            passwordChangedOn: "2025-01-01",
            websites: [],
            tags: [],
            customFields: [],
          },
          favorite: false,
          attachments: [],
        },
      ],
      password,
    ))!;
    const opened = await openBackupArchive(
      new File([blob], "vault.kryvex"),
      password,
    );
    expect(opened.items[0]).toMatchObject({
      favorite: true,
      content: { title: "Private file", pinned: true },
    });
    expect(opened.items[1]?.content).toMatchObject({
      passwordChangedOn: "2025-01-01",
    });
    expect(
      new TextDecoder().decode(
        await opened.readAttachment(opened.items[0]!.attachments[0]!.entry),
      ),
    ).toBe("secret attachment");
    await opened.close();
  }, 60_000);

  it("restores an encrypted sidebar layout alongside items", async () => {
    const sidebarLayout = {
      version: 1 as const,
      links: [{ id: "t1", kind: "tag" as const, value: "kryvex" }],
      groups: [{ id: "g1", name: "Work", links: [] }],
    };
    const blob = (await createBackupArchive(
      [],
      password,
      undefined,
      sidebarLayout,
    ))!;
    expect(await blob.text()).not.toContain("Work");
    const opened = await openBackupArchive(
      new File([blob], "vault.kryvex"),
      password,
    );
    expect(opened.sidebarLayout).toEqual(sidebarLayout);
    await opened.close();
  }, 60_000);

  it("rejects the wrong password without exposing content", async () => {
    const blob = (await createBackupArchive(
      [
        {
          content: {
            type: "secureNote",
            title: "Note",
            body: "secret",
            tags: [],
            customFields: [],
          },
          favorite: false,
          attachments: [],
        },
      ],
      password,
    ))!;
    await expect(
      openBackupArchive(new File([blob], "vault.kryvex"), "wrong password"),
    ).rejects.toThrow("Unable to open backup");
  }, 60_000);

  it("writes a portable archive to a stream", async () => {
    const chunks: Uint8Array[] = [];
    const stream = new WritableStream<Uint8Array>({
      write(chunk) {
        chunks.push(chunk.slice());
      },
    });
    const output = await createBackupArchive(
      [
        {
          content: {
            type: "secureNote",
            title: "Note",
            body: "secret",
            tags: [],
            customFields: [],
          },
          favorite: false,
          attachments: [],
        },
      ],
      password,
      stream,
    );
    expect(output).toBeNull();
    const blob = new Blob(
      chunks.map((chunk) => chunk.slice().buffer as ArrayBuffer),
    );
    const opened = await openBackupArchive(
      new File([blob], "streamed.kryvex"),
      password,
    );
    expect(opened.items[0]?.content.title).toBe("Note");
    await opened.close();
  }, 60_000);

  it("round trips through the in-memory bytes path used on mobile", async () => {
    const bytes = await createBackupArchiveBytes(
      [
        {
          ...item,
          attachments: item.attachments.map((a) => ({
            ...a,
            bytes: new TextEncoder().encode("secret attachment"),
          })),
        },
      ],
      password,
    );
    const opened = await openBackupArchive(bytes, password);
    expect(opened.items[0]?.content.title).toBe("Private file");
    const entry = opened.items[0]!.attachments[0]!.entry;
    expect(new TextDecoder().decode(await opened.readAttachment(entry))).toBe(
      "secret attachment",
    );
    await opened.close();
    await expect(
      openBackupArchive(bytes, "wrong password!!"),
    ).rejects.toThrow();
  }, 90_000);
});
