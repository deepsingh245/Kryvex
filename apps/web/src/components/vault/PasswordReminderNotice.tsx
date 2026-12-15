import Link from "next/link";
import { Alert } from "@kryvex/ui";
import type { DecryptedVaultItem } from "@kryvex/vault";

export function PasswordReminderNotice({
  items,
}: {
  items: DecryptedVaultItem[];
}) {
  if (items.length === 0) return null;
  return (
    <Alert variant="warning">
      <div className="flex flex-col gap-2">
        <p>
          {items.length} saved{" "}
          {items.length === 1 ? "password is" : "passwords are"} due for a
          180-day review.
        </p>
        <ul className="max-h-36 space-y-1 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/item/${item.id}`}
                className="font-medium underline underline-offset-2"
              >
                {item.decryptFailed ? "Credential" : item.content.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Alert>
  );
}
