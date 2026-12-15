import type { ItemContent } from "@kryvex/types";
import { itemContentSchema } from "@kryvex/validation";

export type CsvSource = "chrome" | "firefox" | "bitwarden" | "1password";
export interface ImportedEntry {
  content: ItemContent;
  favorite: boolean;
  sourceRow: number;
}
export interface CsvImportPreview {
  source: CsvSource;
  entries: ImportedEntry[];
  warnings: string[];
}

/** RFC-4180 quoting, including embedded newlines and doubled quotes. */
function rowsOf(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i]!;
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && csv[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else if (char === '"') throw new Error("Malformed CSV quoting.");
    else field += char;
  }
  if (quoted) throw new Error("Unclosed quoted CSV field.");
  row.push(field);
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

const truthy = (value: string) => /^(1|true|yes)$/i.test(value.trim());

export function parsePasswordCsv(csv: string): CsvImportPreview {
  if (new TextEncoder().encode(csv).length > 5_000_000)
    throw new Error("CSV exceeds the 5 MB limit.");
  const rows = rowsOf(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new Error("CSV has no entries.");
  if (rows.length > 10_001)
    throw new Error("CSV exceeds the 10,000-row limit.");
  const headers = rows[0]!.map((h) => h.trim().toLowerCase());
  if (new Set(headers).size !== headers.length)
    throw new Error("CSV has duplicate column names.");
  const has = (name: string) => headers.includes(name);
  let source: CsvSource;
  if (has("login_uri") && has("login_username") && has("login_password"))
    source = "bitwarden";
  else if (has("title") && (has("website") || has("url")) && has("password"))
    source = "1password";
  else if (has("url") && has("username") && has("password"))
    source = has("httprealm") || has("formactionorigin") ? "firefox" : "chrome";
  else
    throw new Error(
      "Unsupported CSV columns. Choose an export from Chrome, Firefox, Bitwarden, or 1Password.",
    );

  const entries: ImportedEntry[] = [];
  const warnings: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length !== headers.length) {
      warnings.push(`Row ${i + 1}: wrong column count.`);
      continue;
    }
    const getRaw = (name: string) => row[headers.indexOf(name)] ?? "";
    const get = (name: string) => getRaw(name).trim();
    const title =
      (source === "bitwarden"
        ? get("name")
        : source === "1password"
          ? get("title")
          : get("name")) ||
      get(
        source === "bitwarden"
          ? "login_uri"
          : source === "1password"
            ? has("website")
              ? "website"
              : "url"
            : "url",
      ) ||
      `Imported item ${i}`;
    if (source === "bitwarden" && (get("fields") || truthy(get("reprompt")))) {
      warnings.push(
        `Row ${i + 1}: custom fields or reprompt protection cannot be preserved.`,
      );
      continue;
    }
    if (
      source === "1password" &&
      truthy(get("archived") || get("archived status"))
    ) {
      warnings.push(`Row ${i + 1}: archived item skipped.`);
      continue;
    }
    const favorite =
      source === "bitwarden" || source === "1password"
        ? truthy(get("favorite") || get("favorite status"))
        : false;
    const tags =
      source === "1password"
        ? get("tags")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : source === "bitwarden" && get("folder")
          ? [get("folder")]
          : [];
    const notes =
      source === "bitwarden" || source === "1password"
        ? getRaw("notes")
        : getRaw("note");
    let content: ItemContent;
    if (source === "bitwarden" && get("type").toLowerCase() === "note") {
      content = {
        type: "secureNote",
        title,
        body: notes,
        tags,
        customFields: [],
      };
    } else if (
      source === "bitwarden" &&
      get("type").toLowerCase() !== "login"
    ) {
      warnings.push(`Row ${i + 1}: unsupported Bitwarden item type.`);
      continue;
    } else {
      const url =
        source === "bitwarden"
          ? get("login_uri")
          : source === "1password"
            ? get(has("website") ? "website" : "url")
            : get("url");
      const username =
        source === "bitwarden" ? getRaw("login_username") : getRaw("username");
      const password =
        source === "bitwarden" ? getRaw("login_password") : getRaw("password");
      const totpValue =
        source === "bitwarden"
          ? get("login_totp")
          : source === "1password"
            ? get("one-time password") || get("otpauth")
            : "";
      let totp = totpValue;
      if (totpValue.toLowerCase().startsWith("otpauth://")) {
        try {
          totp = new URL(totpValue).searchParams.get("secret") ?? "";
        } catch {
          totp = "";
        }
        if (!totp) {
          warnings.push(`Row ${i + 1}: invalid one-time password URL.`);
          continue;
        }
      }
      content = {
        type: "login",
        title,
        username,
        password,
        websites: url ? [url] : [],
        tags,
        customFields: [],
        ...(notes ? { notes } : {}),
        ...(totp ? { totp: { secret: totp } } : {}),
      };
    }
    const parsed = itemContentSchema.safeParse(content);
    if (!parsed.success) {
      warnings.push(`Row ${i + 1}: invalid item.`);
      continue;
    }
    entries.push({ content: parsed.data, favorite, sourceRow: i + 1 });
  }
  return { source, entries, warnings };
}

export function importMatchKey(content: ItemContent): string {
  const identity =
    content.type === "login"
      ? `${content.username}\u0000${content.websites[0] ?? ""}`
      : content.type === "email"
        ? content.email
        : "";
  return `${content.type}\u0000${content.title}\u0000${identity}`
    .toLowerCase()
    .trim();
}
