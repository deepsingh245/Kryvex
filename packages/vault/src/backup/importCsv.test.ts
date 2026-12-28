import { describe, expect, it } from "vitest";
import { importMatchKey, parsePasswordCsv } from "./importCsv";

describe("password CSV import", () => {
  it("parses Chrome quoting and preserves whitespace in passwords", () => {
    const preview = parsePasswordCsv(
      'name,url,username,password,note\r\n"Bank, Main",https://bank.example,alice,"  pass,word  ","line 1\nline 2"',
    );
    expect(preview.source).toBe("chrome");
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0]?.content).toMatchObject({
      type: "login",
      title: "Bank, Main",
      password: "  pass,word  ",
      notes: "line 1\nline 2",
    });
  });

  it("recognizes Firefox, Bitwarden notes, and 1Password", () => {
    expect(
      parsePasswordCsv("url,username,password,httpRealm\nhttps://site,me,pw,")
        .source,
    ).toBe("firefox");
    const bitwarden = parsePasswordCsv(
      "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\nWork,1,note,Reminder,private,,,,,,\n,,card,Unsupported,,,,,,,,",
    );
    expect(bitwarden.entries[0]).toMatchObject({
      favorite: true,
      content: { type: "secureNote", title: "Reminder" },
    });
    expect(bitwarden.warnings).toHaveLength(1);
    const onePassword = parsePasswordCsv(
      "Title,Url,Username,Password,Favorite status,OTPAuth,Notes\nExample,https://example.test,me,pw,true,otpauth://totp/Example?secret=ABC123,hello",
    );
    expect(onePassword.source).toBe("1password");
    expect(onePassword.entries[0]).toMatchObject({
      favorite: true,
      content: { totp: { secret: "ABC123" } },
    });
  });

  it("rejects malformed CSV and matches case-insensitively", () => {
    expect(() =>
      parsePasswordCsv('name,url,username,password\n"broken'),
    ).toThrow();
    const a = {
      type: "login" as const,
      title: "Example",
      username: "Alice",
      websites: ["https://example.test"],
      password: "one",
      tags: [],
      customFields: [],
    };
    expect(importMatchKey(a)).toBe(
      importMatchKey({
        ...a,
        title: "example",
        username: "alice",
        password: "two",
      }),
    );
  });
});
