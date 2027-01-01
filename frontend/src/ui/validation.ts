/**
 * The shared kit's error mark, built without React: a red "!" in the field and
 * its message on hover. A field to mark sits in a `.field-control` element.
 */
export function markInvalid(control: HTMLElement, message: string): void {
  const holder = control.closest<HTMLElement>(".field-control");
  if (!holder) return;
  clearInvalid(holder);
  // A custom list shows its own button in the select's place.
  const shown =
    holder.querySelector<HTMLElement>('[role="combobox"]') ?? control;
  shown.setAttribute("aria-invalid", "true");
  const mark = document.createElement("span");
  mark.className = "kit-validation-indicator";
  mark.tabIndex = 0;
  mark.setAttribute("role", "img");
  mark.setAttribute("aria-label", message);
  mark.textContent = "!";
  const tooltip = document.createElement("div");
  tooltip.className = "kit-validation-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.textContent = message;
  holder.append(mark, tooltip);
  for (const type of ["input", "change"])
    holder.addEventListener(
      type,
      () => {
        clearInvalid(holder);
      },
      { once: true },
    );
}

export function clearInvalid(root: ParentNode): void {
  root
    .querySelectorAll(".kit-validation-indicator, .kit-validation-tooltip")
    .forEach((element) => {
      element.remove();
    });
  root.querySelectorAll("[aria-invalid]").forEach((element) => {
    element.removeAttribute("aria-invalid");
  });
}
