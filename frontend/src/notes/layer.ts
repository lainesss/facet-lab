/** Draw shapes over the chart and edit their comments. */
import { escapeHtml } from "../ui/html";
import { toStamp } from "./model";
import type { NotePoint, Shape, ShapeKind } from "./model";
import type { AxisSide } from "../types";

type Pixel = [x: number, y: number];

export interface PlotArea {
  panel: string;
  axis: AxisSide;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the layer needs from the chart under it. */
export interface Surface {
  areas(): PlotArea[];
  toPixel(area: PlotArea, point: [number, number]): Pixel | null;
  toData(area: PlotArea, pixel: Pixel): [number, number] | null;
}

/** Shorter drags are clicks. */
const MIN_DRAG = 6;
/** A freehand line keeps one point per this many pixels. */
const FREE_STEP = 4;

export class NotesLayer {
  private readonly svg: SVGSVGElement;
  private readonly editor: HTMLDivElement;
  private readonly field = document.createElement("textarea");
  private shapes: Shape[] = [];
  private zoned = false;
  private tool: ShapeKind | null = null;
  private drawing: { area: PlotArea; pointer: number; path: Pixel[] } | null =
    null;
  private selected: string | null = null;
  private markup = "";

  constructor(
    private readonly element: HTMLElement,
    private readonly surface: Surface,
    private readonly changed: (shapes: Shape[]) => void,
  ) {
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.classList.add("notes-layer");
    this.editor = document.createElement("div");
    this.editor.className = "note-editor";
    this.editor.hidden = true;
    this.editor.innerHTML = `
      <div class="note-actions">
        <button class="kit-button kit-button--danger-quiet kit-button--small" type="button" data-note="delete">Delete</button>
        <button class="kit-button kit-button--primary kit-button--small" type="button" data-note="done">Done</button>
      </div>`;
    this.field.className = "text-input";
    this.field.rows = 3;
    this.field.maxLength = 2000;
    this.field.placeholder = "Comment";
    this.field.setAttribute("aria-label", "Comment");
    this.editor.prepend(this.field);
    element.append(this.svg, this.editor);
    element.addEventListener("pointerdown", this.start);
    element.addEventListener("pointermove", this.move);
    element.addEventListener("pointerup", this.finish);
    element.addEventListener("pointercancel", this.cancel);
    // A press on a shape opens it: the chart must not start a zoom or a drawing,
    // which would take the pointer and swallow the click.
    for (const type of ["pointerdown", "dblclick"])
      this.svg.addEventListener(type, (event) => {
        event.stopPropagation();
      });
    this.svg.addEventListener("click", (event) => {
      const target = (event.target as Element).closest("[data-shape]");
      if (target) this.open(target.getAttribute("data-shape") ?? "");
    });
    // The editor sits inside the chart, which must not pan or zoom under it.
    for (const type of ["pointerdown", "mousedown", "wheel", "dblclick"])
      this.editor.addEventListener(type, (event) => {
        event.stopPropagation();
      });
    this.editor.addEventListener("click", (event) => {
      const action = (event.target as Element)
        .closest("[data-note]")
        ?.getAttribute("data-note");
      if (action === "delete") this.remove();
      if (action === "done") this.close();
    });
    this.field.addEventListener("change", () => {
      this.commit();
    });
    this.editor.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close();
    });
  }

  show(shapes: Shape[], zoned: boolean): void {
    this.shapes = shapes;
    this.zoned = zoned;
    if (!shapes.some(({ id }) => id === this.selected)) this.hideEditor();
    this.draw();
  }

  setTool(tool: ShapeKind | null): void {
    this.tool = tool;
    this.cancel();
  }

  /** Place the shapes again after the chart has moved, zoomed or resized. */
  readonly draw = (): void => {
    const areas = this.surface.areas();
    let number = 0;
    const clips: string[] = [];
    const groups: string[] = [];
    for (const area of areas)
      clips.push(
        `<clipPath id="notes-${area.panel}-${area.axis}"><rect x="${area.x}" y="${area.y}" width="${area.width}" height="${area.height}" /></clipPath>`,
      );
    for (const shape of this.shapes) {
      number++;
      const area = areas.find(
        (item) => item.panel === shape.panel && item.axis === shape.axis,
      );
      const pixels = area && this.pixels(area, shape);
      if (!area || !pixels) continue;
      groups.push(this.group(shape, area, pixels, number));
    }
    if (this.drawing && this.tool)
      groups.push(
        `<g class="note-shape is-draft">${outline(this.tool, this.drawing.path)}</g>`,
      );
    const markup = `<defs>${clips.join("")}</defs>${groups.join("")}`;
    // Rewriting equal markup would swallow a click that is under way.
    if (markup === this.markup) return;
    this.markup = markup;
    this.svg.innerHTML = markup;
  };

  private group(
    shape: Shape,
    area: PlotArea,
    pixels: Pixel[],
    number: number,
  ): string {
    const [x, y] = pixels[0];
    const selected = shape.id === this.selected ? " is-selected" : "";
    const form = outline(shape.kind, pixels);
    const label = escapeHtml(shape.comment || "Add a comment");
    return `<g clip-path="url(#notes-${area.panel}-${area.axis})"><g class="note-shape${selected}" data-shape="${shape.id}"><title>${label}</title><g class="note-hit">${form}</g>${form}<circle class="note-badge${shape.comment ? " has-comment" : ""}" cx="${x}" cy="${y}" r="8" /><text class="note-number${shape.comment ? " has-comment" : ""}" x="${x}" y="${y}">${number}</text></g></g>`;
  }

  private pixels(area: PlotArea, shape: Shape): Pixel[] | null {
    const pixels: Pixel[] = [];
    for (const [time, value] of shape.points) {
      const pixel = this.surface.toPixel(area, [Date.parse(time), value]);
      if (!pixel) return null;
      pixels.push(pixel);
    }
    return pixels;
  }

  private readonly start = (event: PointerEvent): void => {
    if (!this.tool || event.button !== 0) return;
    const [x, y] = this.position(event);
    const area = this.surface
      .areas()
      .find(
        (item) =>
          x >= item.x &&
          x <= item.x + item.width &&
          y >= item.y &&
          y <= item.y + item.height,
      );
    if (!area) return;
    event.preventDefault();
    this.close();
    this.element.setPointerCapture(event.pointerId);
    this.drawing = { area, pointer: event.pointerId, path: [[x, y]] };
  };

  private readonly move = (event: PointerEvent): void => {
    const drawing = this.drawing;
    if (drawing?.pointer !== event.pointerId) return;
    const point = clamp(this.position(event), drawing.area);
    if (this.tool !== "free") drawing.path = [drawing.path[0], point];
    else if (distance(point, drawing.path[drawing.path.length - 1]) > FREE_STEP)
      drawing.path.push(point);
    this.draw();
  };

  private readonly finish = (event: PointerEvent): void => {
    const drawing = this.drawing;
    if (drawing?.pointer !== event.pointerId || !this.tool) return;
    this.move(event);
    this.drawing = null;
    const { area, path } = drawing;
    const reach = Math.max(...path.map((point) => distance(point, path[0])));
    const points: NotePoint[] = [];
    for (const pixel of path) {
      const data = this.surface.toData(area, pixel);
      if (data) points.push([toStamp(data[0], this.zoned), data[1]]);
    }
    if (reach >= MIN_DRAG && points.length > 1) {
      const shape: Shape = {
        id: crypto.randomUUID(),
        panel: area.panel,
        axis: area.axis,
        kind: this.tool,
        points,
        comment: "",
      };
      this.shapes = [...this.shapes, shape];
      this.changed(this.shapes);
    }
    this.draw();
  };

  private readonly cancel = (): void => {
    this.drawing = null;
    this.draw();
  };

  private open(id: string): void {
    this.commit();
    const shape = this.shapes.find((item) => item.id === id);
    const area = this.surface
      .areas()
      .find((item) => item.panel === shape?.panel && item.axis === shape.axis);
    const pixel = shape && area && this.pixels(area, shape)?.[0];
    if (!shape || !pixel) return;
    this.selected = id;
    this.field.value = shape.comment;
    this.editor.hidden = false;
    // The values under the pointer would cover the comment.
    this.element.classList.add("is-commenting");
    const widest = Math.max(0, this.element.clientWidth - 248);
    this.editor.style.left = `${Math.max(0, Math.min(pixel[0] + 12, widest))}px`;
    this.editor.style.top = `${Math.max(0, pixel[1] + 12)}px`;
    this.draw();
    this.field.focus();
  }

  private commit(): void {
    if (this.editor.hidden) return;
    const comment = this.field.value.trim();
    const shape = this.shapes.find(({ id }) => id === this.selected);
    if (!shape || shape.comment === comment) return;
    this.shapes = this.shapes.map((item) =>
      item === shape ? { ...shape, comment } : item,
    );
    this.changed(this.shapes);
    this.draw();
  }

  private close(): void {
    this.commit();
    this.hideEditor();
    this.draw();
  }

  private remove(): void {
    this.shapes = this.shapes.filter(({ id }) => id !== this.selected);
    this.hideEditor();
    this.changed(this.shapes);
    this.draw();
  }

  private hideEditor(): void {
    this.selected = null;
    this.editor.hidden = true;
    this.element.classList.remove("is-commenting");
  }

  private position(event: PointerEvent): Pixel {
    const bounds = this.element.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  }
}

function outline(kind: ShapeKind, path: Pixel[]): string {
  const [x1, y1] = path[0];
  const [x2, y2] = path[path.length - 1];
  if (kind === "free")
    return `<polyline points="${path.map((point) => point.join(",")).join(" ")}" />`;
  if (kind === "line")
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
  if (kind === "rect")
    return `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" />`;
  return `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.abs(x2 - x1) / 2}" ry="${Math.abs(y2 - y1) / 2}" />`;
}

function distance(left: Pixel, right: Pixel): number {
  return Math.hypot(left[0] - right[0], left[1] - right[1]);
}

function clamp([x, y]: Pixel, area: PlotArea): Pixel {
  return [
    Math.min(area.x + area.width, Math.max(area.x, x)),
    Math.min(area.y + area.height, Math.max(area.y, y)),
  ];
}
