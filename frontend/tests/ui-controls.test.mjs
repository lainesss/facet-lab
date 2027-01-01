import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { loadSource } from "./load-source.mjs";
const { installSelectMenus } = await loadSource("ui/select-menu");
const { installPanelResizers } = await loadSource("ui/panel-resizer");
const { confirmAction } = await loadSource("ui/confirm");
const { ChartInspector } = await loadSource("inspector/controller");
const { newPanel, newSeries } = await loadSource("data");

async function dom(run) {
  const window = new Window({ url: "http://localhost/" });
  const names = [
    "window",
    "document",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLSelectElement",
    "Element",
    "Node",
    "MutationObserver",
    "Event",
    "CustomEvent",
    "MouseEvent",
    "KeyboardEvent",
  ];
  const previous = new Map(names.map((name) => [name, globalThis[name]]));
  for (const name of names)
    globalThis[name] = name === "window" ? window : window[name];
  // Happy DOM does not paint the native top layer. Keep its open/close contract for DOM tests.
  window.HTMLElement.prototype.showPopover = function () {
    this.setAttribute("data-open", "");
  };
  window.HTMLElement.prototype.hidePopover = function () {
    this.removeAttribute("data-open");
  };
  try {
    await run(window.document, window);
  } finally {
    await window.happyDOM.close();
    for (const [name, value] of previous) globalThis[name] = value;
  }
}
const flush = async () => {
  for (let i = 0; i < 4; i++)
    await new Promise((resolve) => setTimeout(resolve, 0));
};

test("searchable dropdown selects a filtered category, emits a native change and closes with Escape", () =>
  dom(async (document, window) => {
    document.body.innerHTML =
      '<select data-searchable aria-label="Category column"><option value="motor">motor_name</option><option value="pump">esp_name</option></select>';
    const native = document.querySelector("select");
    let changed = 0;
    native.addEventListener("change", () => changed++);
    installSelectMenus(document.body);
    const trigger = document.querySelector('[role="combobox"]');
    trigger.click();
    const popup = document.querySelector(".ui-select-popover");
    assert.equal(trigger.getAttribute("aria-expanded"), "true");
    const search = popup.querySelector("input");
    assert.equal(search.hidden, false);
    search.value = "ESP";
    search.dispatchEvent(new window.Event("input"));
    const matching = Array.from(
      popup.querySelectorAll('[role="option"]'),
    ).filter((option) => !option.hidden);
    assert.equal(matching.length, 1);
    matching[0].click();
    assert.equal(native.value, "pump");
    assert.equal(changed, 1);
    assert.equal(trigger.getAttribute("aria-expanded"), "false");
    assert.equal(trigger.querySelector("span").textContent, "esp_name");
    trigger.click();
    popup.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    assert.equal(trigger.getAttribute("aria-expanded"), "false");
    assert.equal(document.activeElement, trigger);
  }));

test("dropdown keyboard navigation, disabled state and regenerated options remain synchronized", () =>
  dom(async (document, window) => {
    document.body.innerHTML =
      '<div id="controls"><select aria-label="Axis"><option value="left">Left</option><option value="right">Right</option></select></div>';
    installSelectMenus(document.body);
    const native = document.querySelector("select"),
      trigger = document.querySelector('[role="combobox"]');
    trigger.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    const options = Array.from(document.querySelectorAll('[role="option"]'));
    assert.equal(document.activeElement, options[0]);
    options[0].dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    assert.equal(document.activeElement, options[1]);
    options[1].click();
    native.disabled = true;
    await flush();
    assert.equal(trigger.disabled, true);
    document.querySelector("#controls").innerHTML =
      '<select aria-label="Axis"><option value="new">New option</option></select>';
    await flush();
    assert.equal(document.querySelectorAll(".ui-select-popover").length, 1);
    assert.equal(
      document.querySelector('[role="combobox"] span').textContent,
      "New option",
    );
  }));

test("inspector edits the layout, keeps collapsed sections and reuses color/search controls", () =>
  dom(async (document, window) => {
    document.body.innerHTML = '<div id="editor"></div>';
    const root = document.querySelector("#editor"),
      panel = { ...newPanel(), series: [newSeries("pressure")] };
    const layout = { panels: [panel], categoryMarkers: [] };
    const data = {
      rows: [{ pressure: "4", motor_name: "A" }],
      columns: [
        { name: "pressure", kind: "numeric" },
        { name: "motor_name", kind: "categorical" },
      ],
    };
    let changed = 0;
    const inspector = new ChartInspector(root, {
      data: () => data,
      layout: () => layout,
      changed: () => {
        changed++;
        inspector.render(data, layout);
      },
    });
    inspector.render(data, layout);
    installSelectMenus(document.body);
    assert.equal(
      root.querySelector(".panel-caption strong").textContent,
      "pressure",
    );
    assert.ok(root.querySelector("#new-marker-column[data-searchable]"));
    const added = root.querySelector("#new-marker-column");
    added.value = "motor_name";
    added.dispatchEvent(new window.Event("change", { bubbles: true }));
    await flush();
    assert.equal(layout.categoryMarkers.length, 1);
    assert.equal(root.querySelectorAll(".color-well").length, 2);
    const appearance = root.querySelector(".signal-appearance");
    appearance.open = true;
    root.querySelector(".marker-group").open = false;
    const height = root.querySelector('[data-field="panel-height"]');
    height.value = "2";
    height.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(panel.height, 2);
    assert.equal(root.querySelector(".signal-appearance").open, true);
    assert.equal(root.querySelector(".marker-group").open, false);
    const label = root.querySelector('[data-field="marker-label"]');
    label.focus();
    label.value = "Motor";
    label.setSelectionRange(2, 2);
    label.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(layout.categoryMarkers[0].label, "Motor");
    assert.equal(
      document.activeElement,
      root.querySelector('[data-field="marker-label"]'),
    );
    assert.equal(document.activeElement.selectionStart, 2);
    root.querySelector(".panel-card").open = false;
    panel.title = "Intake pressure";
    inspector.render(data, layout);
    assert.equal(root.querySelector(".panel-card").open, false);
    assert.equal(
      root.querySelector(".panel-caption strong").textContent,
      "Intake pressure",
    );
    assert.equal(root.querySelector(".panel-subtitle").textContent, "pressure");
    root.querySelector('[data-action="remove-marker"]').click();
    assert.equal(layout.categoryMarkers.length, 0);
    assert.ok(changed >= 4);
  }));

