"use client";

import { useSyncExternalStore } from "react";
import { addDays, startOfDay } from "date-fns";

function readStartOfToday() {
  return startOfDay(Date.now()).getTime();
}

function subscribe(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function scheduleMidnight() {
    // addDays keeps local midnight on days with a daylight saving change. A timer that fires
    // early sees the same day and schedules itself again.
    const delay = addDays(readStartOfToday(), 1).getTime() - Date.now();
    timer = setTimeout(() => {
      onChange();
      scheduleMidnight();
    }, delay);
  }
  scheduleMidnight();
  // Timers pause while the device sleeps, so check again when the page comes back.
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** Local midnight at the start of today, as a timestamp. Updates when the day changes. */
export function useStartOfToday() {
  return useSyncExternalStore(subscribe, readStartOfToday, readStartOfToday);
}
