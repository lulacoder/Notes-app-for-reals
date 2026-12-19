import { holdsText, type Shape } from "./model";
import {
  connectorCurve,
  shapeBounds,
  simplifyPoints,
  toScreen,
  type Bounds,
  type Curve,
  type Guide,
  type Side,
  type Viewport,
  sidePoint,
} from "./geometry";
import { baselineOffset, font, layoutText, stickyColor, textRevision, wrapText, type TextLayout } from "./text";

const LIGHT = {
  background: "#fbfaf8",
  dot: "#dad6cf",
  ink: "#23262b",
  card: "#ffffff",
  border: "#e4e0da",
  muted: "#737a84",
  accent: "#e11d48",
  accentSoft: "rgba(225, 29, 72, 0.08)",
  shadow: "rgba(40, 32, 20, 0.014)",
};
const DARK: typeof LIGHT = {
  background: "#0d0e13",
  dot: "#2a2c36",
  ink: "#e9ebef",
  card: "#1a1c24",
  border: "#31343f",
  muted: "#9aa0ad",
  accent: "#fb5b7c",
  accentSoft: "rgba(251, 91, 124, 0.12)",
  shadow: "rgba(0, 0, 0, 0.07)",
};

export interface NoteSummary {
  title: string;
  preview: string;
}

interface SceneOptions {
  width: number;
  height: number;
  view: Viewport;
  dark: boolean;
  dpr?: number;
  grid?: boolean;
  byId?: ReadonlyMap<string, Shape>;
  // The object being typed into. The inline editor draws its text.
  editing?: string | null;
  faded?: ReadonlySet<string>;
  // Current titles and previews for embedded notes.
  notes?: ReadonlyMap<string, NoteSummary>;
}

export function canvasTheme(dark: boolean) {
  return dark ? DARK : LIGHT;
}

// Black and white drawings swap with the theme.
export function inkColor(color: string, dark: boolean): string {
  const match = /^#(000000|ffffff)([0-9a-f]{2})?$/i.exec(color.length === 4 ? color + color.slice(1) : color);
  return match ? (dark ? DARK : LIGHT).ink + (match[2] ?? "") : color;
}

export function textColor(shape: Shape, dark: boolean): string {
  if (shape.type === "sticky") return stickyColor(shape.colorIndex).text;
  if (shape.type === "mindmapNode") return shape.isRoot ? "#ffffff" : canvasTheme(dark).ink;
  return inkColor(shape.stroke, dark);
}

