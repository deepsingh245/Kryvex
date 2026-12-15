import Link from "next/link";
import { ArrowLeft } from "lucide-react";

// Top-left "go back" affordance shared by every sub-page, so back navigation
// sits in the same place everywhere. A 44px square on phones (native-app
// style); the text label joins it from sm up.
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="inline-flex h-11 min-w-11 w-fit items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-text-secondary transition-[color,background-color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-foreground active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:w-11 max-sm:px-0"
    >
      <ArrowLeft className="h-4.5 w-4.5 shrink-0" strokeWidth={1.75} />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}
