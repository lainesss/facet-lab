import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSource } from "./load-source.mjs";

const { loadEntity, holdsTime } = await loadSource("data");
const { readColumns } = await loadSource("tabular-data");

const csv = (text) => new File([text], "a.csv");

test("only a date written year first counts as time", async () => {
  for (const value of ["Pump 3", "well-42", "1/15/2024", "Jan 15 2024", "5"])
    assert.equal(await holdsTime([csv(`t\n${value}\n`)], "t"), false, value);
  for (const value of ["2024-01-15", "2024/01/15 10:00", "2024-01-15T10:00Z"])
    assert.equal(await holdsTime([csv(`t\n${value}\n`)], "t"), true, value);
});

test("rows without a time are left out and the rest are ordered", async () => {
  const entity = {
    id: "a",
    file: csv("t,x\n2024-01-02,2\nunknown,9\n,8\n2024-01-01,1\n"),
  };
  const { rows } = await loadEntity(entity, { timeColumn: "t" }, ["x"]);
  assert.deepEqual(
    rows.map((row) => row.x),
    ["1", "2"],
  );
});

test("a quote inside an unquoted field is a character", async () => {
  const table = await readColumns(csv('a,b\n5" pipe,"x,y"\n6, "z"\n'), [
    "a",
    "b",
  ]);
  assert.deepEqual(table.values.get("a"), ['5" pipe', "6"]);
  assert.deepEqual(table.values.get("b"), ["x,y", " z"]);
});

test("Parquet times and dates without a zone read as the file has them", async () => {
  const bytes = readFileSync(
    new URL("fixtures/naive.parquet", import.meta.url),
  );
  const table = await readColumns(new File([bytes], "naive.parquet"), [
    "ts",
    "day",
  ]);
  assert.deepEqual(table.values.get("ts"), [
    "2025-01-01T10:00:00.000",
    "2025-01-02T11:30:00.000",
  ]);
  assert.deepEqual(table.values.get("day"), ["2025-01-01", "2025-01-02"]);
});

test("a column without a name is called by its place", async () => {
  const table = await readColumns(csv(",t,\n0,2024-01-01,5\n"), ["column 1"]);
  assert.deepEqual(
    table.columns.map((column) => column.name),
    ["column 1", "t", "column 3"],
  );
  assert.deepEqual(table.values.get("column 1"), ["0"]);
  await assert.rejects(
    readColumns(csv(",column 1\n1,2\n"), []),
    /Duplicate column names/,
  );
});
