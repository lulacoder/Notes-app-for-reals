// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CanvasEngine } from "@/lib/canvas/engine";
import type { Shape } from "@/lib/canvas/model";

const box = (id: string, x = 0, y = 0): Shape => ({
  id,
  type: "rectangle",
  x,
  y,
  width: 100,
  height: 100,
  stroke: "#000000",
  strokeWidth: 2,
  fill: "#ffffff",
});
const note = { id: "note", title: "Plan", preview: "Details" };

let host: HTMLDivElement;
let detach = () => {};
let onOpenNote: ReturnType<typeof vi.fn<(id: string) => void>>;

function start(shapes: Shape[] = []) {
  const engine = new CanvasEngine(shapes);
  const scene = host.appendChild(document.createElement("canvas"));
  const overlay = host.appendChild(document.createElement("canvas"));
  onOpenNote = vi.fn();
  // World and screen coordinates match.
  detach = engine.attach({ host, scene, overlay, view: { x: 0, y: 0, zoom: 1 }, onView: () => {}, onOpenNote });
  return engine;
}

function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
  host.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      pointerId: 1,
      pointerType: "mouse",
      clientX: x,
      clientY: y,
      ...init,
    }),
  );
}

function drag(from: [number, number], to: [number, number], init: PointerEventInit = {}) {
  pointer("pointerdown", ...from, init);
  pointer("pointermove", ...to, init);
  pointer("pointerup", ...to, init);
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  host = document.body.appendChild(document.createElement("div"));
  Object.defineProperties(host, {
    clientWidth: { value: 1000 },
    clientHeight: { value: 800 },
    setPointerCapture: { value: () => {} },
  });
});

afterEach(() => {
  detach();
  host.remove();
  vi.restoreAllMocks();
});

describe("canvas history", () => {
  it("drags an object as one undoable step and ignores clicks", () => {
    const engine = start([box("a")]);
    const before = engine.getShapes();
    drag([50, 50], [50, 50]);
    expect(engine.getShapes()).toBe(before);
    expect(engine.getSnapshot().canUndo).toBe(false);
    drag([50, 50], [250, 150]);
    expect(engine.getShapes()[0]).toMatchObject({ x: 200, y: 100 });
    engine.undo();
    expect(engine.getShapes()).toBe(before);
    engine.redo();
    expect(engine.getShapes()[0]).toMatchObject({ x: 200, y: 100 });
  });

  it("leaves nothing behind when a drag is cancelled", () => {
    const engine = start([box("a")]);
    pointer("pointerdown", 50, 50, { altKey: true });
    pointer("pointermove", 400, 400, { altKey: true });
    engine.runCommand("cancel");
    pointer("pointerup", 400, 400);
    expect(engine.getShapes()).toEqual([box("a")]);
    expect(engine.getDisplayed()).toBe(engine.getShapes());
    expect(engine.getSnapshot().canUndo).toBe(false);
  });

  it("treats a held arrow key as one step", () => {
    const engine = start([box("a")]);
    engine.select(["a"]);
    for (let i = 0; i < 5; i++) engine.runCommand({ nudge: "right" });
    expect(engine.getShapes()[0]).toMatchObject({ x: 5 });
    engine.undo();
    expect(engine.getShapes()[0]).toMatchObject({ x: 0 });
    expect(engine.getSnapshot().canUndo).toBe(false);
  });

  it("keeps a selection that still exists when a newer version arrives", () => {
    const engine = start([box("a"), box("b", 300)]);
    engine.select(["a", "b"]);
    engine.reset([box("b", 500)]);
    expect(engine.getSnapshot()).toMatchObject({ selection: ["b"], canUndo: false });
  });
});