export function renderScene(ctx: CanvasRenderingContext2D, shapes: Shape[], options: SceneOptions) {
  const { width, height, view, dark, grid = true, dpr = 1, editing, faded, notes } = options;
  const theme = canvasTheme(dark);
  const byId = options.byId ?? new Map(shapes.map((shape) => [shape.id, shape]));
  const { zoom } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, width, height);
  if (grid) drawGrid(ctx, width, height, view, dpr, theme.dot);

  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * view.x, dpr * view.y);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const left = -view.x / zoom;
  const top = -view.y / zoom;
  const right = left + width / zoom;
  const bottom = top + height / zoom;
  const visible = (b: Bounds, margin: number) =>
    b.x + b.width + margin >= left && b.x - margin <= right && b.y + b.height + margin >= top && b.y - margin <= bottom;

  // Connections sit beneath everything they join.
  for (const shape of shapes) {
    if (shape.type !== "connector") continue;
    const from = byId.get(shape.fromId);
    const to = byId.get(shape.toId);
    if (!from || !to) continue;
    const curve = connectorCurve(shapeBounds(from), shapeBounds(to));
    const x = Math.min(curve.start.x, curve.end.x, curve.c1.x, curve.c2.x);
    const y = Math.min(curve.start.y, curve.end.y, curve.c1.y, curve.c2.y);
    const area = {
      x,
      y,
      width: Math.max(curve.start.x, curve.end.x, curve.c1.x, curve.c2.x) - x,
      height: Math.max(curve.start.y, curve.end.y, curve.c1.y, curve.c2.y) - y,
    };
    if (!visible(area, 12)) continue;
    ctx.globalAlpha = faded?.has(shape.id) || faded?.has(shape.fromId) || faded?.has(shape.toId) ? 0.2 : 1;
    ctx.strokeStyle = ctx.fillStyle = inkColor(shape.stroke, dark);
    ctx.lineWidth = Math.max(shape.strokeWidth, 1 / zoom);
    drawCurve(ctx, curve, !!shape.arrow, shape.strokeWidth);
  }

  for (const shape of shapes) {
    if (shape.type === "connector" || shape.type === "unknown") continue;
    const b = shapeBounds(shape);
    if (!visible(b, shape.strokeWidth + 12)) continue;
    const size = Math.max(b.width, b.height) * zoom;
    if (size < 0.6) continue;
    ctx.globalAlpha = faded?.has(shape.id) ? 0.2 : 1;
    switch (shape.type) {
      case "rectangle":
      case "circle":
        ctx.beginPath();
        if (shape.type === "circle") ctx.ellipse(shape.x, shape.y, b.width / 2, b.height / 2, 0, 0, Math.PI * 2);
        else boxPath(ctx, b, Math.min(12, b.width / 4, b.height / 4), zoom);
        if (shape.fill && shape.fill !== "transparent") {
          ctx.fillStyle = inkColor(shape.fill, dark);
          ctx.fill();
        }
        ctx.strokeStyle = inkColor(shape.stroke, dark);
        ctx.lineWidth = shape.strokeWidth;
        ctx.stroke();
        break;
      case "line":
        if (shape.points.length < 4) break;
        ctx.strokeStyle = ctx.fillStyle = inkColor(shape.stroke, dark);
        ctx.lineWidth = shape.strokeWidth;
        drawLine(ctx, shape.points, !!shape.arrow, shape.strokeWidth);
        break;
      case "freehand":
        if (shape.points.length < 2) break;
        ctx.strokeStyle = inkColor(shape.stroke, dark);
        ctx.lineWidth = Math.max(shape.strokeWidth, 0.75 / zoom);
        ctx.stroke(strokePath(shape, zoom));
        break;
      case "sticky":
        if (size > 40) drawShadow(ctx, b, 10, zoom, theme.shadow);
        ctx.fillStyle = stickyColor(shape.colorIndex).bg;
        fillBox(ctx, b, 10, zoom);
        break;
      case "noteEmbed":
        drawNote(
          ctx,
          b,
          notes?.get(shape.noteId) ?? { title: shape.noteTitle, preview: shape.notePreview },
          zoom,
          theme,
          shape,
        );
        break;
      case "mindmapNode":
        ctx.fillStyle = shape.isRoot ? LIGHT.accent : theme.card;
        ctx.beginPath();
        boxPath(ctx, b, Math.min(18, b.height / 2), zoom);
        ctx.fill();
        if (!shape.isRoot) {
          ctx.strokeStyle = theme.border;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        break;
    }
    if (holdsText(shape) && shape.text && shape.id !== editing) {
      const layout = layoutText(shape);
      if (layout) drawText(ctx, layout, zoom, textColor(shape, dark));
    }
  }
  ctx.globalAlpha = 1;
}

// One patterned rectangle covers the view, however many dots that is.
let dotTile: { key: string; canvas: HTMLCanvasElement } | null = null;

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: Viewport,
  dpr: number,
  color: string,
) {
  // Keep dots a comfortable distance apart at every zoom.
  let step = 24 * view.zoom;
  while (step < 18) step *= 2;
  while (step > 44) step /= 2;
  // Draw the tile at its final size so dots stay crisp.
  const pixels = Math.round(step * dpr);
  const key = `${color}:${pixels}:${dpr}`;
  if (dotTile?.key !== key) {
    const canvas = dotTile?.canvas ?? document.createElement("canvas");
    canvas.width = canvas.height = pixels;
    const tile = canvas.getContext("2d");
    if (!tile) return;
    tile.fillStyle = color;
    tile.beginPath();
    tile.arc(pixels / 2, pixels / 2, 1.1 * dpr, 0, Math.PI * 2);
    tile.fill();
    dotTile = { key, canvas };
  }
  const pattern = ctx.createPattern(dotTile.canvas, "repeat");
  if (!pattern) return;
  const scale = step / pixels;
  pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, view.x - step / 2, view.y - step / 2]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
}

function boxPath(ctx: CanvasRenderingContext2D, b: Bounds, radius: number, zoom: number) {
  if (radius * zoom < 1.5) ctx.rect(b.x, b.y, b.width, b.height);
  else ctx.roundRect(b.x, b.y, b.width, b.height, radius);
}

function fillBox(ctx: CanvasRenderingContext2D, b: Bounds, radius: number, zoom: number) {
  if (radius * zoom < 1.5) return ctx.fillRect(b.x, b.y, b.width, b.height);
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.width, b.height, radius);
  ctx.fill();
}

