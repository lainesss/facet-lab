import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./load-source.mjs";

const {
  addFolder,
  openDataset,
  listDatasets,
  deleteDataset,
  datasetColumns,
  keepDataset,
} = await loadSource("datasets");

const csv = (name, header) => ({
  path: name,
  file: new File([`${header}\n2025-01-01,1`], name),
});

function folder(name, files, config = null) {
  const written = [];
  return {
    name,
    written,
    list: async () => files,
    read: async (file) => (file === "facet-lab.json" ? config : null),
    write: async (file, text) => {
      written.push(text);
      return "saved";
    },
  };
}

test("a new folder gets its file type; the time column is left to the person", async () => {
  const source = folder("wells", [
    csv("a.csv", "event_time,x"),
    csv("b.csv", "event_time,y"),
  ]);
  const id = await addFolder(source);
  const opened = await openDataset(id);
  assert.equal(opened.record.fileType, "csv");
  assert.equal(opened.record.timeColumn, undefined);
  assert.equal(opened.configError, null);
  opened.config.timeColumn = "event_time";
  assert.equal(await opened.save(), "saved");
  assert.equal(JSON.parse(source.written[0]).timeColumn, "event_time");
  // Listed only once its settings are saved.
  await keepDataset(id);
  assert.deepEqual(await datasetColumns(id, "csv"), {
    columns: ["event_time", "x", "y"],
    files: 2,
    errors: [],
  });
  assert.equal(await addFolder(folder("wells", [])), id);
  await deleteDataset(id);
  assert.deepEqual(await listDatasets(), []);
});

test("an unreadable settings file is reported and never overwritten", async () => {
  const source = folder("bad", [csv("a.csv", "ts,x")], "{oops");
  const opened = await openDataset(await addFolder(source));
  assert.match(opened.configError, /facet-lab\.json was ignored/);
  await assert.rejects(opened.save(), /was ignored/);
  assert.deepEqual(source.written, []);
});

test("a file with an unreadable header is named", async () => {
  const id = await addFolder(folder("damaged", [csv("bad.parquet", "x")]));
  const { errors } = await datasetColumns(id, "parquet");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^bad\.parquet: /);
});
