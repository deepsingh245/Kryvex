import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@kryvex/ui";

/**
 * Screen title block: icon tile, bold title, one-line subtitle. Shared by
 * the vault, generator and settings screens so they read as one app.
 */
export function PageHero({
  icon: Icon,
  title,
  subtitle,
  tileClassName,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Override the tile color (e.g. per item type). */
  tileClassName?: string;
  /** Trailing content on the title row (e.g. a favorite star). */
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary",
          tileClassName,
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-2xl font-semibold text-foreground">
          {title}
        </h1>
        {subtitle && (
          <div className="mt-0.5 text-sm text-text-secondary">{subtitle}</div>
        )}
      </div>
      {children}
    </div>
  );
}
