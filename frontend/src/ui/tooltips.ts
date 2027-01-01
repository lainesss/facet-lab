/**
 * Show every `title` as the shared kit's neutral tooltip instead of the
 * browser's own. The text moves to `data-tooltip` when the pointer or the focus
 * first reaches its element, before the browser would show it.
 */
const GAP = 8;

/** Some of the element's text does not fit and is clipped. */
function isCut(element: Element): boolean {
  return [element, ...element.querySelectorAll("*")].some(
    (part) => part.scrollWidth > part.clientWidth && part.clientWidth > 0,
  );
}

export function installTooltips(document: Document): () => void {
  const tooltip = document.createElement("div");
  tooltip.className = "kit-validation-tooltip kit-validation-tooltip--neutral";
  tooltip.setAttribute("role", "tooltip");
  // The top layer keeps it above dialogs and open lists.
  tooltip.setAttribute("popover", "manual");
  let anchor: Element | null = null;

  const hide = (): void => {
    anchor = null;
    tooltip.remove();
  };
  const show = (event: Event): void => {
    const target =
      event.target instanceof Element
        ? event.target.closest("[title], [data-tooltip]")
        : null;
    if (!target) return;
    const title = target.getAttribute("title");
    if (title !== null) {
      target.setAttribute("data-tooltip", title);
      target.removeAttribute("title");
    }
    const text = target.getAttribute("data-tooltip");
    // Repeating what is already readable would only cover the page.
    if (!text || (text === target.textContent.trim() && !isCut(target))) return;
    anchor = target;
    tooltip.textContent = text;
    // Inside an open modal dialog, or the dialog would make it inert.
    (target.closest("dialog[open]") ?? document.body).append(tooltip);
    // Test environments have no popovers.
    if ("showPopover" in tooltip) tooltip.showPopover();
    const at = target.getBoundingClientRect(),
      size = tooltip.getBoundingClientRect(),
      width = document.documentElement.clientWidth;
    const left = at.left + (at.width - size.width) / 2;
    const above = at.top - size.height - GAP;
    tooltip.style.left = `${Math.max(GAP, Math.min(left, width - size.width - GAP))}px`;
    tooltip.style.top = `${above >= GAP ? above : at.bottom + GAP}px`;
  };
  const leave = (event: Event): void => {
    const next = (event as MouseEvent).relatedTarget as Node | null;
    if (anchor && !anchor.contains(next)) hide();
  };

  const events: [string, (event: Event) => void][] = [
    ["mouseover", show],
    ["focusin", show],
    ["mouseout", leave],
    ["focusout", hide],
    ["pointerdown", hide],
    ["keydown", hide],
    ["scroll", hide],
  ];
  for (const [type, listener] of events)
    document.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of events)
      document.removeEventListener(type, listener, true);
    hide();
  };
}
