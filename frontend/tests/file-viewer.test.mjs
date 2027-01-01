import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { loadSource } from "./load-source.mjs";

const { renderAppShell } = await loadSource("app-shell");
const { readColumns, numericValue, ColumnClassifier } =
  await loadSource("tabular-data");

test("the screen offers a dataset list and a time column setting", () => {
  const window = new Window();
  const root = window.document.createElement("div");
  renderAppShell(root);
  assert.ok(root.querySelector("#dataset-select[data-add-label]"));
  assert.ok(root.querySelector("#dataset-time-column"));
  window.happyDOM.close();
});

test("CSV chart input preserves quoting, multiline fields, zero and missing values", async () => {
  const file = new File(
    [
      '\ufeffts,x,note\r\n2025-01-03,0,"hello,""world"""\r\n2025-01-01,NaN,"line\none"\r\n2025-01-02,,empty',
    ],
    "one.csv",
  );
  const table = await readColumns(file, ["ts", "x", "note"]);
  assert.equal(table.rows, 3);
  assert.deepEqual(Object.fromEntries(table.values), {
    ts: ["2025-01-03", "2025-01-01", "2025-01-02"],
    x: ["0", "NaN", ""],
    note: ['hello,"world"', "line\none", "empty"],
  });
  assert.deepEqual(numericValue("0"), { value: 0, missing: false });
  assert.deepEqual(numericValue("NaN"), { value: null, missing: true });
  assert.deepEqual(numericValue("Infinity"), { value: null, missing: false });
});

test("invalid CSV cannot contribute a partially rendered object", async () => {
  for (const content of ["x,x\n1,2", 'x\n1\n"unfinished', "x\n1,2"]) {
    await assert.rejects(readColumns(new File([content], "broken.csv"), ["x"]));
  }
});

test("chart selectors retain sparse numeric columns and find text ones", () => {
  const sparse = new ColumnClassifier();
  for (let i = 0; i < 2000; i++) sparse.add("");
  sparse.add("2.98");
  assert.equal(sparse.kind, "numeric");
  const category = new ColumnClassifier();
  category.add("idle");
  assert.equal(category.kind, "categorical");
});
