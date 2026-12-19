import { isBox, isConnectable, type Point, type Shape } from "./model";
import { textRevision, textShapeWidth } from "./text";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type Side = "n" | "e" | "s" | "w";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

// Shapes are never changed in place, so their bounds can be remembered.
let boundsCache = new WeakMap<Shape, Bounds>();
let boundsRevision = 0;

export function shapeBounds(shape: Shape): Bounds {
  if (boundsRevision !== textRevision()) {
    boundsRevision = textRevision();
    boundsCache = new WeakMap();
  }
  let bounds = boundsCache.get(shape);
  if (!bounds) {
    bounds = computeBounds(shape);
    boundsCache.set(shape, bounds);
  }
  return bounds;
}

function computeBounds(shape: Shape): Bounds {
  if ("points" in shape) {
    if (shape.points.length < 2) return { x: shape.x, y: shape.y, width: 0, height: 0 };
    let x = Infinity;
    let y = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i + 1 < shape.points.length; i += 2) {
      x = Math.min(x, shape.points[i]);
      y = Math.min(y, shape.points[i + 1]);
      right = Math.max(right, shape.points[i]);
      bottom = Math.max(bottom, shape.points[i + 1]);
    }
    return { x, y, width: right - x, height: bottom - y };
  }
  if (shape.type === "circle") {
    const rx = Math.abs(shape.radius);
    const ry = Math.abs(shape.radiusY ?? shape.radius);
    return { x: shape.x - rx, y: shape.y - ry, width: rx * 2, height: ry * 2 };
  }
  if (shape.type === "text")
    return {
      x: shape.x,
      y: shape.y - shape.fontSize,
      width: textShapeWidth(shape),
      height: shape.text.split("\n").length * shape.fontSize * 1.4,
    };
  if (shape.type === "unknown") return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: Math.min(shape.x, shape.x + shape.width),
    y: Math.min(shape.y, shape.y + shape.height),
    width: Math.abs(shape.width),
    height: Math.abs(shape.height),
  };
}

