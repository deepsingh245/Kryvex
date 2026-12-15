import Image from "next/image";
import { cn } from "@kryvex/ui";

interface LogoProps {
  className?: string;
  markSize?: number;
  showWordmark?: boolean;
  /** e.g. "hidden sm:inline" to drop the wordmark on very narrow headers. */
  wordmarkClassName?: string;
}

/**
 * Kryvex brand mark, shared by marketing, authentication, and vault shells.
 * See KRYVEX_UI_README.md §3.
 */
export function Logo({
  className,
  markSize = 32,
  showWordmark = true,
  wordmarkClassName,
}: LogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Image
        src="/brand/kryvex-mark.png"
        width={markSize}
        height={markSize}
        alt={showWordmark ? "" : "Kryvex"}
        className="kryvex-brand-mark-light shrink-0 object-contain"
      />
      <Image
        src="/brand/kryvex-mark-dark.png"
        width={markSize}
        height={markSize}
        alt={showWordmark ? "" : "Kryvex"}
        className="kryvex-brand-mark-dark shrink-0 object-contain"
      />
      {showWordmark && (
        <span
          className={cn(
            "text-base font-bold tracking-[0.18em] text-foreground",
            wordmarkClassName,
          )}
        >
          KRYVEX
        </span>
      )}
    </div>
  );
}
