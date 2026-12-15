"use client";

import {
  Calendar,
  CalendarClock,
  CreditCard,
  ExternalLink,
  Hash,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Phone,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  Type,
  User,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  AttachmentPreview,
  Badge,
  CopyableTextField,
  iconButtonClasses,
  ITEM_TYPE_FIELD_CONFIG,
  SecretField,
  cn,
} from "@kryvex/ui";
import type { DecryptedVaultItem } from "@kryvex/vault";
import { useAttachment } from "@/hooks/useAttachment";

interface RecoveryCode {
  code: string;
  used: boolean;
}

const ICON_BY_KEY: Record<string, LucideIcon> = {
  username: User,
  fullname: User,
  cardholdername: User,
  email: Mail,
  password: Lock,
  number: CreditCard,
  brand: CreditCard,
  cvv: Hash,
  pin: Hash,
  value: Hash,
  expiry: CalendarClock,
  dateofbirth: Calendar,
  phone: Phone,
  service: Server,
  key: KeyRound,
  token: KeyRound,
  endpoint: Link2,
  body: StickyNote,
  codes: ShieldCheck,
};

const ICON_BY_KIND: Record<string, LucideIcon> = {
  secret: Lock,
  url: Link2,
  email: Mail,
  date: Calendar,
  multiline: StickyNote,
};

function fieldIcon(key: string, kind: string): LucideIcon {
  return ICON_BY_KEY[key.toLowerCase()] ?? ICON_BY_KIND[kind] ?? Type;
}

/**
 * Only http(s) targets become clickable — a stored `javascript:` or `data:`
 * "website" must never turn into a live link. Bare hosts get https://.
 */
