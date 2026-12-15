import * as React from "react";
import { cn } from "../../lib/utils";

type IconButtonVariant = "ghost" | "outline" | "surface";
type IconButtonSize = "sm" | "md";

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required — icon-only controls have no visible text. */
  "aria-label": string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

const VARIANTS: Record<IconButtonVariant, string> = {
  ghost: "text-text-secondary hover:bg-surface-2 hover:text-foreground",
  outline:
    "border border-border bg-transparent text-text-secondary hover:border-border-strong hover:text-foreground",
  surface:
    "border border-border bg-surface text-text-secondary hover:bg-surface-2 hover:text-foreground",
};

/**
 * Classes for an icon-only control — also used on <Link>s styled as icon
 * buttons. "sm" is 36px with a mouse but grows to 44px on touch screens.
 */
export function iconButtonClasses(
  variant: IconButtonVariant = "ghost",
  size: IconButtonSize = "md",
) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-md transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    size === "md"
      ? "h-11 w-11"
      : "h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11",
    VARIANTS[variant],
  );
}

/** Square icon-only button with a ≥44px hit target on touch screens. */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    { className, variant = "ghost", size = "md", type = "button", ...props },
    ref,
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(iconButtonClasses(variant, size), className)}
      {...props}
    />
  ),
);
IconButton.displayName = "IconButton";
