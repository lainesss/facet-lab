import { confirmAction } from "./ui/confirm";
import { clearInvalid, markInvalid } from "./ui/validation";
import {
  addFolder,
  datasetFiles,
  deleteDataset,
  discardDraft,
  isDraft,
  keepDataset,
  listDatasets,
  openDataset,
} from "./datasets";
import type { DatasetFileType } from "./datasets";
import { holdsTime } from "./data";
import { pickFolder } from "./folder";
import type { Folder } from "./folder";
import { escapeHtml } from "./ui/html";
import { DatasetColumnControls } from "./dataset-column-controls";
import type { ColumnControls } from "./dataset-column-controls";

export interface DatasetControls extends ColumnControls {
  removeDataset: HTMLButtonElement;
  saveDataset: HTMLButtonElement;
  datasetFields: HTMLElement;
  folderInput: HTMLInputElement;
  datasetSelect: HTMLSelectElement;
  datasetForm: HTMLFormElement;
  datasetName: HTMLInputElement;
  cancelDataset: HTMLButtonElement;
  datasetDialogError: HTMLElement;
  datasetMixed: HTMLElement;
}
export interface DatasetActions {
  activeId: () => string | null;
  open: (id: string) => Promise<void>;
  changed: (id: string) => Promise<void>;
  removed: (id: string) => void;
  failed: (message: string) => void;
}

/** Adding, removing and settings of folders, independent of chart rendering and navigation. */
export class DatasetManager {
  private editingId: string | null = null;
  private saving = false;
  private openAfterSave = false;
  private readonly columns: DatasetColumnControls;
  constructor(
    private readonly controls: DatasetControls,
    private readonly actions: DatasetActions,
  ) {
    this.columns = new DatasetColumnControls(controls);
    controls.datasetSelect.addEventListener("menu-settings", (event) => {
      this.editDataset((event as CustomEvent<string>).detail).catch(
        (error: unknown) => {
          this.fail(error);
        },
      );
    });
    controls.datasetSelect.addEventListener("menu-add", () => {
      pickFolder(controls.folderInput)
        .then((folder) => folder && this.add(folder))
        .catch((error: unknown) => {
          this.fail(error);
        });
    });
    controls.datasetForm.addEventListener(
      "submit",
      (event) => void this.save(event),
    );
    // Cancel, Escape and a finished save all end here; a saved one is no draft.
    controls.datasetDialog.addEventListener("close", () => {
      if (this.editingId) discardDraft(this.editingId);
    });
    controls.cancelDataset.addEventListener("click", () => {
      controls.datasetDialog.close();
    });
    controls.removeDataset.addEventListener("click", () => {
      this.remove().catch((error: unknown) => {
        this.fail(error);
      });
    });
  }
  /** Ask for the settings of a chosen or dropped folder; nothing opens before. */
  async add(folder: Folder): Promise<void> {
    const id = await addFolder(folder);
    const { files, configError } = await openDataset(id);
    if (!files.length) {
      discardDraft(id);
      throw new Error(`"${folder.name}" has no CSV or Parquet files.`);
    }
    // Its settings could never be saved over the broken file.
    if (configError) {
      discardDraft(id);
      throw new Error(
        `"${folder.name}" was not added: its facet-lab.json is broken. Fix or delete that file.`,
      );
    }
    await this.editDataset(id, true);
  }
  async refresh(): Promise<void> {
    const datasets = await listDatasets(),
      c = this.controls;
    c.datasetSelect.innerHTML =
      '<option value="">Select…</option>' +
      datasets
        .map(
          (dataset) =>
            `<option value="${escapeHtml(dataset.id)}" ${dataset.id === this.actions.activeId() ? "selected" : ""}>${escapeHtml(dataset.name)}</option>`,
        )
        .join("");
  }
  /** A newly added folder is opened once saved; others stay in the background. */
  public async editDataset(id: string, openAfterSave = false): Promise<void> {
    const c = this.controls;
    this.editingId = id;
    this.openAfterSave = openAfterSave;
    this.error("");
    let opened: Awaited<ReturnType<typeof openDataset>> | null = null;
    try {
      opened = await openDataset(id);
    } catch (error) {
      // An unreadable folder has no settings to edit, but it can be removed.
      this.error(
        error instanceof Error ? error.message : "Could not open the folder.",
      );
    }
    c.datasetFields.hidden = !opened;
    c.saveDataset.hidden = !opened;
    // A hidden required field would silently block the form.
    c.datasetName.disabled = !opened;
    if (opened) {
      // A new folder starts with a blank form, whatever its files say.
      c.datasetName.value = isDraft(id) ? "" : opened.record.name;
      c.datasetFileType.value = opened.config.fileType ?? "csv";
      // A saved choice is shown; a new folder's column is for the person to pick.
      const timeColumn = isDraft(id) ? "" : (opened.config.timeColumn ?? "");
      this.columns.reset(id, { timeColumn });
    }
    c.datasetMixed.hidden = !opened?.mixed;
    c.removeDataset.hidden = isDraft(id);
    clearInvalid(c.datasetDialog);
    c.datasetDialog.showModal();
    if (!opened) return;
    void this.columns.load();
    c.datasetName.focus();
  }
  private async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.saving || !this.editingId) return;
    const c = this.controls,
      id = this.editingId;
    if (!this.complete()) return;
    this.saving = true;
    try {
      const columns = this.columns.validate();
      const files = await datasetFiles(
        id,
        c.datasetFileType.value as DatasetFileType,
      );
      if (!(await holdsTime(files, columns.timeColumn ?? ""))) {
        markInvalid(
          c.datasetTimeColumn,
          "This column holds no dates or times.",
        );
        return;
      }
      const dataset = await openDataset(id);
      dataset.config.name = c.datasetName.value.trim();
      dataset.config.fileType = c.datasetFileType.value as DatasetFileType;
      dataset.config.timeColumn = columns.timeColumn?.trim();
      await dataset.save();
      await keepDataset(id);
      c.datasetDialog.close();
      this.editingId = null;
      await this.refresh();
      if (this.actions.activeId() === id) await this.actions.changed(id);
      else if (this.openAfterSave) await this.actions.open(id);
    } catch (error) {
      this.error(
        error instanceof Error ? error.message : "Could not save dataset.",
      );
    } finally {
      this.saving = false;
    }
  }
  /** Mark the empty required fields; their values have no defaults. */
  private complete(): boolean {
    const c = this.controls;
    let complete = true;
    if (!c.datasetName.value.trim()) {
      markInvalid(c.datasetName, "Enter a title.");
      complete = false;
    }
    // While the columns are being read, the list is not there to choose from.
    if (!c.datasetTimeColumn.disabled && !c.datasetTimeColumn.value) {
      markInvalid(c.datasetTimeColumn, "Choose the time column.");
      complete = false;
    }
    return complete;
  }
  private async remove(): Promise<void> {
    const id = this.editingId;
    if (!id) return;
    const confirmed = await confirmAction({
      title: "Remove dataset",
      message:
        "Remove this folder from the list? Its files will not be changed.",
      confirmLabel: "Remove",
    });
    if (!confirmed) return;
    await deleteDataset(id);
    this.editingId = null;
    this.controls.datasetDialog.close();
    this.actions.removed(id);
    await this.refresh();
  }
  private fail(error: unknown): void {
    this.actions.failed(
      error instanceof Error ? error.message : "Could not open the folder.",
    );
  }
  private error(message: string): void {
    this.controls.datasetDialogError.textContent = message;
    this.controls.datasetDialogError.hidden = !message;
  }
}
