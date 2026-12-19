import {
  INK,
  cloneShapes,
  generateId,
  holdsText,
  isBox,
  isConnectable,
  MAX_TEXT_LENGTH,
  type Point,
  type Shape,
  type Tool,
} from "./model";
import {
  center,
  clampZoom,
  connectableAt,
  connectorCurve,
  deleteShapes,
  fitBounds,
  hitTest,
  intersects,
  mixViews,
  reconnect,
  resizeBounds,
  roundPoints,
  scaleShape,
  sceneBounds,
  shapeBounds,
  shapesInside,
  sidePoint,
  simplifyPoints,
  snapBounds,
  toScreen,
  toWorld,
  translateShape,
  unionBounds,
  zoomAt,
  type Bounds,
  type Guide,
  type Handle,
  type Side,
  type Viewport,
} from "./geometry";
import { CONNECT_DISTANCE, renderOverlay, renderScene, screenBounds, type NoteSummary } from "./render";
import { refreshFonts } from "./text";

const HISTORY_LIMIT = 100;
const DRAG_THRESHOLD = 4;
const MAX_PIXEL_RATIO = 2.5;
const NUDGE_WINDOW = 800;
// Room kept clear for the floating controls when fitting content.
const INSET = { top: 76, right: 32, bottom: 104, left: 32 };

export interface CanvasStyle {
  stroke: string;
  strokeWidth: number;
  filled: boolean;
  sticky: number;
}

export interface CanvasSnapshot {
  shapes: Shape[];
  tool: Tool;
  selection: readonly string[];
  editing: string | null;
  style: CanvasStyle;
  canUndo: boolean;
  canRedo: boolean;
  // Percent, rounded. The exact camera stays out of React.
  zoom: number;
  // Something is being dragged or drawn.
  busy: boolean;
  // Everything on the canvas is out of view.
  lost: boolean;
}

type Gesture =
  | { kind: "pan"; start: Point; view: Viewport; samples: { at: number; point: Point }[] }
  | { kind: "pinch"; distance: number; center: Point; view: Viewport }
  | { kind: "marquee"; start: Point; keep: readonly string[] }
  | {
      kind: "move";
      start: Point;
      origin: Point;
      base: Shape[];
      ids: ReadonlySet<string>;
      bounds: Bounds;
      targets: Bounds[];
      moved: boolean;
      clicked: string;
      copy: boolean;
      toggled: boolean;
    }
  | { kind: "resize"; handle: Handle; start: Point; base: Shape[]; ids: ReadonlySet<string>; from: Bounds }
  | { kind: "endpoint"; id: string; end: 0 | 1; base: Shape[] }
  | { kind: "draw"; start: Point; origin: Point; moved: boolean }
  | { kind: "erase"; ids: Set<string>; last: Point }
  | { kind: "connect"; from: Shape; side: Side | null; start: Point; origin: Point; moved: boolean }
  | { kind: "place"; tool: "text" | "sticky" | "mindmap"; origin: Point };

interface Pointer extends Point {
  shift: boolean;
  alt: boolean;
  mod: boolean;
}

interface Attachment {
  host: HTMLElement;
  scene: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
  view: Viewport | null;
  onView: (view: Viewport) => void;
  onOpenNote: (id: string) => void;
}

const CURSORS: Record<Handle, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
};

export type NudgeDirection = "left" | "right" | "up" | "down";

// What a keyboard shortcut asks the canvas to do.
export type CanvasCommand =
  | "cancel"
  | "delete"
  | "edit"
  | "addConnected"
  | "undo"
  | "redo"
  | "selectAll"
  | "duplicate"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "fitAll"
  | "fitSelection"
  | "bringToFront"
  | "sendToBack"
  | { tool: Tool }
  | { nudge: NudgeDirection; far?: boolean };

// The canvas itself. It owns the objects, camera, and gestures, and paints at most
// once per frame. React subscribes to snapshots and never sees the camera move.
export class CanvasEngine {
  private shapes: Shape[];
  private past: Shape[][] = [];
  private future: Shape[][] = [];
  private lastCommit = { tag: "", at: 0 };
  // What is on screen: `shapes`, or a gesture's preview of them.
  private display: Shape[];
  private index = new Map<string, Shape>();
  private content: Bounds | null = null;

  private tool: Tool = "select";
  private selection: string[] = [];
  private editing: { id: string; base: Shape[]; fresh: Shape | null } | null = null;
  private style: CanvasStyle = { stroke: INK, strokeWidth: 2, filled: false, sticky: 0 };
  private notes: ReadonlyMap<string, NoteSummary> = new Map();
  private dark = false;

  private view: Viewport = { x: 0, y: 0, zoom: 1 };
  private size = { width: 0, height: 0, dpr: 1 };
  private flight: { from: Viewport; to: Viewport; start: number; duration: number } | null = null;
  private glide: Point | null = null;
  private wheelPan: Point | null = null;
  private wheelZoom: { point: Point; zoom: number } | null = null;

  private gesture: Gesture | null = null;
  private gestureDirty = false;
  private pointers = new Map<number, Point>();
  private pointer: Pointer = { x: 0, y: 0, shift: false, alt: false, mod: false };
  // Whether the pointers now down are fingers.
  private touching = false;
  private pointerInside = false;
  private lastTap = { at: 0, x: 0, y: 0 };
  // The physical key held down to pan, such as "Space".
  private panKey: string | null = null;
  private draft: Shape | null = null;
  private guides: Guide[] = [];
  private marquee: Bounds | null = null;
  private hover: string | null = null;
  private target: Shape | null = null;
  private clipboard: Shape[] = [];

  private attached: Attachment | null = null;
  private sceneContext: CanvasRenderingContext2D | null = null;
  private overlayContext: CanvasRenderingContext2D | null = null;
  private frameId: number | null = null;
  private frameTime = 0;
  private sceneDirty = true;
  private overlayDirty = true;
  private viewTimer: ReturnType<typeof setTimeout> | null = null;

  private listeners = new Set<() => void>();
  private frameListeners = new Set<() => void>();
  private snapshot: CanvasSnapshot;

  constructor(shapes: Shape[]) {
    this.shapes = this.display = shapes;
    this.reindex();
    this.snapshot = this.createSnapshot();
  }