// Layered boxes look like a soft shadow, at a fraction of the cost of a blurred one.
function drawShadow(ctx: CanvasRenderingContext2D, b: Bounds, radius: number, zoom: number, color: string) {
  ctx.fillStyle = color;
  for (let spread = -1; spread <= 9; spread += 2) {
    ctx.beginPath();
    boxPath(
      ctx,
      { x: b.x - spread, y: b.y - spread + 4, width: b.width + spread * 2, height: b.height + spread * 2 },
      radius + spread,
      zoom,
    );
    ctx.fill();
  }
}

function drawText(ctx: CanvasRenderingContext2D, layout: TextLayout, zoom: number, color: string) {
  const pixels = layout.fontSize * zoom;
  ctx.fillStyle = color;
  if (pixels < 4.5) {
    // Too small to read: hint at the lines instead.
    if (pixels < 1.2) return;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.4;
    const lineWidth = layout.width * 0.8;
    for (let i = 0; i < layout.lines.length; i++) {
      const last = i === layout.lines.length - 1 && i > 0 ? 0.55 : 1;
      const length = Math.min(lineWidth, layout.lines[i].length * layout.fontSize * 0.5) * last;
      const x = layout.align === "center" ? layout.x + (layout.width - length) / 2 : layout.x;
      ctx.fillRect(x, layout.y + i * layout.lineHeight + layout.fontSize * 0.45, length, layout.fontSize * 0.45);
    }
    ctx.globalAlpha = alpha;
    return;
  }
  ctx.font = font(layout.fontSize, layout.weight);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = layout.align;
  const x = layout.align === "center" ? layout.x + layout.width / 2 : layout.x;
  const baseline = layout.y + baselineFor(layout.fontSize, layout.lineHeight);
  for (let i = 0; i < layout.lines.length; i++)
    if (layout.lines[i]) ctx.fillText(layout.lines[i], x, baseline + i * layout.lineHeight);
}

const baselines = new Map<string, number>();
let baselineRevision = -1;

function baselineFor(size: number, lineHeight: number): number {
  if (baselineRevision !== textRevision()) {
    baselineRevision = textRevision();
    baselines.clear();
  }
  const key = `${size}:${lineHeight}`;
  let value = baselines.get(key);
  if (value === undefined) {
    value = baselineOffset(size, lineHeight);
    if (baselines.size > 500) baselines.clear();
    baselines.set(key, value);
  }
  return value;
}

interface NoteLayout {
  revision: number;
  note: NoteSummary;
  title: string[];
  preview: string[];
}
const noteLayouts = new WeakMap<Shape, NoteLayout>();

function drawNote(
  ctx: CanvasRenderingContext2D,
  b: Bounds,
  note: NoteSummary,
  zoom: number,
  theme: typeof LIGHT,
  shape: Shape,
) {
  if (Math.max(b.width, b.height) * zoom > 40) drawShadow(ctx, b, 14, zoom, theme.shadow);
  ctx.fillStyle = theme.card;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  boxPath(ctx, b, 14, zoom);
  ctx.fill();
  ctx.stroke();
  const width = Math.max(20, b.width - 36);
  let layout = noteLayouts.get(shape);
  if (
    !layout ||
    layout.revision !== textRevision() ||
    layout.note.title !== note.title ||
    layout.note.preview !== note.preview
  ) {
    layout = {
      revision: textRevision(),
      note,
      title: wrapText(note.title || "Untitled", width, 16, 600).slice(0, 2),
      preview: wrapText(note.preview, width, 13),
    };
    noteLayouts.set(shape, layout);
  }
  const base = { align: "left" as const, x: b.x + 18, width };
  ctx.fillStyle = theme.accent;
  fillBox(ctx, { x: b.x + 18, y: b.y + 18, width: 22, height: 4 }, 2, zoom);
  drawText(
    ctx,
    { ...base, fontSize: 16, lineHeight: 21, weight: 600, lines: layout.title, y: b.y + 32 },
    zoom,
    theme.ink,
  );
  const y = b.y + 32 + layout.title.length * 21 + 8;
  const rows = Math.max(0, Math.floor((b.y + b.height - 16 - y) / 19));
  drawText(
    ctx,
    { ...base, fontSize: 13, lineHeight: 19, weight: 400, lines: layout.preview.slice(0, rows), y },
    zoom,
    theme.muted,
  );
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, strokeWidth: number) {
  const length = 8 + strokeWidth * 2;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(angle - 0.45) * length, y - Math.sin(angle - 0.45) * length);
  ctx.lineTo(x, y);
  ctx.lineTo(x - Math.cos(angle + 0.45) * length, y - Math.sin(angle + 0.45) * length);
  ctx.stroke();
}