export function unionBounds(items: Iterable<Bounds>): Bounds | null {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const b of items) {
    x = Math.min(x, b.x);
    y = Math.min(y, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return x === Infinity ? null : { x, y, width: right - x, height: bottom - y };
}

export function sceneBounds(shapes: Shape[]): Bounds | null {
  const bounds: Bounds[] = [];
  for (const shape of shapes)
    if (shape.type !== "connector" && shape.type !== "unknown") bounds.push(shapeBounds(shape));
  return unionBounds(bounds);
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

function contains(a: Bounds, point: Point, margin = 0): boolean {
  return (
    point.x >= a.x - margin &&
    point.x <= a.x + a.width + margin &&
    point.y >= a.y - margin &&
    point.y <= a.y + a.height + margin
  );
}

export function center(b: Bounds): Point {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export function fitBounds(b: Bounds | null, width: number, height: number, padding = 48, maxZoom = 2): Viewport {
  if (!b) return { x: 0, y: 0, zoom: 1 };
  const zoom = Math.min(
    maxZoom,
    Math.max(
      Number.EPSILON,
      Math.min(
        Math.max(1, width - padding * 2) / Math.max(1, b.width),
        Math.max(1, height - padding * 2) / Math.max(1, b.height),
      ),
    ),
  );
  return {
    zoom,
    x: (width - b.width * zoom) / 2 - b.x * zoom,
    y: (height - b.height * zoom) / 2 - b.y * zoom,
  };
}

export function fitScene(shapes: Shape[], width: number, height: number, padding = 48): Viewport {
  return fitBounds(sceneBounds(shapes), width, height, padding);
}

export function toWorld(point: Point, view: Viewport): Point {
  return { x: (point.x - view.x) / view.zoom, y: (point.y - view.y) / view.zoom };
}

export function toScreen(point: Point, view: Viewport): Point {
  return { x: point.x * view.zoom + view.x, y: point.y * view.zoom + view.y };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

// Change the zoom while the content under `point` stays under it.
export function zoomAt(view: Viewport, point: Point, zoom: number): Viewport {
  const next = clampZoom(zoom);
  const world = toWorld(point, view);
  return { zoom: next, x: point.x - world.x * next, y: point.y - world.y * next };
}

// Move between two views at an even visual pace.
export function mixViews(a: Viewport, b: Viewport, t: number, width: number, height: number): Viewport {
  const middle = { x: width / 2, y: height / 2 };
  const from = toWorld(middle, a);
  const to = toWorld(middle, b);
  const zoom = Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * t);
  // While zooming, travel in proportion to the change in scale so the path stays straight on screen.
  const pan = Math.abs(a.zoom - b.zoom) < 1e-6 ? t : (1 / zoom - 1 / a.zoom) / (1 / b.zoom - 1 / a.zoom);
  return {
    zoom,
    x: middle.x - (from.x + (to.x - from.x) * pan) * zoom,
    y: middle.y - (from.y + (to.y - from.y) * pan) * zoom,
  };
}

export function translateShape<T extends Shape>(shape: T, dx: number, dy: number): T {
  if ("points" in shape)
    return { ...shape, points: shape.points.map((value, index) => value + (index % 2 === 0 ? dx : dy)) };
  return { ...shape, x: shape.x + dx, y: shape.y + dy };
}

// Drag a selection's handle without letting it collapse or flip.
export function resizeBounds(
  b: Bounds,
  handle: Handle,
  dx: number,
  dy: number,
  { keepAspect = false, min = 8 }: { keepAspect?: boolean; min?: number } = {},
): Bounds {
  const west = handle.includes("w");
  const north = handle.includes("n");
  const horizontal = west || handle.includes("e");
  const vertical = north || handle.includes("s");
  const minWidth = Math.min(min, b.width);
  const minHeight = Math.min(min, b.height);
  let width = horizontal ? Math.max(minWidth, b.width + (west ? -dx : dx)) : b.width;
  let height = vertical ? Math.max(minHeight, b.height + (north ? -dy : dy)) : b.height;
  if (keepAspect && b.width > 0 && b.height > 0) {
    const scale = Math.max(
      horizontal && vertical
        ? Math.max(width / b.width, height / b.height)
        : horizontal
          ? width / b.width
          : height / b.height,
      minWidth / b.width,
      minHeight / b.height,
    );
    width = b.width * scale;
    height = b.height * scale;
  }
  return {
    x: west ? b.x + b.width - width : horizontal ? b.x : b.x - (width - b.width) / 2,
    y: north ? b.y + b.height - height : vertical ? b.y : b.y - (height - b.height) / 2,
    width,
    height,
  };
}

// Map a shape from one selection rectangle onto another.
export function scaleShape(shape: Shape, from: Bounds, to: Bounds): Shape {
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  if (sx === 1 && sy === 1 && from.x === to.x && from.y === to.y) return shape;
  const mapX = (x: number) => to.x + (x - from.x) * sx;
  const mapY = (y: number) => to.y + (y - from.y) * sy;
  if ("points" in shape)
    return { ...shape, points: shape.points.map((value, index) => (index % 2 === 0 ? mapX(value) : mapY(value))) };
  if (shape.type === "circle") {
    const radius = Math.max(4, Math.abs(shape.radius) * sx);
    const radiusY = Math.max(4, Math.abs(shape.radiusY ?? shape.radius) * sy);
    const next = { ...shape, x: mapX(shape.x), y: mapY(shape.y), radius };
    if (Math.abs(radius - radiusY) > 0.01) next.radiusY = radiusY;
    else delete next.radiusY;
    return next;
  }
  if (shape.type === "text") {
    const b = shapeBounds(shape);
    const fontSize = Math.min(400, Math.max(6, shape.fontSize * Math.min(sx, sy)));
    return { ...shape, x: mapX(b.x), y: mapY(b.y) + fontSize, fontSize };
  }
  if (shape.type === "unknown") return shape;
  const b = shapeBounds(shape);
  return { ...shape, x: mapX(b.x), y: mapY(b.y), width: Math.max(8, b.width * sx), height: Math.max(8, b.height * sy) };
}

// Store connector endpoints alongside the shapes they join. Unchanged input is returned as is.
export function reconnect(shapes: Shape[]): Shape[] {
  if (!shapes.some((shape) => shape.type === "connector")) return shapes;
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  let changed = false;
  const next = shapes.map((shape) => {
    if (shape.type !== "connector") return shape;
    const from = byId.get(shape.fromId);
    const to = byId.get(shape.toId);
    if (!from || !to) return shape;
    const a = center(shapeBounds(from));
    const b = center(shapeBounds(to));
    const p = shape.points;
    if (p.length === 4 && p[0] === a.x && p[1] === a.y && p[2] === b.x && p[3] === b.y) return shape;
    changed = true;
    return { ...shape, points: [a.x, a.y, b.x, b.y] };
  });
  return changed ? next : shapes;
}

export function deleteShapes(shapes: Shape[], ids: ReadonlySet<string>): Shape[] {
  return shapes.filter(
    (shape) => !ids.has(shape.id) && (shape.type !== "connector" || (!ids.has(shape.fromId) && !ids.has(shape.toId))),
  );
}

export interface Curve {
  start: Point;
  c1: Point;
  c2: Point;
  end: Point;
}

const NORMAL: Record<Side, Point> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } };

export function sidePoint(b: Bounds, side: Side, distance = 0): Point {
  const middle = center(b);
  const normal = NORMAL[side];
  return { x: middle.x + normal.x * (b.width / 2 + distance), y: middle.y + normal.y * (b.height / 2 + distance) };
}

// Leave from and arrive at the facing sides of two objects.
export function connectorCurve(a: Bounds, b: Bounds): Curve {
  const from = center(a);
  const to = center(b);
  const gapX = Math.abs(to.x - from.x) - (a.width + b.width) / 2;
  const gapY = Math.abs(to.y - from.y) - (a.height + b.height) / 2;
  const sides: [Side, Side] =
    gapX >= gapY ? (to.x >= from.x ? ["e", "w"] : ["w", "e"]) : to.y >= from.y ? ["s", "n"] : ["n", "s"];
  const start = sidePoint(a, sides[0]);
  const end = sidePoint(b, sides[1]);
  const span = gapX >= gapY ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y);
  const bend = Math.max(span / 2, Math.min(40, Math.hypot(end.x - start.x, end.y - start.y) / 3));
  return {
    start,
    end,
    c1: { x: start.x + NORMAL[sides[0]].x * bend, y: start.y + NORMAL[sides[0]].y * bend },
    c2: { x: end.x + NORMAL[sides[1]].x * bend, y: end.y + NORMAL[sides[1]].y * bend },
  };
}

