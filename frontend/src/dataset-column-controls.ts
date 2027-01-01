import { datasetColumns } from "./datasets";
import type { DatasetFileType } from "./config";
import type { DatasetColumns } from "./dataset-columns";
import { escapeHtml } from "./ui/html";

export interface ColumnControls {
  datasetFileType: HTMLSelectElement;
  datasetTimeColumn: HTMLSelectElement;
  datasetColumnStatus: HTMLElement;
  refreshDatasetColumns: HTMLButtonElement;
  datasetDialog: HTMLDialogElement;
}

/** Read only file headers for the searchable dataset column selectors. */
export class DatasetColumnControls {
  private request: object | null = null;
  private datasetId = "";
  private names: string[] = [];
  private loadedSource = "";
  private loading = false;

  constructor(private readonly controls: ColumnControls) {
    controls.datasetFileType.addEventListener("change", () => void this.load());
    controls.refreshDatasetColumns.addEventListener(
      "click",
      () => void this.load(),
    );
    controls.datasetDialog.addEventListener("close", () => {
      this.cancel();
    });
  }

  reset(datasetId: string, columns: DatasetColumns): void {
    this.cancel();
    this.datasetId = datasetId;
    this.names = [];
    this.loadedSource = "";
    this.render(columns.timeColumn ?? "");
    this.controls.datasetColumnStatus.textContent = "";
  }

  async load(): Promise<void> {
    this.cancel();
    const c = this.controls,
      columns = this.settings(),
      source = this.source(),
      request = {};
    this.loadedSource = "";
    this.request = request;
    this.setLoading(true);
    c.datasetColumnStatus.textContent = "Reading file headers…";
    try {
      const schema = await datasetColumns(
        this.datasetId,
        c.datasetFileType.value as DatasetFileType,
      );
      if (this.request !== request || source !== this.source()) return;
      this.names = schema.columns;
      this.loadedSource = source;
      this.render(columns.timeColumn ?? "");
      const [first, ...rest] = schema.errors;
      c.datasetColumnStatus.textContent = first
        ? `${schema.columns.length} columns found. Could not read ${first}${rest.length ? ` (and ${rest.length} more)` : ""}.`
        : `${schema.columns.length} ${schema.columns.length === 1 ? "column" : "columns"} across ${schema.files} ${schema.files === 1 ? "file" : "files"}.`;
    } catch (error) {
      if (this.request === request)
        c.datasetColumnStatus.textContent =
          error instanceof Error
            ? error.message
            : "Could not read columns. Try again.";
    } finally {
      if (this.request === request) {
        this.request = null;
        this.setLoading(false);
      }
    }
  }

  settings(): DatasetColumns {
    return { timeColumn: this.controls.datasetTimeColumn.value };
  }

  validate(): DatasetColumns {
    if (this.loading)
      throw new Error("Wait for the column list to finish loading.");
    const columns = this.settings();
    if (!columns.timeColumn)
      throw new Error("Choose a time column before saving the dataset.");
    const value = columns.timeColumn;
    if (this.loadedSource !== this.source() || !this.names.includes(value))
      throw new Error(
        `Column "${value}" is unavailable. Refresh columns or choose another column.`,
      );
    return columns;
  }

  private render(timeColumn: string): void {
    const select = this.controls.datasetTimeColumn;
    const option = (name: string, note = ""): string =>
      `<option value="${escapeHtml(name)}">${escapeHtml(name)}${note}</option>`;
    select.innerHTML =
      '<option value="" hidden>Choose column…</option>' +
      this.names.map((name) => option(name)).join("") +
      (timeColumn && !this.names.includes(timeColumn)
        ? // Only a column list that was read can tell that a column is gone.
          option(timeColumn, this.names.length ? " (unavailable)" : "")
        : "");
    select.value = timeColumn;
  }

  private source(): string {
    return `${this.datasetId}|${this.controls.datasetFileType.value}`;
  }
  private setLoading(loading: boolean): void {
    this.loading = loading;
    for (const element of [
      this.controls.datasetTimeColumn,
      this.controls.refreshDatasetColumns,
    ])
      element.disabled = loading;
    this.controls.datasetColumnStatus.setAttribute(
      "aria-busy",
      String(loading),
    );
  }
  private cancel(): void {
    this.request = null;
    this.setLoading(false);
  }
}