function safeExternalUrl(raw: string): string | null {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function InfoCard({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-card px-3.5 py-3">
      <Icon
        className="mt-0.5 h-5 w-5 shrink-0 text-text-secondary"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-text-secondary">{label}</p>
        {children}
      </div>
    </div>
  );
}

function WebsiteCard({ label, url }: { label: string; url: string }) {
  const href = safeExternalUrl(url);
  return (
    <CopyableTextField
      appearance="card"
      icon={Link2}
      label={label}
      value={url}
      readOnly
      actions={
        href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${label.toLowerCase()} in a new tab`}
            className={iconButtonClasses("ghost", "sm")}
          >
            <ExternalLink className="h-4.5 w-4.5" strokeWidth={1.75} />
          </a>
        ) : undefined
      }
    />
  );
}

function AttachmentSection({
  attachmentId,
  label,
}: {
  attachmentId: string;
  label?: string;
}) {
  const { metadata, loading, error, loadContent } = useAttachment(attachmentId);

  const body = loading ? (
    <p className="text-sm text-text-secondary">Loading…</p>
  ) : error || !metadata ? (
    <p role="alert" className="text-sm text-destructive">
      {error ?? "Unable to load this attachment."}
    </p>
  ) : (
    <AttachmentPreview
      fileName={metadata.fileName}
      mimeType={metadata.mimeType}
      sizeBytes={metadata.sizeBytes}
      onRequestContent={loadContent}
    />
  );

  if (!label) return body;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-text-secondary">
        {label}
      </span>
      {body}
    </div>
  );
}

/**
 * The field-by-field body of an item (tags, attachments, typed fields, notes,
 * custom fields). Shared by the item detail page and the desktop dashboard's
 * detail pane so the two never disagree about what an item looks like.
 */
export function ItemDetailBody({
  item,
  clipboardClearSeconds,
  wide = false,
}: {
  item: DecryptedVaultItem;
  clipboardClearSeconds?: number | undefined;
  wide?: boolean | undefined;
}) {
  if (item.decryptFailed) {
    return (
      <p role="alert" className="text-sm text-destructive">
        This item could not be decrypted. It may be corrupted or from an
        incompatible version.
      </p>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5",
        wide && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-3",
      )}
    >
      {item.content.tags.length > 0 && (
        <div className={cn("flex flex-wrap gap-2", wide && "lg:col-span-2")}>
          {item.content.tags.map((tag) => (
            <Badge key={tag} variant="neutral">
              {tag}
            </Badge>
          ))}
        </div>
      )}

      {(item.content.type === "image" ||
        item.content.type === "pdf" ||
        item.content.type === "file") && (
        <AttachmentSection attachmentId={item.content.attachmentId} />
      )}

      {item.content.type === "governmentId" && (
        <div className={cn("flex flex-col gap-4", wide && "lg:col-span-2")}>
          <AttachmentSection
            label="Front"
            attachmentId={item.content.frontAttachmentId}
          />
          {item.content.backAttachmentId && (
            <AttachmentSection
              label="Back"
              attachmentId={item.content.backAttachmentId}
            />
          )}
        </div>
      )}

      {/* Reuses ITEM_TYPE_FIELD_CONFIG (the same source that drives
              ItemForm) so the detail view and the edit form never disagree
              about field labels/kinds. Empty for image/pdf/file — see
              AttachmentSection above instead. */}
      {ITEM_TYPE_FIELD_CONFIG[item.type].map((field) => {
        const value = (item.content as unknown as Record<string, unknown>)[
          field.key
        ];
        if (value === undefined || value === "") return null;
        const icon = fieldIcon(field.key, field.kind);

        switch (field.kind) {
          case "secret":
            return (
              <SecretField
                key={field.key}
                appearance="card"
                icon={icon}
                label={field.label}
                value={String(value)}
                readOnly
                clipboardClearSeconds={clipboardClearSeconds}
              />
            );
          case "multiUrl": {
            const urls = (value as string[]).filter(Boolean);
            return urls.map((url, i) => (
              <WebsiteCard
                key={`${field.key}-${i}`}
                label={urls.length > 1 ? `Website ${i + 1}` : "Website"}
                url={url}
              />
            ));
          }
          case "codeList":
            return (
              <InfoCard key={field.key} icon={icon} label={field.label}>
                <ul className="flex flex-col gap-0.5 font-mono text-sm">
                  {(value as RecoveryCode[]).map((c, i) => (
                    <li
                      key={i}
                      className={c.used ? "text-text-muted line-through" : ""}
                    >
                      {c.code}
                      {c.used && <span className="sr-only"> (used)</span>}
                    </li>
                  ))}
                </ul>
              </InfoCard>
            );
          case "multiline":
            return (
              <InfoCard key={field.key} icon={icon} label={field.label}>
                <p className="whitespace-pre-wrap text-[15px] text-foreground">
                  {String(value)}
                </p>
              </InfoCard>
            );
          case "boolean":
            return (
              <InfoCard key={field.key} icon={icon} label={field.label}>
                <p className="text-[15px] font-medium text-foreground">
                  {value ? "Yes" : "No"}
                </p>
              </InfoCard>
            );
          default:
            return (
              <CopyableTextField
                key={field.key}
                appearance="card"
                icon={icon}
                label={field.label}
                value={String(value)}
                readOnly
              />
            );
        }
      })}

      {item.content.notes && (
        <InfoCard icon={StickyNote} label="Notes">
          <p className="whitespace-pre-wrap text-[15px] text-foreground">
            {item.content.notes}
          </p>
        </InfoCard>
      )}

      {item.content.customFields.map((field) => {
        if (!field.value) return null;
        if (field.type === "secret" || field.type === "totp") {
          return (
            <SecretField
              key={field.id}
              appearance="card"
              icon={KeyRound}
              label={field.label}
              value={field.value}
              readOnly
              clipboardClearSeconds={clipboardClearSeconds}
            />
          );
        }
        if (field.type === "multiline" || field.type === "boolean") {
          return (
            <InfoCard
              key={field.id}
              icon={SlidersHorizontal}
              label={field.label}
            >
              <p className="whitespace-pre-wrap text-[15px] text-foreground">
                {field.type === "boolean"
                  ? field.value === "true"
                    ? "Yes"
                    : "No"
                  : field.value}
              </p>
            </InfoCard>
          );
        }
        if (field.type === "url") {
          return (
            <WebsiteCard key={field.id} label={field.label} url={field.value} />
          );
        }
        return (
          <CopyableTextField
            key={field.id}
            appearance="card"
            icon={fieldIcon(field.label.toLowerCase(), field.type)}
            label={field.label}
            value={field.value}
            readOnly
          />
        );
      })}
    </div>
  );
}
