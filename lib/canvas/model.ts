// Sticky note color options. Saved notes refer to these by index.
export const STICKY_COLORS = [
  { name: "Yellow", bg: "#fdf0b3", text: "#5f4708" },
  { name: "Pink", bg: "#fcd9e6", text: "#7a1c41" },
  { name: "Blue", bg: "#d3e6fd", text: "#1c3f75" },
  { name: "Green", bg: "#d2f0d8", text: "#17492a" },
  { name: "Purple", bg: "#e6dcfd", text: "#47267f" },
  { name: "Orange", bg: "#fde0c5", text: "#71340f" },
];

// "Ink" follows the theme when drawn. The rest read well on light and dark.
export const INK = "#000000";
export const STROKE_COLORS = [
  { name: "Ink", value: INK },
  { name: "Rose", value: "#e11d48" },
  { name: "Orange", value: "#ea7317" },
  { name: "Green", value: "#16a34a" },
  { name: "Blue", value: "#2f7de1" },
  { name: "Violet", value: "#8b5cf6" },
  { name: "Gray", value: "#8a93a0" },
];
export const STROKE_WIDTHS = [
  { name: "Thin", value: 2 },
  { name: "Medium", value: 4 },
  { name: "Thick", value: 8 },
];
export const MAX_TEXT_LENGTH = 5000;

export type Tool =
  | "select"
  | "pan"
  | "pen"
  | "rectangle"
  | "circle"
  | "line"
  | "arrow"
  | "text"
  | "eraser"
  | "sticky"
  | "mindmap";

export interface Point {
  x: number;
  y: number;
}

interface BaseShape {
  id: string;
  x: number;
  y: number;
  stroke: string;
  strokeWidth: number;
  fill?: string;
}

interface RectangleShape extends BaseShape {
  type: "rectangle";
  width: number;
  height: number;
  text?: string;
}

interface CircleShape extends BaseShape {
  type: "circle";
  radius: number;
  // Present only once a circle has been stretched into an ellipse.
  radiusY?: number;
  text?: string;
}

interface LineShape extends BaseShape {
  type: "line";
  points: number[];
  arrow?: boolean;
}

interface FreehandShape extends BaseShape {
  type: "freehand";
  points: number[];
}

interface TextShape extends BaseShape {
  type: "text";
  text: string;
  fontSize: number;
}

interface StickyNoteShape extends BaseShape {
  type: "sticky";
  width: number;
  height: number;
  text: string;
  colorIndex: number;
}

interface NoteEmbedShape extends BaseShape {
  type: "noteEmbed";
  width: number;
  height: number;
  noteId: string;
  noteTitle: string;
  notePreview: string;
}

interface MindMapNodeShape extends BaseShape {
  type: "mindmapNode";
  width: number;
  height: number;
  text: string;
  parentId: string | null;
  isRoot: boolean;
  collapsed: boolean;
}

interface ConnectorShape extends BaseShape {
  type: "connector";
  fromId: string;
  toId: string;
  points: number[];
  arrow?: boolean;
}

// Saved data this version cannot draw. It is carried through edits untouched, so
// one unfamiliar object never costs the rest of the canvas.
interface UnknownShape extends BaseShape {
  type: "unknown";
  raw: unknown;
}

export type Shape =
  | RectangleShape
  | CircleShape
  | LineShape
  | FreehandShape
  | TextShape
  | StickyNoteShape
  | NoteEmbedShape
  | MindMapNodeShape
  | ConnectorShape
  | UnknownShape;

export type BoxShape = Extract<Shape, { width: number }>;

export function isBox(shape: Shape): shape is BoxShape {
  return "width" in shape;
}

export function isConnectable(shape: Shape): boolean {
  return isBox(shape) || shape.type === "circle" || shape.type === "text";
}

export function holdsText(shape: Shape): shape is Extract<Shape, { text?: string }> {
  return (
    shape.type === "sticky" ||
    shape.type === "text" ||
    shape.type === "mindmapNode" ||
    shape.type === "rectangle" ||
    shape.type === "circle"
  );
}

type FieldKind = "number" | "string" | "boolean" | "points" | "parent";
type Fields = [key: string, kind: FieldKind, optional?: boolean][];

const BASE: Fields = [
  ["id", "string"],
  ["x", "number"],
  ["y", "number"],
  ["stroke", "string"],
  ["strokeWidth", "number"],
  ["fill", "string", true],
  ["type", "string"],
];
const SIZE: Fields = [
  ["width", "number"],
  ["height", "number"],
];

