import { escapeHtml } from "./html";

export function colorInput(
  field: string,
  value: string,
  label: string,
  className = "",
): string {
  const color = /^#[0-9a-f]{6}$/i.test(value) ? value : "#2563eb";
  return `<input class="color-well ${className}" data-field="${escapeHtml(field)}" type="color" value="${color}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" />`;
}
