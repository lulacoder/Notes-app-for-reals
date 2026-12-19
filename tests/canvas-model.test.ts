import { describe, expect, it, vi } from "vitest";

import { cloneShapes, readShapes, serializeShapes, type Shape } from "@/lib/canvas/model";

const box = { id: "box", x: 0, y: 0, stroke: "#000", strokeWidth: 2, type: "rectangle", width: 10, height: 20 };

describe("saved canvases", () => {
  it("keeps the rest of a canvas, and the object itself, when one object is unfamiliar", () => {
    const content = JSON.stringify({
      shapes: [{ id: "new", type: "hologram", depth: 3 }, box, { id: "bad", type: "sticky" }, null],
    });
    const shapes = readShapes(content);
    expect(shapes.map((shape) => shape.type)).toEqual(["unknown", "rectangle", "unknown", "unknown"]);
    expect(JSON.parse(serializeShapes(shapes)).shapes).toEqual([
      { id: "new", type: "hologram", depth: 3 },
      box,
      { id: "bad", type: "sticky" },
      null,
    ]);
  });

  it("matches the saved form however a shape was put together", () => {
    const [saved] = readShapes(JSON.stringify({ shapes: [box] }));
    const made: Shape = {
      type: "rectangle",
      height: 20,
      width: 10,
      strokeWidth: 2,
      stroke: "#000",
      y: 0,
      x: 0,
      id: "box",
      text: undefined,
    };
    expect(serializeShapes([made])).toBe(serializeShapes([saved]));
  });

  it("refuses to save broken geometry", () => {
    const [shape] = readShapes(JSON.stringify({ shapes: [box] }));
    expect(() => serializeShapes([{ ...shape, x: NaN }])).toThrow("invalid");
  });

  it("starts empty when the content cannot be read at all", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(readShapes("{")).toEqual([]);
    expect(readShapes('{"document":{}}')).toEqual([]);
    expect(readShapes("")).toEqual([]);
    expect(report).toHaveBeenCalledTimes(2);
    report.mockRestore();
  });

  it("copies a group with its own connections and drops those leading elsewhere", () => {
    const connector = {
      id: "",
      type: "connector",
      x: 0,
      y: 0,
      stroke: "#000",
      strokeWidth: 1,
      points: [],
      fromId: "a",
    };
    const copies = cloneShapes(
      readShapes(
        JSON.stringify({
          shapes: [
            { ...box, id: "a" },
            { ...box, id: "b" },
            { ...connector, id: "inside", toId: "b" },
            { ...connector, id: "outside", toId: "c" },
          ],
        }),
      ),
    );
    expect(copies.map((shape) => shape.type)).toEqual(["rectangle", "rectangle", "connector"]);
    expect(copies[2]).toMatchObject({ fromId: copies[0].id, toId: copies[1].id });
    expect(copies.some((shape) => ["a", "b"].includes(shape.id))).toBe(false);
  });
});