function drawCurve(ctx: CanvasRenderingContext2D, { start, c1, c2, end }: Curve, arrow: boolean, strokeWidth: number) {
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
  ctx.stroke();
  if (arrow) arrowHead(ctx, end.x, end.y, Math.atan2(end.y - c2.y, end.x - c2.x), strokeWidth);
}

function drawLine(ctx: CanvasRenderingContext2D, points: number[], arrow: boolean, strokeWidth: number) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i + 1 < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
  const n = points.length;
  if (arrow)
    arrowHead(
      ctx,
      points[n - 2],
      points[n - 1],
      Math.atan2(points[n - 1] - points[n - 3], points[n - 2] - points[n - 4]),
      strokeWidth,
    );
}

// Keep drawn strokes as ready-made paths, with lighter copies for when they are far away.
const strokePaths = new WeakMap<Shape, (Path2D | undefined)[]>();
const DETAIL = [
  { above: 0.4, tolerance: 0 },
  { above: 0.15, tolerance: 2 },
  { above: 0, tolerance: 8 },
];

function strokePath(shape: Extract<Shape, { type: "freehand" }>, zoom: number): Path2D {
  const level = DETAIL.findIndex((detail) => zoom > detail.above);
  let paths = strokePaths.get(shape);
  if (!paths) strokePaths.set(shape, (paths = []));
  return (paths[level] ??= smoothPath(
    DETAIL[level].tolerance ? simplifyPoints(shape.points, DETAIL[level].tolerance) : shape.points,
  ));
}

export function smoothPath(points: number[]): Path2D {
  const path = new Path2D();
  path.moveTo(points[0], points[1]);
  if (points.length < 4) path.lineTo(points[0] + 0.01, points[1]);
  for (let i = 2; i + 3 < points.length; i += 2)
    path.quadraticCurveTo(
      points[i],
      points[i + 1],
      (points[i] + points[i + 2]) / 2,
      (points[i + 1] + points[i + 3]) / 2,
    );
  if (points.length >= 4) path.lineTo(points[points.length - 2], points[points.length - 1]);
  return path;
}

interface OverlayOptions {
  width: number;
  height: number;
  view: Viewport;
  dark: boolean;
  dpr: number;
  selected: Shape[];
  byId: ReadonlyMap<string, Shape>;
  // The rectangle around the selection, when it has handles.
  frame: Bounds | null;
  endpoints: { x: number; y: number }[] | null;
  connect: Bounds | null;
  hover: Shape | null;
  target: Shape | null;
  marquee: Bounds | null;
  guides: Guide[];
  draft: Shape | null;
  connection: Curve | null;
  arrow: boolean;
}

export const CONNECT_DISTANCE = 22;

