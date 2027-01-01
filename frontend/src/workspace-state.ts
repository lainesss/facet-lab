import type { LayoutPreset } from "./types";
import { isLayoutPreset } from "./presets";

export interface WorkspaceState {
  datasetId: string | null;
  entityId: string | null;
  layout: LayoutPreset | null;
  namedPresetId: string | null;
  interaction?: "pan" | "zoom";
}
const key = "workspace";
type WorkspaceStorage = Pick<Storage, "getItem" | "setItem">;

export function loadWorkspace(
  storage: WorkspaceStorage = localStorage,
): WorkspaceState | null {
  try {
    const saved: unknown = JSON.parse(storage.getItem(key) ?? "null");
    if (
      typeof saved !== "object" ||
      saved === null ||
      !("datasetId" in saved) ||
      (saved.datasetId !== null && typeof saved.datasetId !== "string") ||
      !("entityId" in saved) ||
      (saved.entityId !== null && typeof saved.entityId !== "string") ||
      !("namedPresetId" in saved) ||
      (saved.namedPresetId !== null &&
        typeof saved.namedPresetId !== "string") ||
      !("layout" in saved) ||
      (saved.layout !== null && !isLayoutPreset(saved.layout))
    )
      return null;
    const interaction = "interaction" in saved ? saved.interaction : undefined;
    if (
      interaction !== undefined &&
      interaction !== "pan" &&
      interaction !== "zoom"
    )
      return null;
    return {
      datasetId: saved.datasetId,
      entityId: saved.entityId,
      namedPresetId: saved.namedPresetId,
      layout: saved.layout,
      ...(interaction === undefined ? {} : { interaction }),
    };
  } catch {
    return null;
  }
}

export function saveWorkspace(
  state: WorkspaceState,
  storage: WorkspaceStorage = localStorage,
): void {
  try {
    storage.setItem(key, JSON.stringify(state));
  } catch {
    /* Storage is optional. */
  }
}
