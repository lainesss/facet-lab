import { confirmAction } from "./ui/confirm";
import { clearInvalid, markInvalid } from "./ui/validation";
import { parseLayout } from "./config";
import { defaultPreset } from "./data";
import type { PresetStore } from "./presets";
import type { SaveResult } from "./folder";
import type { EntityData, LayoutPreset } from "./types";
import { escapeHtml } from "./ui/html";

export interface PresetControls {
  saveAll: HTMLButtonElement;
  saveEntity: HTMLButtonElement;
  resetEntity: HTMLButtonElement;
  unsaved: HTMLElement;
  presetSelect: HTMLSelectElement;
  newPreset: HTMLButtonElement;
  deletePreset: HTMLButtonElement;
  presetDialog: HTMLDialogElement;
  presetForm: HTMLFormElement;
  presetName: HTMLInputElement;
  cancelPreset: HTMLButtonElement;
}
export interface PresetContext {
  store: () => PresetStore | null;
  data: () => EntityData | null;
  layout: () => LayoutPreset | null;
  presetId: () => string | null;
  select: (layout: LayoutPreset, id: string | null) => void;
  entityId: () => string | null;
  changed: () => void;
  status: (message: string, kind: "success" | "error") => void;
}

/** Preset actions. They do not own dataset or chart state. */
export class PresetManager {
  /** The layout as it was opened or last saved. */
  private clean = "";

  constructor(
    private readonly controls: PresetControls,
    private readonly context: PresetContext,
  ) {
    controls.saveAll.addEventListener("click", () => {
      this.persist((store, id, entity, layout) => [
        store.saveForAll(id, layout, entity),
        "Saved for all entities.",
      ]);
    });
    controls.saveEntity.addEventListener("click", () => {
      this.persist((store, id, entity, layout) => [
        store.saveForEntity(id, entity, layout),
        `Saved for ${entity} only.`,
      ]);
    });
    controls.resetEntity.addEventListener("click", () => {
      void this.reset();
    });
    controls.presetSelect.addEventListener("change", () => {
      void this.select();
    });
    controls.newPreset.addEventListener("click", () => {
      void this.askName();
    });
    controls.deletePreset.addEventListener("click", () => {
      void this.remove();
    });
    controls.presetForm.addEventListener("submit", (event) => {
      this.create(event);
    });
    controls.cancelPreset.addEventListener("click", () => {
      controls.presetDialog.close();
    });
  }

  /** The layout now on screen has nothing unsaved in it. */
  markClean(layout: LayoutPreset): void {
    this.clean = fingerprint(layout);
  }

  /** Whether unsaved changes may be left behind: asks if there are any. */
  async confirmLeave(): Promise<boolean> {
    if (!this.unsaved()) return true;
    return confirmAction({
      title: "Unsaved changes",
      message: "The changes to this preset are not saved. Discard them?",
      confirmLabel: "Discard",
    });
  }

  render(): void {
    const c = this.controls,
      store = this.context.store(),
      id = this.context.presetId(),
      entity = this.context.entityId(),
      layout = this.context.layout(),
      loaded = !!this.context.data() && !!layout;
    const presets = store?.list() ?? [];
    const chosen = loaded && !!store && !!id && !!entity;
    const differs = (entityId?: string): boolean =>
      chosen && fingerprint(layout) !== fingerprint(store.layout(id, entityId));

    c.presetSelect.disabled = !loaded || presets.length === 0;
    c.presetSelect.innerHTML =
      (id ? "" : '<option value="" hidden selected>No preset</option>') +
      presets
        .map(
          (preset) =>
            `<option value="${escapeHtml(preset.id)}" ${preset.id === id ? "selected" : ""}>${escapeHtml(preset.name)}</option>`,
        )
        .join("");
    c.newPreset.disabled = !loaded;
    c.deletePreset.disabled = !chosen;
    c.saveAll.disabled = !differs();
    c.saveEntity.disabled = !differs(entity ?? undefined);
    c.resetEntity.disabled = !chosen || !store.hasOwnLayout(id, entity);
    c.unsaved.hidden = !chosen || !this.unsaved();
  }

  private unsaved(): boolean {
    const layout = this.context.layout();
    return (
      !!this.context.presetId() &&
      !!this.context.data() &&
      !!layout &&
      fingerprint(layout) !== this.clean
    );
  }