  // --- Subscriptions -------------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  // Runs after each painted frame, for controls that follow objects on the canvas.
  onFrame(listener: () => void) {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  private createSnapshot(): CanvasSnapshot {
    return {
      shapes: this.shapes,
      tool: this.tool,
      selection: this.selection,
      editing: this.editing?.id ?? null,
      style: this.style,
      canUndo: this.past.length > 0 || (this.editing !== null && !sameShapes(this.editing.base, this.shapes)),
      canRedo: this.future.length > 0,
      zoom: Math.round(this.view.zoom * 100),
      busy: this.isBusy(),
      lost: this.isLost(),
    };
  }

  private emit() {
    this.snapshot = this.createSnapshot();
    for (const listener of [...this.listeners]) listener();
  }

  // --- Reading state -------------------------------------------------------

  getShapes = () => this.shapes;
  getDisplayed = () => this.display;
  getView = () => this.view;
  getSize = () => this.size;
  getContent = () => this.content;
  getShape = (id: string) => this.index.get(id);
  getEditingShape = () => (this.editing ? (this.index.get(this.editing.id) ?? this.editing.fresh) : null);
  getNotes = () => this.notes;

  getVisibleArea(): Bounds {
    const origin = toWorld({ x: 0, y: 0 }, this.view);
    return { ...origin, width: this.size.width / this.view.zoom, height: this.size.height / this.view.zoom };
  }

  // The selection on screen, for controls placed beside it.
  getSelectionBounds(): Bounds | null {
    const bounds = unionBounds(this.selectedShapes().map((shape) => this.visualBounds(shape)));
    return bounds && screenBounds(bounds, this.view);
  }

  private isBusy() {
    const gesture = this.gesture;
    if (!gesture || gesture.kind === "pan" || gesture.kind === "pinch" || gesture.kind === "place") return false;
    return gesture.kind === "move" || gesture.kind === "connect" ? gesture.moved : true;
  }

  private isLost() {
    return this.size.width > 0 && this.content !== null && !intersects(this.content, this.getVisibleArea());
  }

  private visualBounds(shape: Shape): Bounds {
    if (shape.type !== "connector") return shapeBounds(shape);
    const from = this.index.get(shape.fromId);
    const to = this.index.get(shape.toId);
    if (!from || !to) return shapeBounds(shape);
    const { start, end } = connectorCurve(shapeBounds(from), shapeBounds(to));
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
  }

  private selectedShapes(): Shape[] {
    const result: Shape[] = [];
    for (const id of this.selection) {
      const shape = this.index.get(id);
      if (shape) result.push(shape);
    }
    return result;
  }

  // --- Changing objects ----------------------------------------------------

  private show(shapes: Shape[]) {
    this.display = shapes;
    this.reindex();
    this.sceneDirty = this.overlayDirty = true;
    this.schedule();
  }

  private reindex() {
    this.index = new Map(this.display.map((shape) => [shape.id, shape]));
    this.content = sceneBounds(this.display);
  }

  private commit(shapes: Shape[], tag = "") {
    const next = reconnect(shapes);
    if (sameShapes(next, this.shapes)) {
      if (this.display !== this.shapes) this.show(this.shapes);
      return;
    }
    const now = performance.now();
    // Holding an arrow key is one step to undo, not fifty.
    const merge = tag !== "" && tag === this.lastCommit.tag && now - this.lastCommit.at < NUDGE_WINDOW;
    this.lastCommit = { tag, at: now };
    if (!merge) this.remember(this.shapes);
    this.future = [];
    this.shapes = next;
    this.show(next);
    this.emit();
  }

  private remember(shapes: Shape[]) {
    this.past.push(shapes);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
  }

  // Finish what is under way before making another change.
  private settle() {
    this.keepGesture();
    this.finishEditing();
  }

  // Replace everything, for example with a newer saved version.
  reset(shapes: Shape[]) {
    this.cancelGesture();
    this.editing = null;
    this.past = [];
    this.future = [];
    this.lastCommit.tag = "";
    this.shapes = shapes;
    this.show(shapes);
    this.keepSelected();
    this.emit();
  }

  undo = () => {
    this.finishEditing();
    this.cancelGesture();
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.shapes);
    this.restore(previous);
  };

