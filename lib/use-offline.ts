import { useEffect, useState, useSyncExternalStore } from "react";
import { useConvexConnectionState } from "convex/react";

const STALLED_CONNECTION_DELAY = 5000;

/**
 * True right away when the browser reports offline, or once the sync connection has been down a
 * while, as the browser can claim to be online on Wi-Fi with no internet.
 */
export function useOffline(): boolean {
  const { isWebSocketConnected } = useConvexConnectionState();
  const browserOnline = useBrowserOnline();
  const stalled = useStalledConnection(isWebSocketConnected);
  return !browserOnline || stalled;
}

function subscribeToNetwork(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

// Re-renders as soon as the browser goes offline or comes back.
function useBrowserOnline() {
  return useSyncExternalStore(
    subscribeToNetwork,
    () => navigator.onLine,
    () => true,
  );
}

// True once the sync connection has stayed down for STALLED_CONNECTION_DELAY.
function useStalledConnection(connected: boolean) {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (connected) return;
    const timer = setTimeout(() => setStalled(true), STALLED_CONNECTION_DELAY);
    return () => {
      clearTimeout(timer);
      setStalled(false);
    };
  }, [connected]);
  return !connected && stalled;
}
