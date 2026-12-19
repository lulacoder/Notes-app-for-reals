// @vitest-environment jsdom
import { act, Activity, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@/convex/_generated/dataModel";
import { CanvasEngine } from "@/lib/canvas/engine";
import { readShapes, serializeShapes } from "@/lib/canvas/model";
import { useCanvasDocument } from "@/lib/canvas/use-canvas-document";

const mocks = vi.hoisted(() => ({ update: vi.fn(), error: vi.fn() }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true }), useMutation: () => mocks.update }));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => ({ error: mocks.error }) }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DRAFT = "noteworthy:canvas-draft:canvas";

// A canvas holding one box, told apart by where the box is.
const at = (x: number) =>
  serializeShapes([
    {
      id: "a",
      type: "rectangle",
      x,
      y: 0,
      width: 100,
      height: 100,
      stroke: "#000000",
      strokeWidth: 2,
      fill: "#ffffff",
    },
  ]);

let host: HTMLDivElement;
let root: Root;
let engine: CanvasEngine;
let doc: ReturnType<typeof useCanvasDocument>;
let detach = () => {};

function Canvas({ saved }: { saved: string }) {
  const current = useCanvasDocument(engine, "canvas" as Id<"canvases">, saved);
  useEffect(() => {
    doc = current;
  });
  return null;
}

const open = (saved: string) => act(async () => root.render(<Canvas saved={saved} />));
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const x = () => engine.getShapes()[0].x;
const nudge = () =>
  act(async () => {
    engine.select(["a"]);
    engine.runCommand({ nudge: "right" });
  });
const pointer = (type: string, clientX: number, clientY: number) =>
  act(async () => {
    host.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
        clientX,
        clientY,
      }),
    );
    await vi.advanceTimersByTimeAsync(20);
  });

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  mocks.update.mockReset().mockResolvedValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  host = document.body.appendChild(document.createElement("div"));
  Object.defineProperties(host, {
    clientWidth: { value: 1000 },
    clientHeight: { value: 800 },
    setPointerCapture: { value: () => {} },
  });
  root = createRoot(document.createElement("div"));
  engine = new CanvasEngine(readShapes(at(0)));
  const [scene, overlay] = [0, 1].map(() => host.appendChild(document.createElement("canvas")));
  detach = engine.attach({
    host,
    scene,
    overlay,
    view: { x: 0, y: 0, zoom: 1 },
    onView: () => {},
    onOpenNote: () => {},
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  detach();
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("saving a canvas", () => {
  it("saves edits and follows changes made elsewhere while there are none", async () => {
    await open(at(0));
    await nudge();
    await wait(2500);
    expect(mocks.update.mock.calls).toEqual([[{ id: "canvas", content: at(1) }]]);
    expect(sessionStorage.getItem(DRAFT)).toBeNull();
    await open(at(1));
    await open(at(300));
    expect(x()).toBe(300);
    expect(doc.conflict).toBe(false);
  });

  it("asks before replacing unsaved edits, and saves nothing until answered", async () => {
    await open(at(0));
    await nudge();
    await open(at(300));
    expect(doc.conflict).toBe(true);
    await wait(15000);
    expect(mocks.update).not.toHaveBeenCalled();
    await act(async () => doc.keepMine());
    await wait(2500);
    expect(mocks.update.mock.calls).toEqual([[{ id: "canvas", content: at(1) }]]);
  });

  it("keeps a drag that a newer version interrupts", async () => {
    await open(at(0));
    await pointer("pointerdown", 50, 50);
    await pointer("pointermove", 250, 50);
    await open(at(600));
    expect(engine.getDisplayed()[0].x).toBe(200);
    expect(doc.conflict).toBe(false);
    await pointer("pointerup", 250, 50);
    expect(x()).toBe(200);
    expect(doc.conflict).toBe(true);
    await wait(15000);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("follows a newer version once a click turns out to change nothing", async () => {
    await open(at(0));
    await pointer("pointerdown", 500, 500);
    await open(at(600));
    expect(x()).toBe(0);
    await pointer("pointerup", 500, 500);
    expect(x()).toBe(600);
    expect(doc.conflict).toBe(false);
  });

  it("loads the newest saved version, even one that arrives while loading", async () => {
    await open(at(0));
    let finish = () => {};
    mocks.update.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await nudge();
    await wait(2500);
    await open(at(200));
    let loading = Promise.resolve();
    await act(async () => {
      loading = doc.loadSaved();
    });
    await open(at(300));
    await act(async () => {
      finish();
      await loading;
    });
    expect(mocks.update.mock.calls.map(([args]) => args.content)).toEqual([at(1), at(300)]);
    expect(x()).toBe(300);
    expect(doc.conflict).toBe(false);
  });

  it("recovers edits this tab could not save, and asks if the canvas has changed since", async () => {
    sessionStorage.setItem(DRAFT, JSON.stringify({ base: at(0), content: at(100) }));
    engine.reset(readShapes(at(200)));
    await open(at(200));
    expect(x()).toBe(100);
    expect(doc).toMatchObject({ conflict: true, recovered: true });
    await wait(15000);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(DRAFT)).toBe(JSON.stringify({ base: at(0), content: at(100) }));
  });

  it("does not return to an old version after the page was hidden", async () => {
    const page = (mode: "visible" | "hidden") =>
      act(async () =>
        root.render(
          <Activity mode={mode}>
            <Canvas saved={at(0)} />
          </Activity>,
        ),
      );
    await page("visible");
    await nudge();
    await page("hidden");
    await wait(2500);
    expect(mocks.update).toHaveBeenCalledWith({ id: "canvas", content: at(1) });
    await page("visible");
    expect(x()).toBe(1);
    expect(doc).toMatchObject({ conflict: false, recovered: false });
    expect(engine.getSnapshot().canUndo).toBe(true);
  });
});
