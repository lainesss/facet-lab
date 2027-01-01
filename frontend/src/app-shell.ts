import { icon } from "./ui/icons";

const OWNER = "Lainess";
const SINCE = 2026;

/** The shared kit's copyright line: one year, then a span of them. */
function copyright(year = new Date().getFullYear()): string {
  const years = year > SINCE ? `${SINCE}-${year}` : `${SINCE}`;
  return `© ${years} ${OWNER}`;
}

export function renderAppShell(root: HTMLElement, base = "/"): void {
  root.innerHTML = `
  <input id="folder-input" type="file" webkitdirectory hidden />

  <main id="charts-view" class="workspace">
    <div id="entity-loading" class="entity-loading" role="status" aria-live="polite" hidden>
      <div class="entity-loading-card"><span class="loading-spinner" aria-hidden="true"></span><span id="entity-loading-message">Loading data…</span></div>
    </div>
    <aside class="sidebar source-sidebar">
      <span class="brand">
        <img class="kit-header-brand-mark" src="${base}facet.svg" alt="" />
        <span class="kit-header-brand-copy">Facet Lab</span>
      </span>
      <div class="stacked-field">
        <label for="dataset-select">Dataset</label>
        <select id="dataset-select" data-add-label="Add" data-settings-label="Dataset settings">
          <option value="">Select…</option>
        </select>
        <button id="retry-dataset" class="kit-button kit-button--primary kit-button--medium" type="button" hidden>Open folder</button>
      </div>
      <div class="entity-toolbar">
        <div class="section-heading">
          <span>Entities</span>
          <span id="entity-count" class="count">0</span>
        </div>
        <input id="entity-filter" class="text-input" placeholder="Search by ID" aria-label="Find entity" disabled />
      </div>
      <div id="entity-list" class="entity-list empty-state">No dataset selected.</div>
    </aside>

    <section class="content">
      <div class="top-bar">
        <div class="file-summary">
          <p id="status" class="status"></p>
          <div class="file-meta">
            <p id="data-summary" class="muted"></p>
            <span id="preset-unsaved" class="preset-unsaved" hidden>Unsaved</span>
          </div>
        </div>
        <div class="stacked-field">
          <label for="preset-select">Preset</label>
          <select id="preset-select" disabled></select>
        </div>
        <button id="new-preset" class="kit-button kit-button--secondary kit-button--medium" title="New preset" disabled><span>New<span class="wide-only"> preset</span></span></button>
        <button id="delete-preset" class="kit-button kit-button--danger-quiet kit-button--medium" disabled>Delete</button>
        <div class="preset-actions override-actions">
          <button id="save-all" class="kit-button kit-button--secondary kit-button--medium" disabled>Save for all</button>
          <button id="save-entity" class="kit-button kit-button--secondary kit-button--medium" title="Save for this entity" disabled><span>Save for <span class="wide-only">this </span>entity</span></button>
          <button id="reset-entity" class="kit-button kit-button--danger-quiet kit-button--medium" title="Reset to common" disabled><span>Reset<span class="wide-only"> to common</span></span></button>
        </div>
      </div>
      <div class="chart-area">
        <div class="chart-main">
      <button id="save-notes" class="kit-button kit-button--secondary kit-button--medium" type="button" hidden>Save notes</button>
      <div id="chart" class="chart-panel"></div>
        </div>
      <div class="chart-tools" role="group" aria-label="Chart tools">
        <button id="chart-pan" disabled class="chart-tool is-active" type="button" aria-pressed="true" title="Drag to move along the time axis"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 13V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8c0 4-3 7-7 7h-1c-2 0-4-1-5-3l-4-6a2 2 0 0 1 3-2l2 2Z" /></svg>Pan</button>
        <button id="chart-box-zoom" disabled class="chart-tool" type="button" aria-pressed="false" title="Select a rectangle to zoom"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M10 7v6M7 10h6" /></svg>Box zoom</button>
        <span class="chart-tools-divider"></span>
        <button class="chart-tool" type="button" data-draw="free" disabled aria-pressed="false" title="Draw freehand"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20c2-6 6-2 8-7s4-7 8-9" /></svg>Draw</button>
        <button class="chart-tool" type="button" data-draw="line" disabled aria-pressed="false" title="Draw a straight line"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19 19 5" /></svg>Line</button>
        <button class="chart-tool" type="button" data-draw="rect" disabled aria-pressed="false" title="Draw a rectangle"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="1" /></svg>Box</button>
        <button class="chart-tool" type="button" data-draw="ellipse" disabled aria-pressed="false" title="Draw an oval"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="12" rx="9" ry="6" /></svg>Oval</button>
        <span class="chart-tools-divider"></span>
        <button id="chart-reset" disabled class="chart-tool" type="button" title="Show the full range"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2 8M4 4v6h6" /></svg>Reset zoom</button>
      </div>
      </div>
    </section>

    <div class="panel-resizer" data-side="left" role="separator" aria-orientation="vertical" aria-label="Dataset panel width" tabindex="0"></div>
    <div class="panel-resizer" data-side="right" role="separator" aria-orientation="vertical" aria-label="Chart settings width" tabindex="0"></div>
    <aside class="sidebar editor-sidebar">
      <div id="layout-editor" class="layout-editor empty-state">No file open.</div>
    </aside>
  </main>
  <footer class="kit-footer">
    <div class="kit-footer__inner"><span>${copyright()}</span></div>
  </footer>
  <div id="drop-overlay" class="drop-overlay" hidden>Drop the data folder</div>
  <dialog id="preset-dialog" class="preset-dialog kit-modal">
    <form id="preset-form" novalidate>
      <h2>New preset</h2>
      <label for="preset-name">Title</label>
      <span class="field-control"><input id="preset-name" maxlength="80" placeholder="Enter a title" /></span>
      <div class="dialog-actions">
        <button id="cancel-preset" class="kit-button kit-button--secondary kit-button--medium" type="button">Cancel</button>
        <button class="kit-button kit-button--primary kit-button--medium" type="submit">Save</button>
      </div>
    </form>
  </dialog>
  <dialog id="dataset-dialog" class="preset-dialog kit-modal">
    <form id="dataset-form" novalidate>
      <h2 id="dataset-dialog-title">Dataset settings</h2>
      <div id="dataset-fields">
      <label for="dataset-name">Title</label>
      <span class="field-control"><input id="dataset-name" maxlength="80" placeholder="Enter a title" /></span>
      <div class="dialog-field-label field-heading">
        <label for="dataset-file-type">File type</label>
        <span id="dataset-mixed" class="field-warning" hidden>(the folder has both CSV and Parquet files)</span>
      </div>
      <select id="dataset-file-type"><option value="csv">CSV</option><option value="parquet">Parquet</option></select>
      <label for="dataset-time-column" class="dialog-field-label">Time column</label>
      <div class="dataset-time-row">
        <span class="field-control"><select id="dataset-time-column" data-searchable><option value="" hidden>Choose column…</option></select></span>
        <button id="refresh-dataset-columns" class="kit-button kit-button--secondary kit-button--medium" type="button" title="Read the columns again" aria-label="Refresh columns">${icon("reset")}</button>
      </div>
      <p id="dataset-column-status" class="dataset-column-status" role="status"></p>
      </div>
      <p id="dataset-dialog-error" class="dialog-error" hidden></p>
      <div class="dialog-actions">
        <button id="remove-dataset" class="kit-button kit-button--danger-quiet kit-button--medium" type="button">Remove from list</button>
        <button id="cancel-dataset" class="kit-button kit-button--secondary kit-button--medium" type="button">Cancel</button>
        <button class="kit-button kit-button--primary kit-button--medium" type="submit" id="save-dataset">Save</button>
      </div>
    </form>
  </dialog>
`;
}