const FIELDS = new Map<string, Fields>([
  ["rectangle", [...BASE, ...SIZE, ["text", "string", true]]],
  ["circle", [...BASE, ["radius", "number"], ["radiusY", "number", true], ["text", "string", true]]],
  ["line", [...BASE, ["points", "points"], ["arrow", "boolean", true]]],
  ["freehand", [...BASE, ["points", "points"]]],
  ["text", [...BASE, ["text", "string"], ["fontSize", "number"]]],
  ["sticky", [...BASE, ...SIZE, ["text", "string"], ["colorIndex", "number"]]],
  ["noteEmbed", [...BASE, ...SIZE, ["noteId", "string"], ["noteTitle", "string"], ["notePreview", "string"]]],
  [
    "mindmapNode",
    [...BASE, ...SIZE, ["text", "string"], ["parentId", "parent"], ["isRoot", "boolean"], ["collapsed", "boolean"]],
  ],
  ["connector", [...BASE, ["fromId", "string"], ["toId", "string"], ["points", "points"], ["arrow", "boolean", true]]],
]);

function isValid(value: unknown, kind: FieldKind): boolean {
  switch (kind) {
    case "number":
      return Number.isFinite(value);
    case "points":
      return Array.isArray(value) && value.every(Number.isFinite);
    case "parent":
      return value === null || typeof value === "string";
    default:
      return typeof value === kind;
  }
}

// Keep the known fields of a shape, in their saved order. A hand-written check
// keeps a schema library out of every page that shows a canvas thumbnail.
function normalizeShape(value: unknown): Shape | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const fields = typeof source.type === "string" ? FIELDS.get(source.type) : undefined;
  if (!fields) return null;
  const result: Record<string, unknown> = {};
  for (const [key, kind, optional] of fields) {
    const field = source[key];
    if (field === undefined && optional) continue;
    if (!isValid(field, kind)) return null;
    result[key] = field;
  }
  return result as unknown as Shape;
}

export function readShapes(content: string): Shape[] {
  try {
    const parsed: unknown = JSON.parse(content || '{"shapes":[]}');
    if (!parsed || typeof parsed !== "object" || !("shapes" in parsed) || !Array.isArray(parsed.shapes))
      throw new Error("Canvas content has no shapes");
    return parsed.shapes.map(
      (raw: unknown, index): Shape =>
        normalizeShape(raw) ?? {
          id: `unknown_${index}`,
          type: "unknown",
          x: 0,
          y: 0,
          stroke: INK,
          strokeWidth: 0,
          raw,
        },
    );
  } catch (error) {
    console.error("Failed to parse canvas content:", error);
    return [];
  }
}

// Shapes are never changed in place, so each one only has to be encoded once.
const encoded = new WeakMap<Shape, string>();

function encodeShape(shape: Shape): string {
  const cached = encoded.get(shape);
  if (cached !== undefined) return cached;
  const value = shape.type === "unknown" ? shape.raw : normalizeShape(shape);
  if (value === null && shape.type !== "unknown") throw new Error(`Cannot save an invalid ${shape.type}`);
  const json = JSON.stringify(value) ?? "null";
  encoded.set(shape, json);
  return json;
}

// Use the persisted field order for comparisons, regardless of creation order.
export function serializeShapes(shapes: Shape[]): string {
  return `{"shapes":[${shapes.map(encodeShape).join(",")}]}`;
}

export function generateId(): string {
  return `shape_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

// Copies get new ids. Connectors come along only when both of their ends do.
export function cloneShapes(shapes: Shape[]): Shape[] {
  const ids = new Map(shapes.map((shape) => [shape.id, generateId()]));
  const copies: Shape[] = [];
  for (const shape of shapes) {
    const id = ids.get(shape.id);
    if (!id || shape.type === "unknown") continue;
    if (shape.type === "connector") {
      const fromId = ids.get(shape.fromId);
      const toId = ids.get(shape.toId);
      if (fromId && toId) copies.push({ ...shape, id, fromId, toId });
    } else if (shape.type === "mindmapNode")
      copies.push({ ...shape, id, parentId: (shape.parentId && ids.get(shape.parentId)) || null });
    else copies.push({ ...shape, id });
  }
  return copies;
}

export function describeShape(shape: Shape): string {
  switch (shape.type) {
    case "noteEmbed":
      return "Embedded note";
    case "mindmapNode":
      return "Mind map idea";
    case "sticky":
      return "Sticky note";
    case "freehand":
      return "Drawing";
    case "connector":
      return "Connection";
    case "line":
      return shape.arrow ? "Arrow" : "Line";
    case "unknown":
      return "Object";
    default:
      return shape.type[0].toUpperCase() + shape.type.slice(1);
  }
}

export function shapeLabel(shape: Shape): string {
  if (shape.type === "noteEmbed") return shape.noteTitle || "Untitled";
  if (holdsText(shape) && shape.text?.trim()) return shape.text.trim();
  return "";
}
