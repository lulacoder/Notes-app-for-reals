import { STICKY_COLORS, type Shape } from "./model";

// Drawn text and the inline editor share this module, so words do not move when editing starts.

export const TEXT_LINE_HEIGHT = 1.35;
const FALLBACK_FONT = "ui-sans-serif, system-ui, sans-serif";

let family = FALLBACK_FONT;
let context: OffscreenCanvasRenderingContext2D | null | undefined;
let layouts = new WeakMap<Shape, TextLayout | null>();
let widths = new WeakMap<Shape, number>();
let widthCache = new Map<string, number>();
let revision = 0;

export interface TextLayout {
  fontSize: number;
  lineHeight: number;
  weight: number;
  align: "left" | "center";
  lines: string[];
  // Position of the first line box, and the width lines wrap at.
  x: number;
  y: number;
  width: number;
}

export function fontFamily(): string {
  return family;
}

// Changes whenever measurements taken earlier no longer apply.
export function textRevision(): number {
  return revision;
}

// Use the app font once it is known and again once it has downloaded.
export function refreshFonts(): void {
  if (typeof document !== "undefined")
    family = getComputedStyle(document.body).getPropertyValue("--font-geist-sans").trim() || FALLBACK_FONT;
  layouts = new WeakMap();
  widths = new WeakMap();
  widthCache = new Map();
  revision++;
}

export function font(size: number, weight = 400): string {
  return `${weight} ${size}px ${family}`;
}

function measuring() {
  if (context === undefined)
    context = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
  return context;
}

// Measure at one size and scale, so resizing text does not measure it again.
export function measureText(text: string, size: number, weight = 400): number {
  const ctx = measuring();
  if (!ctx) return text.length * size * 0.62;
  const key = `${weight}:${text}`;
  let width = widthCache.get(key);
  if (width === undefined) {
    ctx.font = font(100, weight);
    width = ctx.measureText(text).width / 100;
    if (widthCache.size > 20000) widthCache.clear();
    widthCache.set(key, width);
  }
  return width * size;
}

// Distance from the top of a line box to its baseline, matching browser layout.
export function baselineOffset(size: number, lineHeight: number): number {
  const ctx = measuring();
  let ascent = 0.93;
  let descent = 0.24;
  if (ctx) {
    ctx.font = font(100);
    const metrics = ctx.measureText("x");
    ascent = metrics.fontBoundingBoxAscent / 100;
    descent = metrics.fontBoundingBoxDescent / 100;
  }
  return (lineHeight - (ascent + descent) * size) / 2 + ascent * size;
}

export function wrapText(text: string, width: number, size: number, weight = 400): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/[^\S\n]+/)) {
      const next = line ? `${line} ${word}` : word;
      if (measureText(next, size, weight) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      // Break a word that is wider than the whole line.
      while (line.length > 1 && measureText(line, size, weight) > width) {
        let low = 1;
        let high = line.length - 1;
        while (low < high) {
          const middle = Math.ceil((low + high) / 2);
          if (measureText(line.slice(0, middle), size, weight) <= width) low = middle;
          else high = middle - 1;
        }
        lines.push(line.slice(0, low));
        line = line.slice(low);
      }
    }
    lines.push(line);
  }
  return lines;
}

// The widest line of a text object, used for its bounds.
export function textShapeWidth(shape: Extract<Shape, { type: "text" }>): number {
  let width = widths.get(shape);
  if (width === undefined) {
    width = shape.fontSize * 0.5;
    for (const line of shape.text.split("\n")) width = Math.max(width, measureText(line, shape.fontSize));
    widths.set(shape, width);
  }
  return width;
}

const STICKY_SIZES = [22, 20, 18, 16, 15, 14, 13, 12, 11];
const LABEL_SIZES = [16, 15, 14, 13, 12, 11];

function fitLines(text: string, width: number, height: number, sizes: number[], weight: number) {
  let size = sizes[0];
  let lines: string[] = [];
  for (size of sizes) {
    lines = wrapText(text, width, size, weight);
    const wide = lines.every((line) => measureText(line, size, weight) <= width + 0.5);
    if (wide && lines.length * size * TEXT_LINE_HEIGHT <= height) break;
  }
  return { size, lines: lines.slice(0, Math.max(1, Math.floor(height / (size * TEXT_LINE_HEIGHT)))) };
}

export function layoutText(shape: Shape): TextLayout | null {
  const cached = layouts.get(shape);
  if (cached !== undefined) return cached;
  const layout = computeLayout(shape);
  layouts.set(shape, layout);
  return layout;
}

function computeLayout(shape: Shape): TextLayout | null {
  switch (shape.type) {
    case "text": {
      // Saved text is anchored at the baseline of its first line, 1.4em apart.
      const lineHeight = shape.fontSize * 1.4;
      return {
        fontSize: shape.fontSize,
        lineHeight,
        weight: 400,
        align: "left",
        lines: shape.text.split("\n"),
        x: shape.x,
        y: shape.y - baselineOffset(shape.fontSize, lineHeight),
        width: textShapeWidth(shape),
      };
    }
    case "sticky": {
      const box = positive(shape.x, shape.y, shape.width, shape.height);
      const width = Math.max(20, box.width - 32);
      const { size, lines } = fitLines(shape.text, width, Math.max(16, box.height - 32), STICKY_SIZES, 500);
      return {
        fontSize: size,
        lineHeight: size * TEXT_LINE_HEIGHT,
        weight: 500,
        align: "left",
        lines,
        x: box.x + 16,
        y: box.y + 16,
        width,
      };
    }
    case "mindmapNode":
    case "rectangle":
    case "circle": {
      const text = shape.text ?? "";
      const box =
        shape.type === "circle"
          ? ellipseTextBox(shape.x, shape.y, Math.abs(shape.radius), Math.abs(shape.radiusY ?? shape.radius))
          : positive(shape.x, shape.y, shape.width, shape.height);
      const weight = shape.type === "mindmapNode" && shape.isRoot ? 600 : 500;
      const pad = shape.type === "circle" ? 2 : 14;
      const width = Math.max(20, box.width - pad * 2);
      const { size, lines } = fitLines(text, width, Math.max(14, box.height - 12), LABEL_SIZES, weight);
      const lineHeight = size * TEXT_LINE_HEIGHT;
      return {
        fontSize: size,
        lineHeight,
        weight,
        align: "center",
        lines,
        x: box.x + (box.width - width) / 2,
        y: box.y + (box.height - lines.length * lineHeight) / 2,
        width,
      };
    }
    default:
      return null;
  }
}

function positive(x: number, y: number, width: number, height: number) {
  return { x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) };
}

// The largest rectangle inside an ellipse.
function ellipseTextBox(x: number, y: number, rx: number, ry: number) {
  return { x: x - rx * Math.SQRT1_2, y: y - ry * Math.SQRT1_2, width: rx * Math.SQRT2, height: ry * Math.SQRT2 };
}

export function stickyColor(index: number) {
  const count = STICKY_COLORS.length;
  return STICKY_COLORS[((Math.trunc(index) % count) + count) % count];
}
