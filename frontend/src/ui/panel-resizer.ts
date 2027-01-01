/**
 * Side panels that can be widened by their border.
 * Follows the WAI-ARIA window splitter pattern.
 */

const STORAGE_KEY = "panel-widths";
const STEP = 16;

/** Widths in pixels; `share` of the window keeps room for the charts. */
const LIMITS = {
  left: { min: 180, initial: 220, max: 420, share: 0.28 },
  right: { min: 240, initial: 280, max: 520, share: 0.34 },
};
type Side = keyof typeof LIMITS;

export function installPanelResizers(workspace: HTMLElement): void {
  const saved = load();
  for (const handle of workspace.querySelectorAll<HTMLElement>(
    ".panel-resizer",
  )) {
    const side: Side = handle.dataset.side === "right" ? "right" : "left";
    const { min, initial, max, share } = LIMITS[side];
    const largest = (): number =>
      Math.max(min, Math.min(max, Math.floor(window.innerWidth * share)));
    let width = saved[side] ?? initial;
    let dragging: number | null = null;

    const apply = (next: number): void => {
      width = Math.round(Math.max(min, Math.min(largest(), next)));
      workspace.style.setProperty(`--${side}-width`, `${width}px`);
      handle.setAttribute("aria-valuenow", String(width));
      handle.setAttribute("aria-valuemax", String(largest()));
    };
    const keep = (): void => {
      saved[side] = width;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    };
    handle.setAttribute("aria-valuemin", String(min));
    apply(width);
    // A narrow window squeezes the panel; a wide one gives its width back.
    window.addEventListener("resize", () => {
      apply(saved[side] ?? initial);
    });

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      dragging = event.pointerId;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (dragging !== event.pointerId) return;
      const bounds = workspace.getBoundingClientRect();
      apply(
        side === "left"
          ? event.clientX - bounds.left
          : bounds.right - event.clientX,
      );
    });
    for (const type of ["pointerup", "pointercancel"])
      handle.addEventListener(type, () => {
        if (dragging === null) return;
        dragging = null;
        keep();
      });
    handle.addEventListener("dblclick", () => {
      apply(initial);
      keep();
    });
    handle.addEventListener("keydown", (event) => {
      // The arrows move the border, which narrows the panel on its far side.
      const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
      const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
      const widths: Partial<Record<string, number>> = {
        [grow]: width + STEP,
        [shrink]: width - STEP,
        Home: min,
        End: largest(),
      };
      const next = widths[event.key];
      if (next === undefined) return;
      event.preventDefault();
      apply(next);
      keep();
    });
  }
}

function load(): Partial<Record<Side, number>> {
  try {
    const value = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Partial<Record<Side, unknown>>;
    return Object.fromEntries(
      Object.entries(value).filter(([, width]) => Number.isFinite(width)),
    );
  } catch {
    return {};
  }
}
