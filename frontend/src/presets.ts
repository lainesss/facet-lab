import { parseLayout } from "./config";
import type { FolderConfig } from "./config";
import type { SaveResult } from "./folder";
import type { LayoutPreset, NamedPreset } from "./types";

/**
 * The presets of one dataset. Each draws every entity the same way, except the
 * entities that have their own variant inside it.
 */
export class PresetStore {
  /** The presets as the folder last received them. */
  private written: NamedPreset[];

  private revision = 0;

  constructor(
    private readonly config: FolderConfig,
    private readonly persist: () => Promise<SaveResult>,
  ) {
    this.written = structuredClone(config.presets);
  }

  list(): NamedPreset[] {
    return structuredClone(this.config.presets).sort((left, right) =>
      left.name.localeCompare(right.name, "en"),
    );
  }

  /** What the preset draws for the entity; without an entity, what it shares. */
  layout(id: string, entityId?: string): LayoutPreset | null {
    const preset = this.config.presets.find((preset) => preset.id === id);
    if (!preset) return null;
    const own = entityId !== undefined && this.hasOwnLayout(id, entityId);
    return structuredClone(own ? preset.entities[entityId] : preset.layout);
  }

  hasOwnLayout(id: string, entityId: string): boolean {
    const preset = this.config.presets.find((preset) => preset.id === id);
    return Boolean(preset && Object.hasOwn(preset.entities, entityId));
  }

  create(
    name: string,
    layout: LayoutPreset,
  ): { preset: NamedPreset; saved: Promise<SaveResult> } {
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error("A preset needs a name.");
    if (
      this.config.presets.some(
        (preset) =>
          preset.name.toLocaleLowerCase() ===
          normalizedName.toLocaleLowerCase(),
      )
    )
      throw new Error(`Preset "${normalizedName}" already exists.`);
    const preset: NamedPreset = {
      id: crypto.randomUUID(),
      name: normalizedName,
      layout: structuredClone(layout),
      entities: {},
    };
    const saved = this.commit(() => {
      this.config.presets.push(preset);
    });
    return { preset, saved };
  }

  /** Share the layout with every entity; this one no longer differs. */
  saveForAll(
    id: string,
    layout: LayoutPreset,
    entityId: string,
  ): Promise<SaveResult> {
    return this.change(id, (preset) => {
      preset.layout = structuredClone(layout);
      preset.entities = without(preset.entities, entityId);
    });
  }

  saveForEntity(
    id: string,
    entityId: string,
    layout: LayoutPreset,
  ): Promise<SaveResult> {
    return this.change(id, (preset) => {
      preset.entities = {
        ...preset.entities,
        [entityId]: structuredClone(layout),
      };
    });
  }

  resetEntity(id: string, entityId: string): Promise<SaveResult> {
    return this.change(id, (preset) => {
      preset.entities = without(preset.entities, entityId);
    });
  }

  remove(id: string): Promise<SaveResult> {
    return this.commit(() => {
      this.config.presets = this.config.presets.filter(
        (preset) => preset.id !== id,
      );
    });
  }

  private find(id: string): NamedPreset {
    const preset = this.config.presets.find((preset) => preset.id === id);
    if (!preset) throw new Error("The selected preset no longer exists.");
    return preset;
  }

  private change(
    id: string,
    apply: (preset: NamedPreset) => void,
  ): Promise<SaveResult> {
    const preset = this.find(id);
    return this.commit(() => {
      apply(preset);
    });
  }

  /** Change at once; take it back if the folder does not receive it. */
  private async commit(apply: () => void): Promise<SaveResult> {
    apply();
    const presets = structuredClone(this.config.presets);
    const revision = ++this.revision;
    try {
      const result = await this.persist();
      this.written = presets;
      return result;
    } catch (error) {
      // A later change carries this one, and its own write decides.
      if (revision === this.revision)
        this.config.presets = structuredClone(this.written);
      throw error;
    }
  }
}

export function isLayoutPreset(value: unknown): value is LayoutPreset {
  return parseLayout(value) !== null;
}

function without(
  layouts: Record<string, LayoutPreset>,
  entityId: string,
): Record<string, LayoutPreset> {
  return Object.fromEntries(
    Object.entries(layouts).filter(([id]) => id !== entityId),
  );
}