describe("canvas typing", () => {
  it("keeps text with every keystroke and undoes it as one step", () => {
    const engine = start();
    engine.place("sticky", { x: 200, y: 200 });
    engine.setEditingText("Hel");
    expect(engine.getShapes()[0]).toMatchObject({ type: "sticky", text: "Hel" });
    engine.setEditingText("Hello");
    engine.finishEditing();
    expect(engine.getShapes()[0]).toMatchObject({ text: "Hello" });
    engine.undo();
    expect(engine.getShapes()).toEqual([]);
    expect(engine.getSnapshot().canUndo).toBe(false);
  });

  it("never saves blank text", () => {
    const engine = start();
    engine.place("text", { x: 10, y: 10 });
    engine.setEditingText("   ");
    expect(engine.getShapes()).toEqual([]);
    engine.setEditingText("a");
    engine.setEditingText("");
    engine.finishEditing();
    expect(engine.getShapes()).toEqual([]);
    expect(engine.getSnapshot()).toMatchObject({ canUndo: false, selection: [] });
  });

  it("finishes typing before another change is made", () => {
    const engine = start([box("a")]);
    engine.edit("a");
    engine.setEditingText("Label");
    engine.select(["a"]);
    engine.setStyle({ stroke: "#e11d48" });
    expect(engine.getShapes()[0]).toMatchObject({ text: "Label", stroke: "#e11d48" });
    engine.undo();
    expect(engine.getShapes()[0]).toMatchObject({ text: "Label", stroke: "#000000" });
    engine.undo();
    expect(engine.getShapes()).toEqual([box("a")]);
  });

  it("edits text on a double click and opens embedded notes", () => {
    const engine = start([box("a")]);
    for (let i = 0; i < 2; i++) drag([50, 50], [50, 50]);
    expect(engine.getSnapshot().editing).toBe("a");
    engine.embedNote(note, { x: 500, y: 500 });
    for (let i = 0; i < 2; i++) drag([500, 500], [500, 500]);
    expect(onOpenNote).toHaveBeenCalledExactlyOnceWith("note");
  });
});

describe("canvas objects", () => {
  it("sweeps out a selection and moves it together", () => {
    const engine = start([box("a", 100, 100), box("b", 300, 100), box("c", 800, 600)]);
    drag([50, 50], [450, 250]);
    expect(engine.getSnapshot().selection).toEqual(["a", "b"]);
    drag([150, 150], [150, 450], { ctrlKey: true });
    expect(engine.getShapes()).toMatchObject([{ y: 400 }, { y: 400 }, { y: 600 }]);
  });

  it("copies with Alt and drag, leaving the original alone", () => {
    const engine = start([box("a")]);
    drag([50, 50], [450, 450], { altKey: true });
    expect(engine.getShapes()).toMatchObject([{ id: "a", x: 0 }, { x: 400 }]);
    engine.undo();
    expect(engine.getShapes()).toEqual([box("a")]);
  });

  it("adds a connected object clear of its neighbors, as one step", () => {
    const engine = start([box("a"), box("b", 180)]);
    engine.addConnected(box("a"), "e");
    engine.finishEditing();
    const [, b, connector, added] = engine.getShapes();
    expect(connector).toMatchObject({ type: "connector", fromId: "a", toId: added.id, arrow: true });
    expect(added.x).toBe(180);
    expect(Math.abs(added.y - b.y)).toBeGreaterThanOrEqual(100);
    engine.undo();
    expect(engine.getShapes()).toHaveLength(2);
  });

  it("joins two objects with the arrow tool and removes the connection with either", () => {
    const engine = start([box("a"), box("b", 400)]);
    engine.setTool("arrow");
    drag([50, 50], [450, 50]);
    expect(engine.getShapes()[2]).toMatchObject({ type: "connector", fromId: "a", toId: "b" });
    engine.select(["b"]);
    engine.deleteSelection();
    expect(engine.getShapes().map((shape) => shape.id)).toEqual(["a"]);
  });

  it("erases everything a stroke crosses", () => {
    const engine = start([box("a", 100), box("b", 300), box("c", 100, 500)]);
    engine.setTool("eraser");
    drag([50, 50], [500, 50]);
    expect(engine.getShapes().map((shape) => shape.id)).toEqual(["c"]);
  });

  it("fans out notes embedded in the same place", () => {
    const engine = start();
    engine.embedNote(note);
    engine.embedNote(note);
    const [a, b] = engine.getShapes();
    expect(b.x).toBe(a.x + 28);
  });

  it("notices when everything has scrolled out of view", () => {
    const engine = start([box("a")]);
    engine.centerOn({ x: 5000, y: 5000 });
    expect(engine.getSnapshot().lost).toBe(true);
    engine.centerOn({ x: 0, y: 0 });
    expect(engine.getSnapshot().lost).toBe(false);
  });

  it("turns two fingers into a zoom and abandons the stroke already started", () => {
    const engine = start();
    engine.setTool("pen");
    pointer("pointerdown", 400, 400, { pointerId: 1, pointerType: "touch" });
    pointer("pointermove", 420, 400, { pointerId: 1, pointerType: "touch" });
    pointer("pointerdown", 500, 400, { pointerId: 2, pointerType: "touch" });
    pointer("pointerup", 420, 400, { pointerId: 1, pointerType: "touch" });
    pointer("pointerup", 500, 400, { pointerId: 2, pointerType: "touch" });
    expect(engine.getShapes()).toEqual([]);
  });
});

