"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

/** Quiet strip under the header while the device is offline. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-warning/25 bg-warning/10 px-4 py-2 text-xs font-medium text-foreground"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-warning" strokeWidth={2} />
      You&apos;re offline — showing your last synced vault. Changes sync when
      you reconnect.
    </div>
  );
}
