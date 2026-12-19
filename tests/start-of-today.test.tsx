// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStartOfToday } from "@/lib/use-start-of-today";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

function Today() {
  return <output>{useStartOfToday()}</output>;
}

function shown() {
  return Number(container.querySelector("output")?.textContent);
}

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

it("moves to the next day at local midnight", () => {
  vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 58));
  act(() => root.render(<Today />));
  expect(shown()).toBe(new Date(2026, 11, 19).getTime());

  act(() => vi.advanceTimersByTime(1000));
  expect(shown()).toBe(new Date(2026, 11, 19).getTime());

  act(() => vi.advanceTimersByTime(1000));
  expect(shown()).toBe(new Date(2026, 11, 20).getTime());

  // And again the following night, from the rescheduled timer.
  act(() => vi.advanceTimersByTime(24 * 60 * 60 * 1000));
  expect(shown()).toBe(new Date(2026, 11, 21).getTime());
});

it("catches up when the page becomes visible after the device slept", () => {
  vi.setSystemTime(new Date(2026, 11, 19, 22, 0));
  act(() => root.render(<Today />));
  // The clock jumps without timers firing, as it does while a laptop is asleep.
  vi.setSystemTime(new Date(2026, 11, 20, 8, 0));
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(shown()).toBe(new Date(2026, 11, 20).getTime());
});
