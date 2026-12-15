/**
 * Return-to-page support for auth redirects. The `next` query value is
 * attacker-controllable (anyone can craft a sign-in link), so only same-
 * origin, path-only targets survive — never another origin, a protocol-
 * relative `//host`, or a backslash variant browsers normalize to one.
 */

const BASE = "https://kryvex.invalid";

// Landing back on an auth page after authenticating would loop or no-op.
const AUTH_PAGES = ["/sign-in", "/sign-up", "/unlock", "/welcome", "/recover"];

export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 512) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return null;
  }
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  if (
    AUTH_PAGES.some(
      (page) => url.pathname === page || url.pathname.startsWith(`${page}/`),
    )
  ) {
    return null;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The validated `next` of the current URL, or `/`. Client-only. */
export function nextFromLocation(): string {
  if (typeof window === "undefined") return "/";
  return (
    safeNextPath(new URLSearchParams(window.location.search).get("next")) ?? "/"
  );
}

/** `/sign-in?next=/settings` — omits `next` when it would just be `/`. */
export function withNextParam(target: string, next: string | null): string {
  const safe = safeNextPath(next);
  if (!safe || safe === "/") return target;
  return `${target}?next=${encodeURIComponent(safe)}`;
}
