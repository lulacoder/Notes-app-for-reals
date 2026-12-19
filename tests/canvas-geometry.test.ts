import { describe, expect, it } from "vitest";

import { readShapes, serializeShapes, type Shape } from "../lib/canvas/model";
import {
  connectorCurve,
  deleteShapes,
  fitScene,
  hitTest,
  mixViews,
  reconnect,
  resizeBounds,
  scaleShape,
  shapeBounds,
  shapesInside,
  simplifyPoints,
  snapBounds,
  toWorld,
  translateShape,
  zoomAt,
} from "../lib/canvas/geometry";

const first: Shape = {
  id: "first",
  type: "rectangle",
  x: -500,
  y: -200,
  width: 200,
  height: 100,
  fill: "transparent",
  stroke: "#000",
  strokeWidth: 2,
};
const second: Shape = { ...first, id: "second", x: 1000, y: 500 };
const connector: Shape = {
  id: "edge",
  type: "connector",
  x: 0,
  y: 0,
  points: [0, 0, 0, 0],
  fromId: "first",
  toId: "second",
  stroke: "#000",
  strokeWidth: 2,
};

describe("canvas geometry", () => {
  it("resizes from any handle without moving the opposite corner or collapsing", () => {
    const b = { x: 0, y: 0, width: 100, height: 50 };
    expect(resizeBounds(b, "se", 20, 10)).toEqual({ x: 0, y: 0, width: 120, height: 60 });
    expect(resizeBounds(b, "nw", 20, 10)).toEqual({ x: 20, y: 10, width: 80, height: 40 });
    expect(resizeBounds(b, "e", 20, 999)).toEqual({ x: 0, y: 0, width: 120, height: 50 });
    expect(resizeBounds(b, "nw", 999, 999)).toEqual({ x: 92, y: 42, width: 8, height: 8 });
    const locked = resizeBounds(b, "se", 100, 0, { keepAspect: true });
    expect(locked.width / locked.height).toBe(2);
  });

  it("leaves shapes untouched when nothing was resized and stretches circles into ellipses", () => {
    const circle: Shape = { id: "circle", type: "circle", x: 80, y: 60, radius: 100, stroke: "#000", strokeWidth: 2 };
    const b = shapeBounds(circle);
    expect(scaleShape(circle, b, b)).toBe(circle);
    const wide = scaleShape(circle, b, { ...b, width: 400 });
    expect(wide).toMatchObject({ x: 180, y: 60, radius: 200, radiusY: 100 });
    expect(shapeBounds(wide)).toEqual({ x: -20, y: -40, width: 400, height: 200 });
    const round = scaleShape(wide, shapeBounds(wide), b);
    expect(round).toMatchObject({ radius: 100 });
    expect(round).not.toHaveProperty("radiusY");
  });

  it("keeps the point under the pointer still while zooming", () => {
    const view = { x: 120, y: -40, zoom: 0.8 };
    const point = { x: 300, y: 200 };
    const before = toWorld(point, view);
    const after = toWorld(point, zoomAt(view, point, 2.5));
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomAt(view, point, 1000).zoom).toBe(8);
  });

  it("flies between views and lands exactly", () => {
    const a = { x: 0, y: 0, zoom: 1 };
    const b = { x: -500, y: 200, zoom: 3 };
    for (const [from, to] of [
      [a, b],
      [a, { ...a, x: 400 }],
    ]) {
      for (const [t, expected] of [
        [0, from],
        [1, to],
      ] as const) {
        const view = mixViews(from, to, t, 1000, 600);
        expect(view.x).toBeCloseTo(expected.x);
        expect(view.y).toBeCloseTo(expected.y);
        expect(view.zoom).toBeCloseTo(expected.zoom);
      }
    }
  });

  it("picks objects inside a hollow frame, then the frame itself", () => {
    const frame: Shape = { ...first, id: "frame", x: 0, y: 0, width: 400, height: 400 };
    const inner: Shape = { ...first, id: "inner", x: 100, y: 100, width: 100, height: 100, fill: "#fff" };
    const shapes = [inner, frame];
    expect(hitTest(shapes, { x: 150, y: 150 })?.id).toBe("inner");
    expect(hitTest(shapes, { x: 300, y: 300 })?.id).toBe("frame");
    expect(hitTest(shapes, { x: 0, y: 200 })?.id).toBe("frame");
    expect(hitTest(shapes, { x: 600, y: 600 })).toBeNull();
    expect(shapesInside(shapes, { x: 90, y: 90, width: 120, height: 120 })).toEqual(["inner"]);
  });

  it("selects lines and connections by their path rather than their bounds", () => {
    const line: Shape = {
      id: "line",
      type: "line",
      x: 0,
      y: 0,
      points: [0, 0, 200, 200],
      stroke: "#000",
      strokeWidth: 2,
    };
    expect(hitTest([line], { x: 100, y: 100 })?.id).toBe("line");
    expect(hitTest([line], { x: 180, y: 20 })).toBeNull();
    const scene = [first, second, connector];
    const byId = new Map(scene.map((shape) => [shape.id, shape]));
    const { start } = connectorCurve(shapeBounds(first), shapeBounds(second));
    expect(hitTest(scene, { x: start.x + 12, y: start.y }, 1, byId)?.id).toBe("edge");
  });

  it("snaps a moving object to its neighbors and shows why", () => {
    const target = { x: 0, y: 0, width: 100, height: 100 };
    const snapped = snapBounds({ x: 4, y: 300, width: 100, height: 100 }, [target], 6);
    expect(snapped).toMatchObject({ dx: -4, dy: 0 });
    expect(snapped.guides).toContainEqual({ axis: "x", at: 0, from: 0, to: 400 });
    expect(snapBounds({ x: 20, y: 300, width: 100, height: 100 }, [target], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it("simplifies strokes without losing their corners", () => {
    const straight = Array.from({ length: 50 }, (_, i) => [i, 0]).flat();
    const corner = [...straight, ...Array.from({ length: 50 }, (_, i) => [49, i + 1]).flat()];
    expect(simplifyPoints(corner, 0.5)).toEqual([0, 0, 49, 0, 49, 50]);
  });

  it.each([
    [800, 600, 48],
    [240, 140, 16],
  ])("fits large scenes into a %ipx viewport and previews", (width, height, padding) => {
    const large: Shape = {
      ...first,
      x: -5000,
      y: -2000,
      width: 10000,
      height: 4000,
    };
    const view = fitScene([large], width, height, padding);
    const b = shapeBounds(large);
    expect(view.zoom).toBeGreaterThan(0);
    expect(view.zoom).toBeLessThan(0.1);
    expect(b.x * view.zoom + view.x).toBeCloseTo(padding);
    expect((b.x + b.width) * view.zoom + view.x).toBeCloseTo(width - padding);
    expect(b.y * view.zoom + view.y).toBeGreaterThanOrEqual(padding);
    expect((b.y + b.height) * view.zoom + view.y).toBeLessThanOrEqual(height - padding);
  });

  it("preserves saved text baseline coordinates and includes its height above the anchor", () => {
    const [label] = readShapes(
      '{"shapes":[{"id":"label","type":"text","x":100,"y":200,"text":"Existing label","fontSize":20,"stroke":"#000","strokeWidth":1}]}',
    );
    expect(label).toMatchObject({ x: 100, y: 200 });
    expect(shapeBounds(label)).toMatchObject({ x: 100, y: 180, height: 28 });
    expect(readShapes(serializeShapes([label]))[0]).toMatchObject({ y: 200 });
  });
  it("compares a newly created scene and its saved response without losing history", () => {
    const created: Shape = {
      id: "idea",
      stroke: "#000",
      strokeWidth: 1,
      x: 20,
      y: 40,
      type: "sticky",
      width: 210,
      height: 170,
      text: "Keep this",
      colorIndex: 0,
    };
    const persisted = serializeShapes([created]);
    expect(serializeShapes(readShapes(persisted))).toBe(persisted);
  });
  it("fits off-screen content inside the viewport", () => {
    const view = fitScene([first, second, connector], 1000, 700);
    for (const shape of [first, second]) {
      const b = shapeBounds(shape);
      expect(b.x * view.zoom + view.x).toBeGreaterThanOrEqual(47);
      expect((b.x + b.width) * view.zoom + view.x).toBeLessThanOrEqual(953);
      expect(b.y * view.zoom + view.y).toBeGreaterThanOrEqual(47);
      expect((b.y + b.height) * view.zoom + view.y).toBeLessThanOrEqual(653);
    }
  });
  it("keeps connectors attached when a node moves and removes attached edges with a node", () => {
    const result = reconnect([translateShape(first, 30, 40), second, connector]);
    expect(result[2]).toMatchObject({ points: [-370, -110, 1100, 550] });
    expect(deleteShapes(result, new Set(["first"])).map((shape) => shape.id)).toEqual(["second"]);
    expect(first.x).toBe(-500);
    expect(reconnect(result)).toBe(result);
  });
  it("handles long freehand paths without spreading points into function arguments", () => {
    const points = Array.from({ length: 200000 }, (_, index) => index);
    expect(shapeBounds({ ...connector, type: "freehand", points })).toMatchObject({
      x: 0,
      y: 1,
      width: 199998,
      height: 199998,
    });
  });
});
