// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ProductPreviews } from "@/components/marketing/ProductPreviews";
import { WorkflowDemo } from "@/components/marketing/WorkflowDemo";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.history.replaceState(null, "", "/");
});

function activePanel() {
  return container.querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden])',
  )!;
}

it("opens bookmarked tools and keeps sample checklist changes across tabs", async () => {
  window.history.replaceState(null, "", "#notes");
  await act(async () => root.render(<ProductPreviews />));
  const checkbox = activePanel().querySelector<HTMLInputElement>(
    "input:not(:checked)",
  )!;
  await act(async () => checkbox.click());
  const tabs = Array.from(
    container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  );
  await act(async () =>
    tabs.find((tab) => tab.textContent === "Task boards")!.focus(),
  );
  expect(activePanel().textContent).toContain("Pick a paint color");
  expect(window.location.hash).toBe("#boards");

  await act(async () => {
    window.history.replaceState(null, "", "#notes");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(activePanel().contains(checkbox)).toBe(true);
  expect(checkbox.checked).toBe(true);
});

it("searches sample note text as well as titles and handles no matches", async () => {
  window.history.replaceState(null, "", "#search");
  await act(async () => root.render(<ProductPreviews />));
  const input = activePanel().querySelector("input")!;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  async function search(query: string) {
    await act(async () => {
      setValue.call(input, query);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  expect(activePanel().textContent).toContain("Studio floor plan");
  await search(" DESK ");
  expect(activePanel().textContent).toContain("Shopping list");
  expect(activePanel().textContent).not.toContain("Studio floor plan");
  await search("missing");
  expect(activePanel().textContent).toContain("No matches");
});

it("keeps the sample task linked when returning to the source note", async () => {
  await act(async () => root.render(<WorkflowDemo />));
  const text = container.querySelector("mark")!.textContent;
  const button = container.querySelector("button")!;
  expect(button.textContent).toContain("Create task");
  await act(async () => button.click());
  expect(container.querySelector("h3")!.textContent).toBe(text);
  expect(button.textContent).toContain("Open source note");
  await act(async () => button.click());
  expect(container.querySelector("mark")!.textContent).toBe(text);
  expect(button.textContent).toContain("View task");
});