function curveDistance(curve: Curve, point: Point): number {
  let best = Infinity;
  let previous = curve.start;
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    const next = {
      x: u * u * u * curve.start.x + 3 * u * u * t * curve.c1.x + 3 * u * t * t * curve.c2.x + t * t * t * curve.end.x,
      y: u * u * u * curve.start.y + 3 * u * u * t * curve.c1.y + 3 * u * t * t * curve.c2.y + t * t * t * curve.end.y,
    };
    best = Math.min(best, segmentDistance(point, previous.x, previous.y, next.x, next.y));
    previous = next;
  }
  return best;
}

function segmentDistance(point: Point, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((point.x - x1) * dx + (point.y - y1) * dy) / length)) : 0;
  return Math.hypot(point.x - x1 - dx * t, point.y - y1 - dy * t);
}

// The topmost object at a point. Outlines win over the empty middle of a hollow
// shape, so objects inside an unfilled frame stay easy to pick.
export function hitTest(shapes: Shape[], point: Point, zoom = 1, byId?: ReadonlyMap<string, Shape>): Shape | null {
  const tolerance = 7 / zoom;
  let inside: Shape | null = null;
  let connector: Shape | null = null;
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i];
    if (shape.type === "unknown") continue;
    if (shape.type === "connector") {
      const from = byId?.get(shape.fromId);
      const to = byId?.get(shape.toId);
      if (
        !connector &&
        from &&
        to &&
        curveDistance(connectorCurve(shapeBounds(from), shapeBounds(to)), point) <= tolerance
      )
        connector = shape;
      continue;
    }
    const b = shapeBounds(shape);
    if (!contains(b, point, tolerance + shape.strokeWidth / 2)) continue;
    if ("points" in shape) {
      const reach = tolerance + shape.strokeWidth / 2;
      const p = shape.points;
      if (p.length < 4) return shape;
      for (let j = 2; j + 1 < p.length; j += 2)
        if (segmentDistance(point, p[j - 2], p[j - 1], p[j], p[j + 1]) <= reach) return shape;
      continue;
    }
    if (shape.type === "rectangle" || shape.type === "circle") {
      const edge = shape.type === "circle" ? ellipseEdge(b, point) : rectangleEdge(b, point);
      if (edge > tolerance) continue;
      if ((shape.fill && shape.fill !== "transparent") || shape.text || edge > -tolerance) return shape;
      inside ??= shape;
      continue;
    }
    return shape;
  }
  return connector ?? inside;
}

// Distance outside an outline. Negative values are inside it.
function rectangleEdge(b: Bounds, point: Point): number {
  return Math.max(b.x - point.x, point.x - b.x - b.width, b.y - point.y, point.y - b.y - b.height);
}