// Everything about the current gesture. It has its own layer, so drawing and
// selecting never repaint the canvas beneath.
export function renderOverlay(ctx: CanvasRenderingContext2D, options: OverlayOptions) {
  const { width, height, view, dark, dpr } = options;
  const theme = canvasTheme(dark);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (options.draft || options.connection) {
    ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * view.x, dpr * view.y);
    if (options.draft) drawDraft(ctx, options.draft, dark, view.zoom);
    if (options.connection) {
      ctx.strokeStyle = ctx.fillStyle = theme.accent;
      ctx.lineWidth = 2;
      drawCurve(ctx, options.connection, options.arrow, 2);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const outline = (shape: Shape, lineWidth: number) => {
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = lineWidth;
    if (shape.type === "connector") {
      const from = options.byId.get(shape.fromId);
      const to = options.byId.get(shape.toId);
      if (!from || !to) return;
      const curve = connectorCurve(shapeBounds(from), shapeBounds(to));
      drawCurve(
        ctx,
        {
          start: toScreen(curve.start, view),
          c1: toScreen(curve.c1, view),
          c2: toScreen(curve.c2, view),
          end: toScreen(curve.end, view),
        },
        false,
        lineWidth,
      );
      return;
    }
    const b = screenBounds(shapeBounds(shape), view);
    ctx.beginPath();
    if (shape.type === "circle")
      ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2 + 2, b.height / 2 + 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(b.x - 2, b.y - 2, b.width + 4, b.height + 4, 4);
    ctx.stroke();
  };

  if (options.hover) {
    ctx.globalAlpha = 0.5;
    outline(options.hover, 1.5);
    ctx.globalAlpha = 1;
  }
  if (options.target) outline(options.target, 2.5);
  if (!options.endpoints && (options.selected.length > 1 || !options.frame))
    for (const shape of options.selected) outline(shape, 1.25);

  if (options.frame) {
    const b = screenBounds(options.frame, view);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x, b.y, b.width, b.height);
    for (const [x, y] of [
      [b.x, b.y],
      [b.x + b.width, b.y],
      [b.x, b.y + b.height],
      [b.x + b.width, b.y + b.height],
    ]) {
      ctx.beginPath();
      ctx.roundRect(x - 4.5, y - 4.5, 9, 9, 3);
      ctx.fillStyle = theme.card;
      ctx.fill();
      ctx.stroke();
    }
  }
  if (options.endpoints)
    for (const point of options.endpoints) {
      const { x, y } = toScreen(point, view);
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = theme.card;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }
  if (options.connect)
    for (const side of ["n", "e", "s", "w"] satisfies Side[]) {
      const { x, y } = sidePoint(screenBounds(options.connect, view), side, CONNECT_DISTANCE);
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = theme.card;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.25;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 3.5, y);
      ctx.lineTo(x + 3.5, y);
      ctx.moveTo(x, y - 3.5);
      ctx.lineTo(x, y + 3.5);
      ctx.stroke();
    }
  for (const guide of options.guides) {
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (guide.axis === "x") {
      const x = Math.round(guide.at * view.zoom + view.x) + 0.5;
      ctx.moveTo(x, guide.from * view.zoom + view.y);
      ctx.lineTo(x, guide.to * view.zoom + view.y);
    } else {
      const y = Math.round(guide.at * view.zoom + view.y) + 0.5;
      ctx.moveTo(guide.from * view.zoom + view.x, y);
      ctx.lineTo(guide.to * view.zoom + view.x, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (options.marquee) {
    const b = screenBounds(options.marquee, view);
    ctx.fillStyle = theme.accentSoft;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.width, b.height, 4);
    ctx.fill();
    ctx.stroke();
  }
}

function drawDraft(ctx: CanvasRenderingContext2D, shape: Shape, dark: boolean, zoom: number) {
  ctx.strokeStyle = ctx.fillStyle = inkColor(shape.stroke, dark);
  ctx.lineWidth = shape.strokeWidth;
  if (shape.type === "freehand") ctx.stroke(smoothPath(shape.points));
  else if (shape.type === "line") drawLine(ctx, shape.points, !!shape.arrow, shape.strokeWidth);
  else {
    const b = shapeBounds(shape);
    ctx.beginPath();
    if (shape.type === "circle") ctx.ellipse(shape.x, shape.y, b.width / 2, b.height / 2, 0, 0, Math.PI * 2);
    else boxPath(ctx, b, Math.min(12, b.width / 4, b.height / 4), zoom);
    if (shape.fill && shape.fill !== "transparent") {
      ctx.fillStyle = inkColor(shape.fill, dark);
      ctx.fill();
    }
    ctx.stroke();
  }
}

export function screenBounds(b: Bounds, view: Viewport): Bounds {
  return {
    x: b.x * view.zoom + view.x,
    y: b.y * view.zoom + view.y,
    width: b.width * view.zoom,
    height: b.height * view.zoom,
  };
}

export function exportImage(
  shapes: Shape[],
  bounds: Bounds,
  dark: boolean,
  notes: ReadonlyMap<string, NoteSummary>,
): HTMLCanvasElement | null {
  const padding = 48;
  const zoom = Math.min(2, 4096 / (Math.max(bounds.width, bounds.height) + padding * 2));
  const output = document.createElement("canvas");
  output.width = Math.ceil((bounds.width + padding * 2) * zoom);
  output.height = Math.ceil((bounds.height + padding * 2) * zoom);
  const ctx = output.getContext("2d");
  if (!ctx) return null;
  renderScene(ctx, shapes, {
    width: output.width,
    height: output.height,
    dark,
    grid: false,
    notes,
    view: { zoom, x: (padding - bounds.x) * zoom, y: (padding - bounds.y) * zoom },
  });
  return output;
}
