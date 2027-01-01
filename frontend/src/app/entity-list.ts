/** The files of the dataset, filtered by the search, with their marks. */
import { escapeHtml } from "../ui/html";
import { matchesSearch, searchRank } from "../ui/search";
import type { EntityFile } from "../types";

export function showEntities(
  elements: {
    entityFilter: HTMLInputElement;
    entityCount: HTMLElement;
    entityList: HTMLElement;
  },
  shown: {
    entities: EntityFile[];
    selectedId: string | null;
    hasOwnCharts: (id: string) => boolean;
    shapeCount: (id: string) => number;
  },
): void {
  const query = elements.entityFilter.value.trim().toLowerCase();
  const entities = shown.entities
    .filter((entity) => matchesSearch(entity.id, query))
    // A stable sort: equal ranks keep the order of the folder.
    .sort((a, b) => searchRank(a.id, query) - searchRank(b.id, query));
  elements.entityCount.textContent = String(shown.entities.length);
  if (entities.length === 0) {
    elements.entityList.innerHTML = "No matching entities.";
    return;
  }
  elements.entityList.innerHTML = entities
    .map(({ id }) => {
      const own = shown.hasOwnCharts(id)
        ? ' <span class="count" title="Has its own charts in this preset">own</span>'
        : "";
      const count = shown.shapeCount(id);
      const shapes = count
        ? ` <span class="count" title="Shapes drawn on this file">${count}</span>`
        : "";
      return `
        <button class="entity-button ${id === shown.selectedId ? "is-selected" : ""}" data-entity-id="${escapeHtml(id)}">
          ${escapeHtml(id)}${own}${shapes}
        </button>`;
    })
    .join("");
}