test("a list with its own actions adds, and configures an option without choosing it", () =>
  dom(async (document) => {
    document.body.innerHTML =
      '<select aria-label="Dataset" data-add-label="Add" data-settings-label="Settings"><option value="">Select…</option><option value="a">Pumps</option><option value="b">Wells</option></select>';
    installSelectMenus(document.body);
    const select = document.querySelector("select");
    const events = [];
    select.addEventListener("menu-add", () => events.push("add"));
    select.addEventListener("menu-settings", (event) =>
      events.push(event.detail),
    );
    select.addEventListener("change", () => events.push("change"));
    const open = () => document.querySelector('[role="combobox"]').click();
    open();
    assert.deepEqual(
      [...document.querySelectorAll(".ui-select-option")].map(
        (option) => option.textContent,
      ),
      ["Pumps", "Wells"],
    );
    document.querySelectorAll(".ui-select-settings")[1].click();
    open();
    document.querySelector(".ui-select-add").click();
    assert.deepEqual(events, ["b", "add"]);
    assert.equal(select.value, "");
  }));

test("side panels resize by keyboard and drag within limits, and remember it", () =>
  dom(async (document, window) => {
    const store = new Map();
    const previous = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    };
    try {
      window.happyDOM.setViewport({ width: 1600 });
      const markup =
        '<main><div class="panel-resizer" data-side="left" tabindex="0"></div><div class="panel-resizer" data-side="right" tabindex="0"></div></main>';
      const install = () => {
        document.body.innerHTML = markup;
        const main = document.querySelector("main");
        installPanelResizers(main);
        return [main, ...main.children];
      };
      let [main, left, right] = install();
      const press = (handle, key) =>
        handle.dispatchEvent(
          new window.KeyboardEvent("keydown", { key, bubbles: true }),
        );
      assert.equal(left.getAttribute("aria-valuenow"), "220");
      press(left, "ArrowRight");
      assert.equal(main.style.getPropertyValue("--left-width"), "236px");
      press(right, "ArrowLeft");
      assert.equal(right.getAttribute("aria-valuenow"), "296");
      press(left, "Home");
      press(left, "ArrowLeft");
      assert.equal(left.getAttribute("aria-valuenow"), "180");
      press(left, "End");
      assert.equal(left.getAttribute("aria-valuenow"), "420");

      right.setPointerCapture = () => {};
      main.getBoundingClientRect = () => ({ left: 0, right: 1600 });
      for (const [type, x] of [
        ["pointerdown", 1300],
        ["pointermove", 1200],
        ["pointerup", 1200],
      ])
        right.dispatchEvent(
          new window.PointerEvent(type, {
            button: 0,
            pointerId: 1,
            clientX: x,
          }),
        );
      assert.equal(right.getAttribute("aria-valuenow"), "400");

      [main, left, right] = install();
      assert.equal(left.getAttribute("aria-valuenow"), "420");
      assert.equal(right.getAttribute("aria-valuenow"), "400");
      right.dispatchEvent(new window.MouseEvent("dblclick"));
      assert.equal(right.getAttribute("aria-valuenow"), "280");
    } finally {
      globalThis.localStorage = previous;
    }
  }));

test("a destructive question uses the app's dialog and defaults to Cancel", () =>
  dom(async (document) => {
    const ask = () =>
      confirmAction({
        title: "Remove dataset",
        message: "Files stay <here>",
        confirmLabel: "Remove",
      });
    let answer = ask();
    const dialog = document.querySelector("dialog");
    assert.equal(dialog.getAttribute("role"), "alertdialog");
    assert.equal(dialog.querySelector("p").textContent, "Files stay <here>");
    assert.equal(document.activeElement.textContent, "Cancel");
    dialog.querySelector('[data-answer="yes"]').click();
    assert.equal(await answer, true);
    assert.equal(document.querySelector("dialog"), null);
    answer = ask();
    document.querySelector('[data-answer="no"]').click();
    assert.equal(await answer, false);
  }));

test("an open list is exactly as wide as its field", () =>
  dom(async (document) => {
    document.body.innerHTML =
      '<select aria-label="Axis"><option value="l">Left</option></select>';
    installSelectMenus(document.body);
    const trigger = document.querySelector('[role="combobox"]');
    trigger.getBoundingClientRect = () => ({
      width: 105,
      left: 40,
      top: 10,
      bottom: 40,
    });
    trigger.click();
    assert.equal(
      document.querySelector(".ui-select-popover").style.width,
      "105px",
    );
  }));