  /** Draw what the preset holds for the open entity. */
  private show(id: string | null): void {
    const store = this.context.store(),
      entity = this.context.entityId();
    const layout =
      (id && store && entity ? store.layout(id, entity) : null) ??
      defaultPreset();
    this.markClean(layout);
    this.context.select(layout, id);
    this.context.changed();
  }

  private async select(): Promise<void> {
    const id = this.controls.presetSelect.value;
    if (!id || id === this.context.presetId()) return;
    if (await this.confirmLeave()) this.show(id);
    else this.render();
  }

  private async askName(): Promise<void> {
    if (!(await this.confirmLeave())) return;
    const c = this.controls;
    c.presetName.value = "";
    clearInvalid(c.presetDialog);
    c.presetDialog.showModal();
    c.presetName.focus();
  }

  private create(event: SubmitEvent): void {
    event.preventDefault();
    const store = this.context.store(),
      screen = this.context.layout();
    if (!store || !screen) return;
    if (!this.controls.presetName.value.trim()) {
      markInvalid(this.controls.presetName, "Enter a title.");
      return;
    }
    // A new preset is empty; charts shown without any preset are kept.
    const start = this.context.presetId() ? defaultPreset() : screen;
    try {
      const previous = this.context.presetId();
      const { preset, saved } = store.create(
        this.controls.presetName.value,
        start,
      );
      this.controls.presetDialog.close();
      this.show(preset.id);
      this.report(saved, `Preset added: ${preset.name}.`, () => {
        this.context.select(screen, previous);
        this.context.changed();
      });
    } catch (error) {
      // The dialog covers the status line, so the reason goes on the field.
      markInvalid(
        this.controls.presetName,
        error instanceof Error ? error.message : "Could not add the preset.",
      );
    }
  }

  private persist(
    save: (
      store: PresetStore,
      id: string,
      entity: string,
      layout: LayoutPreset,
    ) => [Promise<SaveResult>, string],
  ): void {
    const store = this.context.store(),
      id = this.context.presetId(),
      entity = this.context.entityId(),
      layout = this.context.layout();
    if (!store || !id || !entity || !layout) return;
    try {
      const written = fingerprint(layout);
      const [saved, message] = save(store, id, entity, layout);
      this.context.changed();
      this.report(
        saved,
        message,
        () => {
          this.context.changed();
        },
        () => {
          // Another file or preset may be on screen by now.
          if (
            this.context.presetId() !== id ||
            this.context.entityId() !== entity
          )
            return;
          this.clean = written;
          this.context.changed();
        },
      );
    } catch (error) {
      this.fail(error, "Could not save the preset.");
    }
  }

  private async reset(): Promise<void> {
    const store = this.context.store(),
      id = this.context.presetId(),
      entity = this.context.entityId();
    if (!store || !id || !entity) return;
    const confirmed = await confirmAction({
      title: "Reset to common",
      message: `Delete the own charts of ${entity} in this preset?`,
      confirmLabel: "Reset",
    });
    if (!confirmed) return;
    const saved = store.resetEntity(id, entity);
    this.show(id);
    this.report(saved, `${entity} now uses the common charts.`, () => {
      this.show(id);
    });
  }

  private async remove(): Promise<void> {
    const store = this.context.store(),
      id = this.context.presetId();
    if (!store || !id) return;
    const name = store.list().find((preset) => preset.id === id)?.name;
    const confirmed = await confirmAction({
      title: "Delete preset",
      message: `Delete the preset "${name}" with everything saved in it?`,
      confirmLabel: "Delete",
    });
    if (!confirmed) return;
    const saved = store.remove(id);
    this.show(store.list()[0]?.id ?? null);
    this.report(saved, "Preset deleted.", () => {
      this.show(id);
    });
  }

  /** Say how the write ended; a failed one has already been taken back. */
  private report(
    saved: Promise<SaveResult>,
    message: string,
    failed: () => void,
    written?: () => void,
  ): void {
    saved.then(
      (result) => {
        written?.();
        this.context.status(
          result === "saved"
            ? message
            : `${message} Put the downloaded facet-lab.json into the data folder.`,
          "success",
        );
      },
      (error: unknown) => {
        failed();
        this.fail(error, "Could not write facet-lab.json.");
      },
    );
  }

  private fail(error: unknown, fallback: string): void {
    this.context.status(
      error instanceof Error ? error.message : fallback,
      "error",
    );
  }
}

/** Equal layouts give equal text, however their objects were built. */
function fingerprint(layout: LayoutPreset | null): string {
  return JSON.stringify(parseLayout(layout));
}
