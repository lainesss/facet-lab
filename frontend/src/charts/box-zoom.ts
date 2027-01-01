/** A rectangle dragged over a plot, drawn while the pointer moves. */
export interface BoxSelection {
  pointerId: number;
  gridIndex: number;
  startX: number;
  startY: number;
}

/** A smaller drag is a click, not a selection. */
const SMALLEST_SIDE = 8;

export class BoxZoom {
  private selection: BoxSelection | null = null;

  private readonly overlay: HTMLDivElement;

  constructor(
    private readonly element: HTMLElement,
    private readonly chart: {
      /** The plot a drag may start in, or null when it may not start. */
      gridAt(x: number, y: number): number | null;
      selected(selection: BoxSelection, end: [number, number]): void;
    },
  ) {
    this.overlay = document.createElement("div");
    this.overlay.className = "box-zoom-selection";
    this.overlay.hidden = true;
    element.append(this.overlay);
    element.addEventListener("pointerdown", this.start);
    element.addEventListener("pointermove", this.update);
    element.addEventListener("pointerup", this.finish);
    element.addEventListener("pointercancel", this.cancel);
  }

  dispose(): void {
    this.element.removeEventListener("pointerdown", this.start);
    this.element.removeEventListener("pointermove", this.update);
    this.element.removeEventListener("pointerup", this.finish);
    this.element.removeEventListener("pointercancel", this.cancel);
    this.overlay.remove();
  }

  readonly cancel = (): void => {
    if (
      this.selection !== null &&
      this.element.hasPointerCapture(this.selection.pointerId)
    )
      this.element.releasePointerCapture(this.selection.pointerId);
    this.selection = null;
    this.overlay.hidden = true;
  };

  private readonly start = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const [x, y] = this.position(event);
    const gridIndex = this.chart.gridAt(x, y);
    if (gridIndex === null) return;
    event.preventDefault();
    this.element.setPointerCapture(event.pointerId);
    this.selection = {
      pointerId: event.pointerId,
      gridIndex,
      startX: x,
      startY: y,
    };
    this.overlay.hidden = false;
    this.draw(this.selection, x, y);
  };

  private readonly update = (event: PointerEvent): void => {
    if (this.selection?.pointerId !== event.pointerId) return;
    this.draw(this.selection, ...this.position(event));
  };

  private readonly finish = (event: PointerEvent): void => {
    const selection = this.selection;
    if (selection?.pointerId !== event.pointerId) return;
    const [x, y] = this.position(event);
    this.cancel();
    if (
      Math.abs(x - selection.startX) >= SMALLEST_SIDE &&
      Math.abs(y - selection.startY) >= SMALLEST_SIDE
    )
      this.chart.selected(selection, [x, y]);
  };

  private position(event: PointerEvent): [number, number] {
    const rect = this.element.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  private draw(selection: BoxSelection, x: number, y: number): void {
    const style = this.overlay.style;
    style.left = `${Math.min(selection.startX, x)}px`;
    style.top = `${Math.min(selection.startY, y)}px`;
    style.width = `${Math.abs(x - selection.startX)}px`;
    style.height = `${Math.abs(y - selection.startY)}px`;
  }
}
