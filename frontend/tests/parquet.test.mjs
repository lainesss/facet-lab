import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSource } from "./load-source.mjs";
const { loadEntity, entitiesFromFiles } = await loadSource("data");
const { readColumns } = await loadSource("tabular-data");
const parquet = (name) =>
  new File(
    [readFileSync(new URL(`fixtures/${name}.parquet`, import.meta.url))],
    name + ".parquet",
  );

for (const codec of ["snappy", "zstd", "gzip"])
  test(`Parquet ${codec}: chart values, gaps and timestamps match CSV`, async () => {
    const csv = new File(
      [
        "well_id,ts,x\na,2025-01-03T00:00:00Z,3\na,2025-01-01T00:00:00Z,1\na,2025-01-02T00:00:00Z,",
      ],
      "equivalent.csv",
    );
    const load = (file, columns) =>
      loadEntity(
        entitiesFromFiles([{ path: file.name, file }])[0],
        { timeColumn: "ts" },
        columns,
      );
    const entity = await load(parquet(codec), ["x", "nested"]);
    const expected = await load(csv, ["x"]);
    assert.equal(entity.timeColumn, "ts");
    assert.deepEqual(
      entity.rows.map((row) => [Date.parse(row.ts), row.x]),
      expected.rows.map((row) => [Date.parse(row.ts), row.x]),
    );
    assert.deepEqual(
      entity.rows.map((row) => row.x),
      ["1", null, "3"],
    );
    assert.deepEqual(JSON.parse(entity.rows[0].nested), {
      pressure: 2.5,
      status: "ok",
    });
  });

test("empty Parquet retains its schema and displays a clear empty-file error", async () => {
  const file = parquet("empty"),
    table = await readColumns(file, ["ts"]);
  assert.deepEqual(
    table.columns.map((column) => column.name),
    ["well_id", "ts", "x", "nested"],
  );
  assert.equal(table.rows, 0);
  await assert.rejects(
    loadEntity(
      { id: "empty", file },
      {
        timeColumn: "ts",
      },
    ),
    /empty/,
  );
});

test("broken Parquet rejects without returning partial chart data", async () => {
  await assert.rejects(
    readColumns(new File(["broken"], "broken.parquet"), ["ts"]),
  );
});

test("a broken file is named in the error", async () => {
  for (const name of ["broken.parquet", "broken.csv"])
    await assert.rejects(
      readColumns(new File(['a,"b'], name), ["a"]),
      (error) => error.message.startsWith(`${name}: `),
    );
});