  redo = () => {
    this.finishEditing();
    this.cancelGesture();
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.shapes);
    this.restore(next);
  };

  private restore(shapes: Shape[]) {
    this.lastCommit.tag = "";
    this.shapes = shapes;
    this.show(shapes);
    this.keepSelected();
    this.emit();
  }

  private keepSelected() {
    this.selection = this.selection.filter((id) => this.index.has(id));
    this.hover = null;
  }

  select(ids: readonly string[]) {
    if (ids.length === this.selection.length && ids.every((id, i) => id === this.selection[i])) return;
    this.selection = [...ids];
    this.overlayDirty = true;
    this.schedule();
    this.emit();
  }

  selectAll() {
    this.settle();
    this.select(
      this.shapes.filter((shape) => shape.type !== "connector" && shape.type !== "unknown").map((shape) => shape.id),
    );
  }

  deleteSelection() {
    this.settle();
    if (!this.selection.length) return;
    const ids = new Set(this.selection);
    this.selection = [];
    this.hover = null;
    this.commit(deleteShapes(this.shapes, ids));
  }

  clear() {
    this.settle();
    this.selection = [];
    this.hover = null;
    this.commit([]);
  }

  duplicateSelection() {
    this.settle();
    this.insert(cloneShapes(this.copySelection()).map((shape) => translateShape(shape, 28, 28)));
  }

  // The selection, plus the connections inside it.
  copySelection(): Shape[] {
    const ids = new Set(this.selection);
    return this.shapes.filter(
      (shape) => ids.has(shape.id) || (shape.type === "connector" && ids.has(shape.fromId) && ids.has(shape.toId)),
    );
  }

  rememberCopy(): Shape[] {
    const shapes = this.copySelection();
    if (shapes.length) this.clipboard = shapes;
    return shapes;
  }

  paste(shapes: Shape[] = this.clipboard) {
    const copies = cloneShapes(shapes);
    const bounds = sceneBounds(copies);
    if (!bounds) return;
    this.settle();
    const at = this.dropPoint();
    const middle = center(bounds);
    this.insert(copies.map((shape) => translateShape(shape, at.x - middle.x, at.y - middle.y)));
  }

  pasteText(text: string) {
    const value = text.trim().slice(0, MAX_TEXT_LENGTH);
    if (!value) return;
    this.settle();
    const at = this.dropPoint();
    this.insert([this.createSticky(at, value)]);
  }

  private insert(shapes: Shape[]) {
    if (!shapes.length) return;
    this.selection = shapes.filter((shape) => shape.type !== "connector").map((shape) => shape.id);
    this.commit([...this.shapes, ...shapes]);
  }

  private dropPoint(): Point {
    return toWorld(this.pointerInside ? this.pointer : { x: this.size.width / 2, y: this.size.height / 2 }, this.view);
  }

  reorderSelection(to: "front" | "back") {
    this.settle();
    const ids = new Set(this.selection);
    const chosen = this.shapes.filter((shape) => ids.has(shape.id));
    const rest = this.shapes.filter((shape) => !ids.has(shape.id));
    this.commit(to === "front" ? [...rest, ...chosen] : [...chosen, ...rest]);
  }

  setStyle(patch: Partial<CanvasStyle>) {
    this.settle();
    this.style = { ...this.style, ...patch };
    const ids = new Set(this.selection);
    const next = this.shapes.map((shape): Shape => {
      if (!ids.has(shape.id) || shape.type === "unknown") return shape;
      if (shape.type === "sticky") return patch.sticky === undefined ? shape : { ...shape, colorIndex: patch.sticky };
      if (shape.type === "noteEmbed" || shape.type === "mindmapNode") return shape;
      const stroke = patch.stroke ?? shape.stroke;
      const strokeWidth = shape.type === "text" ? shape.strokeWidth : (patch.strokeWidth ?? shape.strokeWidth);
      if (shape.type === "rectangle" || shape.type === "circle") {
        const filled = patch.filled ?? (!!shape.fill && shape.fill !== "transparent");
        return { ...shape, stroke, strokeWidth, fill: filled ? tint(stroke) : "transparent" };
      }
      return { ...shape, stroke, strokeWidth };
    });
    const changed = ids.size > 0 && next.some((shape, i) => JSON.stringify(shape) !== JSON.stringify(this.shapes[i]));
    if (changed) this.commit(next);
    else this.emit();
  }

  embedNote(note: { id: string; title: string; preview: string }, at?: Point) {
    this.settle();
    const point = at ?? toWorld({ x: this.size.width / 2, y: this.size.height / 2 }, this.view);
    let x = point.x - 140;
    let y = point.y - 95;
    // Sending several notes at once fans them out.
    while (
      this.shapes.some((shape) => shape.type === "noteEmbed" && Math.abs(shape.x - x) < 8 && Math.abs(shape.y - y) < 8)
    ) {
      x += 28;
      y += 28;
    }
    this.insert([
      {
        id: generateId(),
        type: "noteEmbed",
        x,
        y,
        width: 280,
        height: 190,
        stroke: "#d5dde2",
        strokeWidth: 1,
        noteId: note.id,
        noteTitle: note.title,
        notePreview: note.preview.slice(0, 300),
      },
    ]);
    this.setTool("select");
  }

  setNotes(notes: ReadonlyMap<string, NoteSummary>) {
    this.notes = notes;
    this.invalidate();
  }

  setDark(dark: boolean) {
    if (this.dark === dark) return;
    this.dark = dark;
    this.invalidate();
  }

  setTool = (tool: Tool) => {
    this.settle();
    if (this.tool === tool) return;
    this.tool = tool;
    this.hover = null;
    if (tool !== "select") this.selection = [];
    this.overlayDirty = true;
    this.updateCursor();
    this.schedule();
    this.emit();
  };

  private createSticky(at: Point, text: string): Shape {
    return {
      id: generateId(),
      type: "sticky",
      x: at.x - 105,
      y: at.y - 95,
      width: 210,
      height: 190,
      stroke: INK,
      strokeWidth: 1,
      text,
      colorIndex: this.style.sticky,
    };
  }

  // Add an object at a point, or in the middle of the view, and start typing in it.
  place(tool: "text" | "sticky" | "mindmap", at?: Point) {
    this.settle();
    const point = at ?? toWorld({ x: this.size.width / 2, y: this.size.height / 2 }, this.view);
    const common = { id: generateId(), stroke: INK, strokeWidth: 1 };
    const shape: Shape =
      tool === "sticky"
        ? this.createSticky(point, "")
        : tool === "mindmap"
          ? {
              ...common,
              type: "mindmapNode",
              x: point.x - 95,
              y: point.y - 32,
              width: 190,
              height: 64,
              text: "",
              parentId: null,
              isRoot: true,
              collapsed: false,
            }
          : { ...common, type: "text", stroke: this.style.stroke, x: point.x, y: point.y + 8, text: "", fontSize: 24 };
    this.tool = "select";
    this.updateCursor();
    this.beginEditing(shape, true, [shape]);
  }

  // --- Typing --------------------------------------------------------------

  edit(id: string) {
    this.settle();
    const shape = this.index.get(id);
    if (!shape) return;
    if (shape.type === "noteEmbed") this.attached?.onOpenNote(shape.noteId);
    else if (holdsText(shape)) this.beginEditing(shape, false);
  }

  private beginEditing(shape: Shape, fresh: boolean, added: Shape[] = []) {
    const base = this.shapes;
    // New text appears once something has been typed, so nothing blank is ever saved.
    this.editing = { id: shape.id, base, fresh: fresh ? shape : null };
    this.selection = [shape.id];
    this.hover = null;
    if (shape.type === "text") added = added.filter((item) => item !== shape);
    if (added.length) {
      this.shapes = reconnect([...base, ...added]);
      this.show(this.shapes);
    }
    this.sceneDirty = this.overlayDirty = true;
    this.schedule();
    this.emit();
  }

  // Text is kept with every keystroke, so closing the page mid-sentence loses nothing.
  setEditingText(value: string) {
    const editing = this.editing;
    if (!editing) return;
    const current = this.index.get(editing.id) ?? editing.fresh;
    if (!current || !holdsText(current)) return;
    const text = value.slice(0, MAX_TEXT_LENGTH);
    const exists = this.index.has(editing.id);
    if (!exists && !text.trim()) return;
    const next = withText(current, text);
    this.shapes = reconnect(
      exists ? this.shapes.map((shape) => (shape.id === editing.id ? next : shape)) : [...this.shapes, next],
    );
    this.future = [];
    this.show(this.shapes);
    this.emit();
  }

  finishEditing = () => {
    const editing = this.editing;
    if (!editing) return;
    this.editing = null;
    const shape = this.index.get(editing.id);
    if (shape?.type === "text" && !shape.text.trim()) this.shapes = deleteShapes(this.shapes, new Set([editing.id]));
    if (sameShapes(this.shapes, editing.base)) this.shapes = editing.base;
    else {
      this.remember(editing.base);
      this.future = [];
    }
    this.lastCommit.tag = "";
    this.show(this.shapes);
    this.keepSelected();
    this.emit();
  };

  // --- Connections ---------------------------------------------------------

  // Add a related object beside a selected one, joined to it.
  addConnected(from: Shape, side: Side, at?: Point) {
    this.settle();
    const b = shapeBounds(from);
    const common = { id: generateId(), stroke: from.stroke, strokeWidth: from.strokeWidth };
    let shape: Shape;
    if (from.type === "mindmapNode")
      shape = {
        ...common,
        type: "mindmapNode",
        x: 0,
        y: 0,
        width: 180,
        height: 64,
        text: "",
        parentId: from.id,
        isRoot: false,
        collapsed: false,
      };
    else if (from.type === "rectangle" || from.type === "circle") shape = { ...from, id: common.id, text: undefined };
    else if (from.type === "sticky") shape = { ...from, id: common.id, text: "" };
    else shape = this.createSticky({ x: 0, y: 0 }, "");
    const own = shapeBounds(shape);
    let middle = at;
    if (!middle) {
      const gap = 80;
      const along = sidePoint(b, side, gap + (side === "e" || side === "w" ? own.width : own.height) / 2);
      middle = along;
      // Step sideways past anything already there: 1, -1, 2, -2...
      for (let i = 1; i < 24; i++) {
        const spot = {
          x: middle.x - own.width / 2,
          y: middle.y - own.height / 2,
          width: own.width,
          height: own.height,
        };
        if (
          !this.shapes.some(
            (other) => other.type !== "connector" && other.type !== "unknown" && intersects(shapeBounds(other), spot),
          )
        )
          break;
        const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
        middle =
          side === "e" || side === "w"
            ? { x: along.x, y: along.y + step * (own.height + 24) }
            : { x: along.x + step * (own.width + 24), y: along.y };
      }
    }
    shape = translateShape(shape, middle.x - own.x - own.width / 2, middle.y - own.y - own.height / 2);
    this.beginEditing(shape, true, [this.createConnector(from, shape), shape]);
    this.reveal(shapeBounds(shape));
  }

  private createConnector(from: Shape, to: Shape): Shape {
    const mindmap = from.type === "mindmapNode" && to.type === "mindmapNode";
    return {
      id: generateId(),
      type: "connector",
      x: 0,
      y: 0,
      stroke: mindmap ? "#e85b7b" : "#8a93a0",
      strokeWidth: 2,
      fromId: from.id,
      toId: to.id,
      points: [],
      ...(mindmap ? {} : { arrow: true }),
    };
  }

  private join(from: Shape, to: Shape) {
    const existing = this.shapes.find(
      (shape) => shape.type === "connector" && shape.fromId === from.id && shape.toId === to.id,
    );
    if (existing) return this.select([existing.id]);
    const connector = this.createConnector(from, to);
    this.selection = [connector.id];
    this.commit([...this.shapes, connector]);
  }

  // --- Camera --------------------------------------------------------------

  private setView(view: Viewport) {
    const before = { zoom: Math.round(this.view.zoom * 100), lost: this.snapshot.lost };
    this.view = view;
    this.sceneDirty = this.overlayDirty = true;
    this.schedule();
    if (before.zoom !== Math.round(view.zoom * 100) || before.lost !== this.isLost()) this.emit();
    if (this.viewTimer !== null) clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(this.saveView, 250);
  }

  private saveView = () => {
    if (this.viewTimer !== null) clearTimeout(this.viewTimer);
    this.viewTimer = null;
    this.attached?.onView(this.view);
  };

  private stopMotion() {
    this.flight = this.glide = this.wheelPan = this.wheelZoom = null;
  }

  flyTo(to: Viewport, duration = 340) {
    this.stopMotion();
    if (!this.size.width || prefersReducedMotion()) return this.setView(to);
    this.flight = { from: this.view, to, start: performance.now(), duration };
    this.schedule();
  }

  private fitted(bounds: Bounds | null, maxZoom: number): Viewport {
    const { width, height } = this.size;
    if (!bounds) return { x: width / 2, y: height / 2, zoom: 1 };
    const small = width < 640;
    const inset = small ? { top: 68, right: 16, bottom: 92, left: 16 } : INSET;
    const view = fitBounds(bounds, width - inset.left - inset.right, height - inset.top - inset.bottom, 0, maxZoom);
    const zoom = clampZoom(view.zoom);
    const middle = center(bounds);
    return {
      zoom,
      x: inset.left + (width - inset.left - inset.right) / 2 - middle.x * zoom,
      y: inset.top + (height - inset.top - inset.bottom) / 2 - middle.y * zoom,
    };
  }

  fitContent = () => this.flyTo(this.fitted(this.content, 1.25));

  fitSelection = () => {
    const bounds = unionBounds(this.selectedShapes().map((shape) => this.visualBounds(shape)));
    if (bounds) this.flyTo(this.fitted(bounds, 2));
  };

  focusShape(id: string) {
    const shape = this.index.get(id);
    if (!shape) return;
    this.setTool("select");
    this.select([id]);
    this.flyTo(this.fitted(this.visualBounds(shape), Math.max(1, Math.min(1.5, this.view.zoom))), 450);
  }

  centerOn(point: Point) {
    this.stopMotion();
    this.setView({
      zoom: this.view.zoom,
      x: this.size.width / 2 - point.x * this.view.zoom,
      y: this.size.height / 2 - point.y * this.view.zoom,
    });
  }

  zoomBy(factor: number) {
    const from = this.flight?.to ?? this.view;
    this.flyTo(zoomAt(from, { x: this.size.width / 2, y: this.size.height / 2 }, from.zoom * factor), 180);
  }

  zoomTo(zoom: number) {
    this.flyTo(zoomAt(this.view, { x: this.size.width / 2, y: this.size.height / 2 }, zoom), 240);
  }

  panBy(dx: number, dy: number) {
    const from = this.flight?.to ?? this.view;
    this.flyTo({ ...from, x: from.x + dx, y: from.y + dy }, 160);
  }

  // Bring an object into view without changing the zoom.
  private reveal(bounds: Bounds) {
    const b = screenBounds(bounds, this.view);
    const { width, height } = this.size;
    const dx = b.x < INSET.left ? INSET.left - b.x : Math.min(0, width - INSET.right - b.x - b.width);
    const dy = b.y < INSET.top ? INSET.top - b.y : Math.min(0, height - INSET.bottom - b.y - b.height);
    if (dx || dy) this.flyTo({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  // --- Attaching to the page -----------------------------------------------

  attach(attachment: Attachment): () => void {
    const { host, scene, overlay } = attachment;
    this.attached = attachment;
    this.sceneContext = scene.getContext("2d", { alpha: false });
    this.overlayContext = overlay.getContext("2d");
    refreshFonts();
    this.reindex();
    let placed = false;
    const measure = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      const first = !placed;
      placed = true;
      this.size = { width, height, dpr: pixelRatio() };
      if (first) this.view = attachment.view ?? this.fitted(this.content, 1);
      // Resizing clears a canvas, so repaint before the browser shows it.
      this.sceneDirty = this.overlayDirty = true;
      this.paint();
      if (first) this.emit();
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(host);
    measure();

    let active = true;
    void document.fonts?.ready.then(() => {
      if (!active) return;
      refreshFonts();
      this.reindex();
      this.invalidate();
    });

    const passive = { passive: false };
    const controller = new AbortController();
    const { signal } = controller;
    host.addEventListener("pointerdown", this.pointerDown, { signal });
    host.addEventListener("pointermove", this.pointerMove, { signal });
    host.addEventListener("pointerup", this.pointerUp, { signal });
    host.addEventListener("pointercancel", this.pointerCancel, { signal });
    host.addEventListener("lostpointercapture", this.lostCapture, { signal });
    host.addEventListener("pointerleave", this.pointerLeave, { signal });
    host.addEventListener("wheel", this.wheel, { ...passive, signal });
    host.addEventListener("gesturestart", this.trackpadPinch, { ...passive, signal });
    host.addEventListener("gesturechange", this.trackpadPinch, { ...passive, signal });
    window.addEventListener("keyup", this.keyUp, { signal });
    window.addEventListener("blur", this.releasePan, { signal });
    window.addEventListener("blur", this.losePointers, { signal });
    window.addEventListener("pagehide", this.saveView, { signal });

    return () => {
      active = false;
      controller.abort();
      observer?.disconnect();
      this.losePointers();
      this.finishEditing();
      this.releasePan();
      this.stopMotion();
      if (this.viewTimer !== null) this.saveView();
      if (this.frameId !== null) cancelAnimationFrame(this.frameId);
      this.frameId = null;
      this.attached = this.sceneContext = this.overlayContext = null;
    };
  }

  // --- Painting ------------------------------------------------------------

  private invalidate() {
    this.sceneDirty = this.overlayDirty = true;
    this.schedule();
  }

  private schedule() {
    if (this.frameId !== null || !this.attached) return;
    this.frameId = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.frameId = null;
    const elapsed = this.frameTime ? Math.min(64, now - this.frameTime) : 16;
    const moving = this.advance(now, elapsed);
    if (this.gestureDirty) this.updateGesture();
    this.paint();
    this.frameTime = moving ? now : 0;
    if (moving) this.schedule();
  };

  private paint() {
    const { width, height } = this.size;
    if (!this.attached || !width) return;
    if (this.size.dpr !== pixelRatio()) {
      this.size = { ...this.size, dpr: pixelRatio() };
      this.sceneDirty = this.overlayDirty = true;
    }
    const { dpr } = this.size;
    const changed = this.sceneDirty || this.overlayDirty;
    if (this.sceneDirty && this.sceneContext) {
      fitCanvas(this.attached.scene, width, height, dpr);
      renderScene(this.sceneContext, this.display, {
        width,
        height,
        dpr,
        view: this.view,
        dark: this.dark,
        byId: this.index,
        notes: this.notes,
        editing: this.editing?.id,
        faded: this.gesture?.kind === "erase" ? this.gesture.ids : undefined,
      });
    }
    if (this.overlayDirty && this.overlayContext) {
      fitCanvas(this.attached.overlay, width, height, dpr);
      const connect = this.gesture?.kind === "connect" ? this.gesture : null;
      const selected = this.selectedShapes();
      const ghost = this.gesture?.kind === "move" && this.gesture.moved;
      renderOverlay(this.overlayContext, {
        width,
        height,
        dpr,
        view: this.view,
        dark: this.dark,
        byId: this.index,
        selected: ghost ? [] : selected,
        frame: ghost || this.gesture?.kind === "marquee" ? null : this.handleFrame(),
        endpoints: this.lineEndpoints(),
        connect: this.gesture ? null : this.connectFrame(),
        hover:
          this.hover && !this.gesture && !this.selection.includes(this.hover)
            ? (this.index.get(this.hover) ?? null)
            : null,
        target: this.target,
        marquee: this.marquee,
        guides: this.guides,
        draft: this.draft,
        connection: connect?.moved ? this.connectionPreview(connect.from) : null,
        arrow: connect ? connect.from.type !== "mindmapNode" : false,
      });
    }
    this.sceneDirty = this.overlayDirty = false;
    if (changed) for (const listener of this.frameListeners) listener();
  }

  private connectionPreview(from: Shape) {
    const point = toWorld(this.pointer, this.view);
    return connectorCurve(
      shapeBounds(from),
      this.target ? shapeBounds(this.target) : { ...point, width: 0, height: 0 },
    );
  }

  // Advance camera movement. Returns whether more frames are needed.
  private advance(now: number, elapsed: number): boolean {
    if (this.flight) {
      const { from, to, start, duration } = this.flight;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      if (t >= 1) this.flight = null;
      this.setView(t >= 1 ? to : mixViews(from, to, eased, this.size.width, this.size.height));
    }
    if (this.glide) {
      const { x, y } = this.glide;
      this.setView({ ...this.view, x: this.view.x + x * elapsed, y: this.view.y + y * elapsed });
      const friction = Math.exp(-elapsed / 260);
      this.glide = Math.hypot(x, y) * friction < 0.02 ? null : { x: x * friction, y: y * friction };
    }
    const ease = 1 - Math.exp(-elapsed / 55);
    if (this.wheelPan) {
      const { x, y } = this.wheelPan;
      const done = Math.hypot(x, y) < 0.5;
      const step = done ? 1 : ease;
      this.setView({ ...this.view, x: this.view.x + x * step, y: this.view.y + y * step });
      this.wheelPan = done ? null : { x: x * (1 - step), y: y * (1 - step) };
    }
    if (this.wheelZoom) {
      const { point, zoom } = this.wheelZoom;
      const remaining = Math.log(zoom / this.view.zoom);
      const done = Math.abs(remaining) < 0.002;
      this.setView(zoomAt(this.view, point, done ? zoom : this.view.zoom * Math.exp(remaining * ease)));
      if (done) this.wheelZoom = null;
    }
    const edge = this.panAtEdge(elapsed);
    return edge || !!(this.flight || this.glide || this.wheelPan || this.wheelZoom);
  }

  // Keep scrolling while something is dragged against the edge of the view.
  private panAtEdge(elapsed: number): boolean {
    const gesture = this.gesture;
    if (!gesture) return false;
    const drags =
      ((gesture.kind === "move" || gesture.kind === "connect") && gesture.moved) ||
      gesture.kind === "marquee" ||
      gesture.kind === "resize" ||
      gesture.kind === "endpoint" ||
      (gesture.kind === "draw" && this.draft !== null && this.draft.type !== "freehand");
    if (!drags) return false;
    const push = (at: number, size: number) =>
      at < 24 ? Math.min(1, (24 - at) / 24) : at > size - 24 ? -Math.min(1, (at - size + 24) / 24) : 0;
    const dx = push(this.pointer.x, this.size.width) * elapsed * 0.8;
    const dy = push(this.pointer.y, this.size.height) * elapsed * 0.8;
    if (!dx && !dy) return false;
    this.setView({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
    this.gestureDirty = true;
    return true;
  }

  // --- Selection handles ---------------------------------------------------

  private handleFrame(): Bounds | null {
    if (this.tool !== "select" || this.editing) return null;
    const shapes = this.selectedShapes().filter((shape) => shape.type !== "connector");
    if (!shapes.length || (shapes.length === 1 && shapes[0].type === "line")) return null;
    return unionBounds(shapes.map(shapeBounds));
  }

  private lineEndpoints(): Point[] | null {
    if (this.tool !== "select" || this.selection.length !== 1) return null;
    const shape = this.index.get(this.selection[0]);
    if (shape?.type !== "line" || shape.points.length < 4) return null;
    const p = shape.points;
    return [
      { x: p[0], y: p[1] },
      { x: p[p.length - 2], y: p[p.length - 1] },
    ];
  }

  private connectFrame(): Bounds | null {
    if (this.tool !== "select" || this.editing || this.selection.length !== 1) return null;
    const shape = this.index.get(this.selection[0]);
    if (!shape || !isConnectable(shape)) return null;
    const bounds = shapeBounds(shape);
    // Leave room to grab small objects themselves.
    return Math.min(bounds.width, bounds.height) * this.view.zoom < 28 ? null : bounds;
  }

  private handleAt(point: Point, touch: boolean): Handle | null {
    const frame = this.handleFrame();
    if (!frame) return null;
    const b = screenBounds(frame, this.view);
    const reach = touch ? 16 : 8;
    const right = b.x + b.width;
    const bottom = b.y + b.height;
    if (point.x < b.x - reach || point.x > right + reach || point.y < b.y - reach || point.y > bottom + reach)
      return null;
    const corner = Math.min(reach + 2, Math.max(6, Math.min(b.width, b.height) / 3));
    const west = Math.abs(point.x - b.x) <= corner;
    const east = Math.abs(point.x - right) <= corner;
    const north = Math.abs(point.y - b.y) <= corner;
    const south = Math.abs(point.y - bottom) <= corner;
    if (south && east) return "se";
    if (north && west) return "nw";
    if (north && east) return "ne";
    if (south && west) return "sw";
    if (touch) return null;
    const edge = 5;
    if (Math.abs(point.x - right) <= edge) return "e";
    if (Math.abs(point.x - b.x) <= edge) return "w";
    if (Math.abs(point.y - b.y) <= edge) return "n";
    if (Math.abs(point.y - bottom) <= edge) return "s";
    return null;
  }

  private connectSideAt(point: Point, touch: boolean): Side | null {
    const frame = this.connectFrame();
    if (!frame) return null;
    const b = screenBounds(frame, this.view);
    for (const side of ["n", "e", "s", "w"] satisfies Side[]) {
      const dot = sidePoint(b, side, CONNECT_DISTANCE);
      if (Math.hypot(point.x - dot.x, point.y - dot.y) <= (touch ? 18 : 11)) return side;
    }
    return null;
  }

  private endpointAt(point: Point, touch: boolean): 0 | 1 | null {
    const ends = this.lineEndpoints();
    if (!ends) return null;
    for (const end of [1, 0] as const) {
      const at = toScreen(ends[end], this.view);
      if (Math.hypot(point.x - at.x, point.y - at.y) <= (touch ? 18 : 10)) return end;
    }
    return null;
  }

  // --- Pointer -------------------------------------------------------------

  private locate(event: { clientX: number; clientY: number }): Point {
    const rect = this.attached?.host.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }

  worldAt(event: { clientX: number; clientY: number }): Point {
    return toWorld(this.locate(event), this.view);
  }

  private track(event: PointerEvent): Point {
    const point = this.locate(event);
    this.pointer = { ...point, shift: event.shiftKey, alt: event.altKey, mod: event.metaKey || event.ctrlKey };
    this.pointerInside = true;
    return point;
  }

  private pointerDown = (event: PointerEvent) => {
    const attached = this.attached;
    if (!attached || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    const touch = event.pointerType === "touch";
    if (this.pointers.size && !(touch && this.touching)) {
      // A palm resting on the screen never interrupts a pen, and a pen always takes over from a palm.
      if (touch) return;
      this.pointers.clear();
      this.cancelGesture();
    }
    this.touching = touch;
    this.finishEditing();
    attached.scene.focus({ preventScroll: true });
    attached.host.setPointerCapture(event.pointerId);
    const point = this.track(event);
    this.pointers.set(event.pointerId, point);
    this.stopMotion();
    if (this.pointers.size > 1) {
      if (this.pointers.size === 2) this.startPinch();
      return;
    }
    const world = toWorld(point, this.view);
    this.gesture = this.beginGesture(event, point, world, touch);
    this.hover = null;
    this.overlayDirty = true;
    this.updateCursor();
    this.schedule();
    this.emit();
  };

  private startPinch() {
    this.cancelGesture();
    const [a, b] = [...this.pointers.values()];
    this.gesture = {
      kind: "pinch",
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view: this.view,
    };
    this.emit();
  }

  private beginGesture(event: PointerEvent, point: Point, world: Point, touch: boolean): Gesture | null {
    const pan = (): Gesture => ({
      kind: "pan",
      start: point,
      view: this.view,
      samples: [{ at: event.timeStamp, point }],
    });
    if (this.tool === "pan" || this.panHeld || event.button === 1) return pan();
    switch (this.tool) {
      case "select":
        return this.beginSelect(event, point, world, touch, pan);
      case "eraser": {
        const gesture: Gesture = { kind: "erase", ids: new Set(), last: world };
        this.eraseAlong(gesture, world);
        return gesture;
      }
      case "text":
      case "sticky":
      case "mindmap":
        return { kind: "place", tool: this.tool, origin: point };
      case "arrow": {
        const from = connectableAt(this.shapes, world, this.view.zoom);
        if (from) return { kind: "connect", from, side: null, start: world, origin: point, moved: false };
        break;
      }
    }
    if (this.tool === "pen") this.draft = this.createDraft([world.x, world.y]);
    return { kind: "draw", start: world, origin: point, moved: false };
  }

  private beginSelect(event: PointerEvent, point: Point, world: Point, touch: boolean, pan: () => Gesture): Gesture {
    const side = this.connectSideAt(point, touch);
    const only = this.selection.length === 1 ? this.index.get(this.selection[0]) : undefined;
    if (side && only) return { kind: "connect", from: only, side, start: world, origin: point, moved: false };
    const end = this.endpointAt(point, touch);
    if (end !== null && only) return { kind: "endpoint", id: only.id, end, base: this.shapes };
    const handle = this.handleAt(point, touch);
    const frame = this.handleFrame();
    if (handle && frame)
      return { kind: "resize", handle, start: world, base: this.shapes, ids: new Set(this.selection), from: frame };

    const hit = hitTest(this.shapes, world, this.view.zoom, this.index);
    if (!hit) {
      if (!event.shiftKey) this.selection = [];
      // A finger on empty space scrolls. A mouse sweeps out a selection.
      return touch ? pan() : { kind: "marquee", start: world, keep: event.shiftKey ? this.selection : [] };
    }
    const wasSelected = this.selection.includes(hit.id);
    const toggled = event.shiftKey && wasSelected;
    if (!wasSelected) this.selection = event.shiftKey ? [...this.selection, hit.id] : [hit.id];
    const moving = this.selectedShapes().filter((shape) => shape.type !== "connector");
    const ids = new Set(moving.map((shape) => shape.id));
    const visible = this.getVisibleArea();
    const targets: Bounds[] = [];
    for (const shape of this.shapes) {
      if (ids.has(shape.id) || "points" in shape || shape.type === "unknown") continue;
      const b = shapeBounds(shape);
      if (intersects(b, visible)) targets.push(b);
      if (targets.length === 200) break;
    }
    return {
      kind: "move",
      start: world,
      origin: point,
      base: this.shapes,
      ids,
      targets,
      moved: false,
      clicked: hit.id,
      bounds: unionBounds(moving.map(shapeBounds)) ?? { ...world, width: 0, height: 0 },
      copy: event.altKey,
      toggled,
    };
  }

  private createDraft(points: number[]): Shape {
    return {
      id: generateId(),
      type: "freehand",
      x: 0,
      y: 0,
      points,
      stroke: this.style.stroke,
      strokeWidth: this.style.strokeWidth,
    };
  }

  private pointerMove = (event: PointerEvent) => {
    // A mouse button was let go of where it could not be noticed.
    if (event.pointerType === "mouse" && event.buttons === 0 && this.pointers.has(event.pointerId)) this.losePointers();
    if (!this.gesture && event.pointerType !== "touch") {
      this.track(event);
      this.updateHover();
      return;
    }
    if (!this.pointers.has(event.pointerId)) return;
    const point = this.track(event);
    this.pointers.set(event.pointerId, point);
    const gesture = this.gesture;
    if (!gesture) return;
    if (gesture.kind === "draw" && this.draft?.type === "freehand") {
      // Browsers batch pointer input. Use every point for a smooth stroke.
      const events = event.getCoalescedEvents?.() ?? [];
      const points = [...this.draft.points];
      for (const item of events.length ? events : [event]) {
        const world = this.worldAt(item);
        const n = points.length;
        if (Math.hypot(world.x - points[n - 2], world.y - points[n - 1]) * this.view.zoom >= 0.75)
          points.push(world.x, world.y);
      }
      this.draft = { ...this.draft, points };
      this.overlayDirty = true;
    } else if (gesture.kind === "pan") {
      gesture.samples.push({ at: event.timeStamp, point });
      if (gesture.samples.length > 12) gesture.samples.shift();
      this.gestureDirty = true;
    } else this.gestureDirty = true;
    this.schedule();
  };

  // Apply the newest pointer position, at most once per frame.
  private updateGesture() {
    this.gestureDirty = false;
    const gesture = this.gesture;
    if (!gesture) return;
    const { pointer } = this;
    const world = toWorld(pointer, this.view);
    switch (gesture.kind) {
      case "pan":
        this.setView({
          ...gesture.view,
          x: gesture.view.x + pointer.x - gesture.start.x,
          y: gesture.view.y + pointer.y - gesture.start.y,
        });
        break;
      case "pinch": {
        if (this.pointers.size < 2) break;
        const [a, b] = [...this.pointers.values()];
        const zoom = clampZoom((gesture.view.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / gesture.distance);
        const anchor = toWorld(gesture.center, gesture.view);
        this.setView({ zoom, x: (a.x + b.x) / 2 - anchor.x * zoom, y: (a.y + b.y) / 2 - anchor.y * zoom });
        break;
      }
      case "marquee": {
        this.marquee = rectangle(gesture.start, world);
        const found = shapesInside(this.shapes, this.marquee);
        this.overlayDirty = true;
        this.select([...gesture.keep, ...found.filter((id) => !gesture.keep.includes(id))]);
        break;
      }
      case "move":
        this.updateMove(gesture, world);
        break;
      case "resize": {
        const chosen = gesture.base.filter((shape) => gesture.ids.has(shape.id) && shape.type !== "connector");
        const keepAspect = pointer.shift || chosen.some((shape) => shape.type === "text");
        const roomy = chosen.length === 1 && isBox(chosen[0]) && chosen[0].type !== "rectangle";
        const to = resizeBounds(gesture.from, gesture.handle, world.x - gesture.start.x, world.y - gesture.start.y, {
          keepAspect,
          min: roomy ? 48 : 8,
        });
        this.show(
          gesture.base.map((shape) => (gesture.ids.has(shape.id) ? scaleShape(shape, gesture.from, to) : shape)),
        );
        break;
      }
      case "endpoint":
        this.show(
          gesture.base.map((shape) => {
            if (shape.id !== gesture.id || shape.type !== "line") return shape;
            const n = shape.points.length;
            const fixed =
              gesture.end === 0
                ? { x: shape.points[n - 2], y: shape.points[n - 1] }
                : { x: shape.points[0], y: shape.points[1] };
            const at = pointer.shift ? straighten(fixed, world) : world;
            const points = [...shape.points];
            points[gesture.end === 0 ? 0 : n - 2] = at.x;
            points[gesture.end === 0 ? 1 : n - 1] = at.y;
            return { ...shape, points };
          }),
        );
        break;
      case "draw":
        this.updateDraw(gesture, world);
        break;
      case "erase":
        this.eraseAlong(gesture, world);
        break;
      case "connect":
        if (!gesture.moved) {
          if (distance(gesture.origin, pointer) < DRAG_THRESHOLD) break;
          gesture.moved = true;
          this.emit();
        }
        this.target = connectableAt(this.shapes, world, this.view.zoom, gesture.from.id);
        this.overlayDirty = true;
        break;
    }
  }

  private updateMove(gesture: Extract<Gesture, { kind: "move" }>, world: Point) {
    if (!gesture.moved) {
      if (distance(gesture.origin, this.pointer) < DRAG_THRESHOLD || !gesture.ids.size) return;
      gesture.moved = true;
      if (gesture.copy) {
        const copies = cloneShapes(this.copySelection());
        gesture.base = [...this.shapes, ...copies];
        this.selection = copies.filter((shape) => shape.type !== "connector").map((shape) => shape.id);
        gesture.ids = new Set(this.selection);
      }
      this.emit();
    }
    let dx = world.x - gesture.start.x;
    let dy = world.y - gesture.start.y;
    if (this.pointer.shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    this.guides = [];
    if (!this.pointer.mod) {
      const b = gesture.bounds;
      const snap = snapBounds({ ...b, x: b.x + dx, y: b.y + dy }, gesture.targets, 6 / this.view.zoom);
      if (!this.pointer.shift || dx !== 0) dx += snap.dx;
      if (!this.pointer.shift || dy !== 0) dy += snap.dy;
      this.guides = this.pointer.shift ? [] : snap.guides;
    }
    this.show(gesture.base.map((shape) => (gesture.ids.has(shape.id) ? translateShape(shape, dx, dy) : shape)));
  }

  private updateDraw(gesture: Extract<Gesture, { kind: "draw" }>, world: Point) {
    if (this.draft?.type === "freehand") return;
    if (!gesture.moved && distance(gesture.origin, this.pointer) < DRAG_THRESHOLD) return;
    gesture.moved = true;
    const { start } = gesture;
    const { stroke, strokeWidth, filled } = this.style;
    const common = { id: this.draft?.id ?? generateId(), stroke, strokeWidth };
    const fill = filled ? tint(stroke) : "transparent";
    this.overlayDirty = true;
    if (this.tool === "line" || this.tool === "arrow") {
      const end = this.pointer.shift ? straighten(start, world) : world;
      this.draft = {
        ...common,
        type: "line",
        x: 0,
        y: 0,
        points: [start.x, start.y, end.x, end.y],
        ...(this.tool === "arrow" ? { arrow: true } : {}),
      };
      return;
    }
    let dx = world.x - start.x;
    let dy = world.y - start.y;
    if (this.pointer.shift) {
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * size;
      dy = Math.sign(dy || 1) * size;
    }
    const b = rectangle(start, { x: start.x + dx, y: start.y + dy });
    this.draft =
      this.tool === "circle"
        ? {
            ...common,
            type: "circle",
            x: b.x + b.width / 2,
            y: b.y + b.height / 2,
            radius: b.width / 2,
            ...(b.width === b.height ? {} : { radiusY: b.height / 2 }),
            fill,
          }
        : { ...common, type: "rectangle", ...b, fill };
  }

  private eraseAlong(gesture: Extract<Gesture, { kind: "erase" }>, world: Point) {
    const steps = Math.max(1, Math.ceil((distance(gesture.last, world) * this.view.zoom) / 6));
    const remaining = this.shapes.filter((shape) => !gesture.ids.has(shape.id));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const point = {
        x: gesture.last.x + (world.x - gesture.last.x) * t,
        y: gesture.last.y + (world.y - gesture.last.y) * t,
      };
      const hit = hitTest(remaining, point, this.view.zoom, this.index);
      if (!hit) continue;
      gesture.ids.add(hit.id);
      remaining.splice(remaining.indexOf(hit), 1);
      this.sceneDirty = true;
    }
    gesture.last = world;
  }

  private pointerUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    const point = this.track(event);
    this.pointers.delete(event.pointerId);
    const gesture = this.gesture;
    if (!gesture) return;
    if (gesture.kind !== "pinch") this.updateGesture();
    this.gesture = null;
    this.gestureDirty = false;
    const draft = this.draft;
    this.draft = this.marquee = this.target = null;
    this.guides = [];
    this.sceneDirty = this.overlayDirty = true;
    this.finishGesture(gesture, draft, event, point);
    if (event.pointerType === "touch") this.pointerInside = false;
    this.updateCursor();
    this.schedule();
    this.emit();
  };

  private finishGesture(gesture: Gesture, draft: Shape | null, event: PointerEvent, point: Point) {
    const world = toWorld(point, this.view);
    switch (gesture.kind) {
      case "pan":
        this.release(gesture, event.timeStamp);
        if (event.pointerType === "touch" && distance(gesture.start, point) < DRAG_THRESHOLD)
          this.tap(event, point, world, null);
        break;
      case "marquee":
        if (distance(toScreen(gesture.start, this.view), point) < DRAG_THRESHOLD) this.tap(event, point, world, null);
        break;
      case "move":
        if (gesture.moved) this.commit(this.display);
        else {
          if (gesture.toggled) this.selection = this.selection.filter((id) => id !== gesture.clicked);
          else if (!event.shiftKey) this.selection = [gesture.clicked];
          this.tap(event, point, world, gesture.clicked);
        }
        break;
      case "resize":
      case "endpoint":
        this.commit(this.display);
        break;
      case "draw":
        this.finishDraw(gesture, draft);
        break;
      case "erase":
        if (gesture.ids.size) this.commit(deleteShapes(this.shapes, gesture.ids));
        break;
      case "connect":
        this.finishConnect(gesture, world);
        break;
      case "place":
        this.place(gesture.tool, toWorld(gesture.origin, this.view));
        break;
    }
  }

  // Let go of the canvas mid-swipe and it keeps moving.
  private release(gesture: Extract<Gesture, { kind: "pan" }>, now: number) {
    const recent = gesture.samples.filter((sample) => now - sample.at < 90);
    if (recent.length < 2 || prefersReducedMotion()) return;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const time = Math.max(8, last.at - first.at);
    const velocity = { x: (last.point.x - first.point.x) / time, y: (last.point.y - first.point.y) / time };
    const speed = Math.hypot(velocity.x, velocity.y);
    if (speed < 0.15) return;
    const limit = Math.min(1, 4 / speed);
    this.glide = { x: velocity.x * limit, y: velocity.y * limit };
  }

  private finishDraw(gesture: Extract<Gesture, { kind: "draw" }>, draft: Shape | null) {
    if (draft?.type === "freehand") {
      const points =
        draft.points.length < 4
          ? [...draft.points, draft.points[0] + 0.1, draft.points[1]]
          : simplifyPoints(draft.points, 0.35 / this.view.zoom);
      this.commit([...this.shapes, { ...draft, points: roundPoints(points) }]);
      return;
    }
    let shape = draft;
    if (!shape && (this.tool === "rectangle" || this.tool === "circle")) {
      // A click without a drag adds one at a comfortable size.
      const { stroke, strokeWidth, filled } = this.style;
      const common = { id: generateId(), stroke, strokeWidth, fill: filled ? tint(stroke) : "transparent" };
      shape =
        this.tool === "circle"
          ? { ...common, type: "circle", ...gesture.start, radius: 70 }
          : { ...common, type: "rectangle", x: gesture.start.x - 90, y: gesture.start.y - 60, width: 180, height: 120 };
    }
    if (!shape) return;
    this.selection = [shape.id];
    this.tool = "select";
    this.commit([...this.shapes, shape]);
  }

  private finishConnect(gesture: Extract<Gesture, { kind: "connect" }>, world: Point) {
    const from = this.index.get(gesture.from.id);
    if (!from) return;
    if (gesture.side && !gesture.moved) return this.addConnected(from, gesture.side);
    if (!gesture.moved) return;
    const to = connectableAt(this.shapes, world, this.view.zoom, from.id);
    if (!gesture.side) this.tool = "select";
    if (to) return this.join(from, to);
    if (gesture.side) {
      // Dropped back where it started: nothing was meant.
      if (connectableAt([from], world, this.view.zoom)) return;
      return this.addConnected(from, gesture.side, world);
    }
    const arrow: Shape = {
      id: generateId(),
      type: "line",
      x: 0,
      y: 0,
      points: [gesture.start.x, gesture.start.y, world.x, world.y],
      stroke: this.style.stroke,
      strokeWidth: this.style.strokeWidth,
      arrow: true,
    };
    this.selection = [arrow.id];
    this.commit([...this.shapes, arrow]);
  }

  // Notice double clicks here, because they work the same for touch.
  private tap(event: PointerEvent, point: Point, world: Point, id: string | null) {
    const previous = this.lastTap;
    this.lastTap = { at: event.timeStamp, ...point };
    if (event.timeStamp - previous.at > 380 || distance(previous, point) > 12 || this.tool !== "select") return;
    this.lastTap = { at: 0, x: 0, y: 0 };
    if (id) this.edit(id);
    else this.place("text", world);
  }

  private pointerCancel = (event: PointerEvent) => {
    if (this.pointers.delete(event.pointerId)) this.cancelGesture();
  };

  private pointerLeave = () => {
    if (this.gesture) return;
    this.pointerInside = false;
    if (!this.hover) return;
    this.hover = null;
    this.overlayDirty = true;
    this.schedule();
  };

  cancelGesture() {
    if (!this.gesture) return;
    if (this.gesture.kind === "move" && this.gesture.copy && this.gesture.moved) this.selection = [];
    this.gesture = this.draft = this.marquee = this.target = null;
    this.gestureDirty = false;
    this.guides = [];
    this.show(this.shapes);
    this.updateCursor();
    this.emit();
  }

  // End a gesture that was interrupted, keeping what it did so far.
  private keepGesture() {
    if (this.gestureDirty) this.updateGesture();
    const { gesture, draft, display } = this;
    if (!gesture) return;
    this.cancelGesture();
    if (gesture.kind === "resize" || gesture.kind === "endpoint" || (gesture.kind === "move" && gesture.moved))
      this.commit(display);
    else if (gesture.kind === "draw" && draft?.type === "freehand") this.finishDraw(gesture, draft);
  }

  // The pointer went away without being lifted here, for example into another window.
  private losePointers = () => {
    this.pointers.clear();
    this.keepGesture();
  };

  private lostCapture = (event: PointerEvent) => {
    if (event.target === this.attached?.host && this.pointers.has(event.pointerId)) this.losePointers();
  };

  private updateHover() {
    let hover: string | null = null;
    if (this.tool === "select" && !this.editing && !this.panHeld) {
      const overControl =
        this.connectSideAt(this.pointer, false) !== null ||
        this.endpointAt(this.pointer, false) !== null ||
        this.handleAt(this.pointer, false) !== null;
      if (!overControl)
        hover = hitTest(this.display, toWorld(this.pointer, this.view), this.view.zoom, this.index)?.id ?? null;
    }
    if (hover !== this.hover) {
      this.hover = hover;
      this.overlayDirty = true;
      this.schedule();
    }
    this.updateCursor();
  }

  private updateCursor() {
    const host = this.attached?.host;
    if (!host) return;
    const gesture = this.gesture;
    let cursor = "crosshair";
    if (gesture?.kind === "pan" || gesture?.kind === "pinch") cursor = "grabbing";
    else if (this.tool === "pan" || this.panHeld) cursor = "grab";
    else if (gesture?.kind === "resize") cursor = CURSORS[gesture.handle];
    else if (this.tool === "text") cursor = "text";
    else if (this.tool === "select" && gesture?.kind !== "marquee" && gesture?.kind !== "connect") {
      const handle = gesture ? null : this.handleAt(this.pointer, false);
      if (!gesture && this.connectSideAt(this.pointer, false)) cursor = "pointer";
      else if (!gesture && this.endpointAt(this.pointer, false) !== null) cursor = "crosshair";
      else if (handle) cursor = CURSORS[handle];
      else cursor = this.hover || gesture?.kind === "move" ? "move" : "default";
    }
    if (host.style.cursor !== cursor) host.style.cursor = cursor;
  }

  // --- Wheel and trackpad --------------------------------------------------

  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (this.gesture?.kind === "pinch") return;
    const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? this.size.height : 1;
    let dx = event.deltaX * unit;
    let dy = event.deltaY * unit;
    this.flight = this.glide = null;
    // Mouse wheels jump in large steps. Ease those, and follow trackpads exactly.
    const notched = (Math.abs(dy) >= 60 || event.deltaMode !== 0) && dx === 0 && !prefersReducedMotion();
    if (event.ctrlKey || event.metaKey) {
      this.wheelPan = null;
      const point = this.locate(event);
      const change = Math.exp(notched ? -Math.sign(dy) * 0.22 : -dy * 0.009);
      if (notched) {
        this.wheelZoom = { point, zoom: clampZoom((this.wheelZoom?.zoom ?? this.view.zoom) * change) };
        this.schedule();
      } else {
        this.wheelZoom = null;
        this.setView(zoomAt(this.view, point, this.view.zoom * change));
      }
    } else {
      this.wheelZoom = null;
      if (event.shiftKey && dx === 0) [dx, dy] = [dy, 0];
      if (notched) {
        this.wheelPan = { x: (this.wheelPan?.x ?? 0) - dx, y: (this.wheelPan?.y ?? 0) - dy };
        this.schedule();
      } else {
        this.wheelPan = null;
        this.setView({ ...this.view, x: this.view.x - dx, y: this.view.y - dy });
      }
    }
    if (this.gesture) this.gestureDirty = true;
  };

  // Safari reports trackpad pinches as its own gesture events.
  private pinchBase: { zoom: number } | null = null;
  private trackpadPinch = (event: Event) => {
    event.preventDefault();
    if (this.pointers.size) return;
    const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
    if (event.type === "gesturestart") {
      this.stopMotion();
      this.pinchBase = { zoom: this.view.zoom };
    } else if (this.pinchBase)
      this.setView(zoomAt(this.view, this.locate({ clientX, clientY }), this.pinchBase.zoom * scale));
  };

  // --- Keyboard ------------------------------------------------------------
  // Which keys run which command lives in the app's hotkey catalog (lib/hotkeys/canvas.ts).

  // Hold a key to pan with any tool, until that same key is let go.
  holdToPan(code: string) {
    if (this.panKey === code) return;
    this.panKey = code;
    this.updateCursor();
  }

  private keyUp = (event: KeyboardEvent) => {
    if (event.code === this.panKey) this.releasePan();
  };

  private releasePan = () => {
    if (this.panKey === null) return;
    this.panKey = null;
    this.updateCursor();
  };

  private get panHeld() {
    return this.panKey !== null;
  }

  // Run a keyboard command. Returns whether it did something. While something is being
  // dragged or drawn, keys can't change it halfway: Escape cancels it and the rest do nothing.
  runCommand(command: CanvasCommand): boolean {
    if (this.gesture) {
      if (command !== "cancel") return false;
      this.cancelGesture();
      return true;
    }
    if (typeof command === "object") {
      if ("tool" in command) this.setTool(command.tool);
      else this.nudge(command.nudge, command.far ?? false);
      return true;
    }
    switch (command) {
      case "cancel":
        // Step back one thing at a time.
        if (this.tool !== "select") this.setTool("select");
        else if (this.selection.length) this.select([]);
        else return false;
        return true;
      case "delete":
        if (!this.selection.length) return false;
        this.deleteSelection();
        return true;
      case "edit":
        if (this.selection.length !== 1) return false;
        this.edit(this.selection[0]);
        return true;
      case "addConnected": {
        const shape = this.selection.length === 1 ? this.index.get(this.selection[0]) : undefined;
        if (shape?.type !== "mindmapNode") return false;
        this.addConnected(shape, "e");
        return true;
      }
      case "undo":
        this.undo();
        return true;
      case "redo":
        this.redo();
        return true;
      case "selectAll":
        this.selectAll();
        return true;
      case "duplicate":
        this.duplicateSelection();
        return true;
      case "zoomIn":
        this.zoomBy(1.25);
        return true;
      case "zoomOut":
        this.zoomBy(0.8);
        return true;
      case "zoomReset":
        this.zoomTo(1);
        return true;
      case "fitAll":
        this.fitContent();
        return true;
      case "fitSelection":
        this.fitSelection();
        return true;
      case "bringToFront":
        this.reorderSelection("front");
        return true;
      case "sendToBack":
        this.reorderSelection("back");
        return true;
    }
  }

  // Whether Tab would add a connected idea, so Tab can move focus otherwise.
  canAddConnected() {
    const shape = this.selection.length === 1 ? this.index.get(this.selection[0]) : undefined;
    return !this.gesture && shape?.type === "mindmapNode";
  }

  // Arrows move the selection, or the view when nothing is selected.
  private nudge(direction: NudgeDirection, far: boolean) {
    const x = direction === "left" ? -1 : direction === "right" ? 1 : 0;
    const y = direction === "up" ? -1 : direction === "down" ? 1 : 0;
    if (!this.selection.length) return this.panBy(-x * (far ? 240 : 80), -y * (far ? 240 : 80));
    const step = far ? 10 : 1;
    const ids = new Set(this.selection);
    this.commit(
      this.shapes.map((shape) =>
        ids.has(shape.id) && shape.type !== "connector" && shape.type !== "unknown"
          ? translateShape(shape, x * step, y * step)
          : shape,
      ),
      `nudge:${this.selection.join()}`,
    );
  }
}

function sameShapes(a: Shape[], b: Shape[]): boolean {
  return (
    a === b ||
    (a.length === b.length && a.every((shape, i) => shape === b[i] || JSON.stringify(shape) === JSON.stringify(b[i])))
  );
}

function withText(shape: Shape, text: string): Shape {
  if (shape.type === "rectangle" || shape.type === "circle") return { ...shape, text: text || undefined };
  if (shape.type === "sticky" || shape.type === "text" || shape.type === "mindmapNode") return { ...shape, text };
  return shape;
}

// A soft fill in the outline's own color.
function tint(stroke: string): string {
  return /^#[0-9a-f]{6}$/i.test(stroke) ? `${stroke}1f` : "transparent";
}

function rectangle(a: Point, b: Point): Bounds {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Lock a line to the nearest 45 degrees.
function straighten(from: Point, to: Point): Point {
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * (Math.PI / 4);
  const length = distance(from, to);
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
}

function pixelRatio(): number {
  return Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
}
