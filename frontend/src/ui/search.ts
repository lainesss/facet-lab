export const matchesSearch = (text: string, query: string): boolean =>
  text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

/** Order of the matches: the exact name, then names starting so, then the rest. */
export function searchRank(text: string, query: string): number {
  const name = text.trim().toLocaleLowerCase(),
    wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return 0;
  if (name === wanted) return 0;
  return name.startsWith(wanted) ? 1 : 2;
}

export function searchInput(
  placeholder: string,
  label: string,
): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  return input;
}
