/** The parts of the page the viewer drives. */
export function viewerElements(root: HTMLElement) {
  function getElement(id: string): HTMLElement {
    const element = root.querySelector<HTMLElement>(`#${id}`);
    if (!(element instanceof HTMLElement)) {
      throw new Error(`Missing #${id}`);
    }
    return element;
  }

  return {
    chartsView: getElement("charts-view"),
    entityLoading: getElement("entity-loading"),
    entityLoadingMessage: getElement("entity-loading-message"),
    removeDataset: getElement("remove-dataset") as HTMLButtonElement,
    saveDataset: getElement("save-dataset") as HTMLButtonElement,
    datasetFields: getElement("dataset-fields"),
    retryDataset: getElement("retry-dataset") as HTMLButtonElement,
    datasetSelect: getElement("dataset-select") as HTMLSelectElement,
    datasetDialog: getElement("dataset-dialog") as HTMLDialogElement,
    datasetForm: getElement("dataset-form") as HTMLFormElement,
    datasetName: getElement("dataset-name") as HTMLInputElement,
    datasetFileType: getElement("dataset-file-type") as HTMLSelectElement,
    datasetTimeColumn: getElement("dataset-time-column") as HTMLSelectElement,
    datasetColumnStatus: getElement("dataset-column-status"),
    datasetMixed: getElement("dataset-mixed"),
    refreshDatasetColumns: getElement(
      "refresh-dataset-columns",
    ) as HTMLButtonElement,
    folderInput: getElement("folder-input") as HTMLInputElement,
    dropOverlay: getElement("drop-overlay"),
    cancelDataset: getElement("cancel-dataset") as HTMLButtonElement,
    datasetDialogError: getElement(
      "dataset-dialog-error",
    ) as HTMLParagraphElement,
    entityCount: getElement("entity-count"),
    entityFilter: getElement("entity-filter") as HTMLInputElement,
    entityList: getElement("entity-list") as HTMLDivElement,
    status: getElement("status") as HTMLParagraphElement,
    dataSummary: getElement("data-summary") as HTMLParagraphElement,
    chart: getElement("chart") as HTMLDivElement,
    chartPan: getElement("chart-pan") as HTMLButtonElement,
    chartBoxZoom: getElement("chart-box-zoom") as HTMLButtonElement,
    chartReset: getElement("chart-reset") as HTMLButtonElement,
    saveNotes: getElement("save-notes") as HTMLButtonElement,
    presetSelect: getElement("preset-select") as HTMLSelectElement,
    newPreset: getElement("new-preset") as HTMLButtonElement,
    unsaved: getElement("preset-unsaved"),
    deletePreset: getElement("delete-preset") as HTMLButtonElement,
    presetDialog: getElement("preset-dialog") as HTMLDialogElement,
    presetForm: getElement("preset-form") as HTMLFormElement,
    presetName: getElement("preset-name") as HTMLInputElement,
    cancelPreset: getElement("cancel-preset") as HTMLButtonElement,
    saveAll: getElement("save-all") as HTMLButtonElement,
    saveEntity: getElement("save-entity") as HTMLButtonElement,
    resetEntity: getElement("reset-entity") as HTMLButtonElement,
    layoutEditor: getElement("layout-editor") as HTMLDivElement,
  };
}