function ellipseEdge(b: Bounds, point: Point): number {
  const rx = Math.max(1e-6, b.width / 2);
  const ry = Math.max(1e-6, b.height / 2);
  const middle = center(b);
  return (Math.hypot((point.x - middle.x) / rx, (point.y - middle.y) / ry) - 1) * Math.min(rx, ry);
}

export function connectableAt(shapes: Shape[], point: Point, zoom: number, exclude?: string): Shape | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i];
    if (shape.id !== exclude && isConnectable(shape) && contains(shapeBounds(shape), point, 8 / zoom)) return shape;
  }
  return null;
}

// Every object a selection rectangle touches.
export function shapesInside(shapes: Shape[], area: Bounds): string[] {
  const ids: string[] = [];
  for (const shape of shapes) {
    if (shape.type === "connector" || shape.type === "unknown") continue;
    const b = shapeBounds(shape);
    if (!intersects(b, area)) continue;
    // A hollow frame around the whole selection rectangle was not what the pointer swept over.
    const surrounds =
      b.x < area.x && b.y < area.y && b.x + b.width > area.x + area.width && b.y + b.height > area.y + area.height;
    if (surrounds && !isBox(shape) && shape.type !== "text") continue;
    if (surrounds && shape.type === "rectangle" && (!shape.fill || shape.fill === "transparent")) continue;
    ids.push(shape.id);
  }
  return ids;
}

export interface Guide {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

// Nudge a moving selection into line with its neighbors.
export function snapBounds(moving: Bounds, targets: Bounds[], tolerance: number) {
  const best = { x: tolerance, y: tolerance };
  const shift = { x: 0, y: 0 };
  const edges = (start: number, size: number) => [start, start + size / 2, start + size];
  const movingX = edges(moving.x, moving.width);
  const movingY = edges(moving.y, moving.height);
  for (const target of targets) {
    for (const at of edges(target.x, target.width))
      for (const edge of movingX) if (Math.abs(at - edge) < Math.abs(best.x)) best.x = shift.x = at - edge;
    for (const at of edges(target.y, target.height))
      for (const edge of movingY) if (Math.abs(at - edge) < Math.abs(best.y)) best.y = shift.y = at - edge;
  }
  const guides: Guide[] = [];
  const snapped = { ...moving, x: moving.x + shift.x, y: moving.y + shift.y };
  const alignedX = edges(snapped.x, snapped.width);
  const alignedY = edges(snapped.y, snapped.height);
  const lines = new Map<string, Guide>();
  for (const target of targets) {
    for (const at of edges(target.x, target.width))
      if (alignedX.some((edge) => Math.abs(edge - at) < 0.01))
        extend(
          lines,
          "x",
          at,
          Math.min(target.y, snapped.y),
          Math.max(target.y + target.height, snapped.y + snapped.height),
        );
    for (const at of edges(target.y, target.height))
      if (alignedY.some((edge) => Math.abs(edge - at) < 0.01))
        extend(
          lines,
          "y",
          at,
          Math.min(target.x, snapped.x),
          Math.max(target.x + target.width, snapped.x + snapped.width),
        );
  }
  guides.push(...lines.values());
  return { dx: shift.x, dy: shift.y, guides };
}

function extend(lines: Map<string, Guide>, axis: "x" | "y", at: number, from: number, to: number) {
  const key = `${axis}${at.toFixed(1)}`;
  const line = lines.get(key);
  if (line) {
    line.from = Math.min(line.from, from);
    line.to = Math.max(line.to, to);
  } else lines.set(key, { axis, at, from, to });
}

// Drop points a stroke does not need. Ramer-Douglas-Peucker without recursion.
export function simplifyPoints(points: number[], tolerance: number): number[] {
  const count = points.length / 2;
  if (count < 3) return points;
  const keep = new Uint8Array(count);
  keep[0] = keep[count - 1] = 1;
  const stack: [number, number][] = [[0, count - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [first, last] = range;
    let farthest = 0;
    let index = 0;
    for (let i = first + 1; i < last; i++) {
      const distance = segmentDistance(
        { x: points[i * 2], y: points[i * 2 + 1] },
        points[first * 2],
        points[first * 2 + 1],
        points[last * 2],
        points[last * 2 + 1],
      );
      if (distance > farthest) {
        farthest = distance;
        index = i;
      }
    }
    if (farthest > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const result: number[] = [];
  for (let i = 0; i < count; i++) if (keep[i]) result.push(points[i * 2], points[i * 2 + 1]);
  return result;
}

export function roundPoints(points: number[]): number[] {
  return points.map((value) => Math.round(value * 10) / 10);
}
