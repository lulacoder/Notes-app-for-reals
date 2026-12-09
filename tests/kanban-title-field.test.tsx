// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";

import { KanbanTitleField } from "@/components/kanban/KanbanTitleField";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function TitleExample() {
  const [value, setValue] = useState("Plan");
  return <KanbanTitleField aria-label="Title" value={value} onValueChange={setValue} autoFocus />;
}

it("focuses the end of a title and keeps pasted text on one line", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<TitleExample />));
    const field = container.querySelector("textarea");
    if (!field) throw new Error("Missing title field");
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(4);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, "Plan\r\nthe launch");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(field.value).toBe("Plan the launch");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
