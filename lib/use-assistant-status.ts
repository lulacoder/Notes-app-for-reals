import { useState, useSyncExternalStore } from "react";
import { useConvexAuth, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { currentMonth } from "@/lib/month";

// The next month can be further away than a timer can wait, so look every minute.
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

/** What the current user can do with the assistant. Free questions come back when the month changes. */
export function useAssistantStatus({ skip = false } = {}) {
  const { isAuthenticated } = useConvexAuth();
  const month = useSyncExternalStore(subscribe, currentMonth, () => null);
  const ready = isAuthenticated && !skip && month !== null;
  const loaded = useQuery(api.ai.status, ready ? { month } : "skip");
  // Keep showing the last month until the new one has loaded, so an open panel stays open.
  const [last, setLast] = useState(loaded);
  const status = ready && loaded === undefined ? last : loaded;
  if (status !== last) setLast(status);
  return status;
}