describe("interrupted gestures", () => {
  it("keeps both a drag and whatever is pasted during it", () => {
    const engine = start([box("a")]);
    pointer("pointerdown", 50, 50);
    pointer("pointermove", 250, 250, { ctrlKey: true });
    engine.pasteText("Pasted");
    expect(engine.getShapes().map((shape) => shape.type)).toEqual(["rectangle", "sticky"]);
    pointer("pointermove", 400, 400);
    pointer("pointerup", 400, 400);
    expect(engine.getShapes().map((shape) => shape.type)).toEqual(["rectangle", "sticky"]);
    engine.undo();
    expect(engine.getShapes()).toMatchObject([{ id: "a", x: 200, y: 200 }]);
  });

  it("stays deleted when cut during a drag", () => {
    const engine = start([box("a")]);
    pointer("pointerdown", 50, 50);
    pointer("pointermove", 250, 250);
    engine.deleteSelection();
    pointer("pointermove", 400, 400);
    pointer("pointerup", 400, 400);
    expect(engine.getShapes()).toEqual([]);
  });

  it.each([
    ["the window loses focus", () => window.dispatchEvent(new Event("blur"))],
    [
      "the pointer is lost",
      () => host.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 1, bubbles: true })),
    ],
    ["the button was released elsewhere", () => pointer("pointermove", 500, 500, { buttons: 0 })],
  ])("lets go when %s, keeping the work so far", (_, interrupt) => {
    const engine = start([box("a"), box("b", 5000, 5000)]);
    pointer("pointerdown", 50, 50);
    pointer("pointermove", 990, 50);
    interrupt();
    expect(engine.getSnapshot().busy).toBe(false);
    expect(engine.getShapes()[0]).toMatchObject({ x: 940, y: 0 });
    pointer("pointermove", 700, 700, { buttons: 0 });
    expect(engine.getDisplayed()).toBe(engine.getShapes());
  });

  it("starts fresh after being detached mid-gesture", () => {
    const engine = start();
    engine.setTool("pen");
    pointer("pointerdown", 100, 100, { pointerType: "touch" });
    detach();
    const [scene, overlay] = host.querySelectorAll("canvas");
    detach = engine.attach({
      host,
      scene,
      overlay,
      view: { x: 0, y: 0, zoom: 1 },
      onView: () => {},
      onOpenNote: () => {},
    });
    const before = engine.getShapes().length;
    pointer("pointerdown", 300, 300, { pointerType: "touch", pointerId: 7 });
    pointer("pointermove", 400, 300, { pointerType: "touch", pointerId: 7 });
    pointer("pointerup", 400, 300, { pointerType: "touch", pointerId: 7 });
    expect(engine.getShapes()).toHaveLength(before + 1);
  });

  it("draws with a pen whether a palm lands before or after it", () => {
    const engine = start();
    engine.setTool("pen");
    const palm = { pointerType: "touch", pointerId: 2 };
    const pen = { pointerType: "pen", pointerId: 1 };
    pointer("pointerdown", 600, 600, palm);
    pointer("pointerdown", 100, 100, pen);
    pointer("pointermove", 200, 100, pen);
    pointer("pointermove", 610, 610, palm);
    pointer("pointerup", 610, 610, palm);
    pointer("pointerdown", 650, 650, { ...palm, pointerId: 3 });
    pointer("pointermove", 300, 100, pen);
    pointer("pointercancel", 650, 650, { ...palm, pointerId: 3 });
    pointer("pointerup", 300, 100, pen);
    expect(engine.getShapes()).toMatchObject([{ type: "freehand", points: [100, 100, 300, 100] }]);
  });
});
