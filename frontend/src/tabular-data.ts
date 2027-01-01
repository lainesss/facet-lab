import {
  parquetMetadataAsync,
  parquetReadObjects,
  parquetSchema,
} from "hyparquet";
import { compressors } from "hyparquet-compressors";
import type { AsyncBuffer, FileMetaData, SchemaTree } from "hyparquet";

export type ColumnType = "numeric" | "categorical";

export interface TableColumn {
  name: string;
  kind: ColumnType;
  /** No value in the file is known to be plottable. */
  empty: boolean;
}

export interface TableColumns {
  columns: TableColumn[];
  rows: number;
  /** Cell text of the requested columns that the file has, in file order. */
  values: Map<string, string[]>;
}

/** Missing values stay missing; infinities and invalid values are not plotted. */
export function numericValue(value: string | null | undefined): {
  value: number | null;
  missing: boolean;
} {
  const text = value?.trim() ?? "";
  if (/^(?:nan|null|none|na|n\/a)?$/i.test(text))
    return { value: null, missing: true };
  const n = Number(text);
  return { value: Number.isFinite(n) ? n : null, missing: false };
}

/** Infer the type of a CSV column from every value, without a sample. */
export class ColumnClassifier {
  private numeric = false;
  private text = false;

  add(value: string | null | undefined): void {
    if (numericValue(value).missing) return;
    const text = (value ?? "").trim();
    if (!Number.isNaN(Number(text)) || /^[+-]?inf(?:inity)?$/i.test(text))
      this.numeric = true;
    else this.text = true;
  }
  get kind(): ColumnType {
    // Empty columns remain available until text proves them categorical.
    return this.numeric || !this.text ? "numeric" : "categorical";
  }
}

function parquetColumnTypes(
  metadata: FileMetaData,
  columns: SchemaTree[],
): Record<string, ColumnType> {
  const categories = new Set<string>();
  const pandas = metadata.key_value_metadata?.find(
    (entry) => entry.key === "pandas",
  )?.value;
  if (pandas) {
    try {
      const parsed: unknown = JSON.parse(pandas);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "columns" in parsed &&
        Array.isArray(parsed.columns)
      ) {
        for (const column of parsed.columns as unknown[]) {
          if (
            typeof column === "object" &&
            column !== null &&
            "pandas_type" in column &&
            "field_name" in column &&
            column.pandas_type === "categorical" &&
            typeof column.field_name === "string"
          )
            categories.add(column.field_name);
        }
      }
    } catch {
      /* Optional pandas metadata does not affect reading the Parquet schema. */
    }
  }
  return Object.fromEntries(
    columns.map((node) => {
      const element = node.element;
      const logical = element.logical_type?.type;
      const converted = element.converted_type;
      const numberType = logical
        ? ["INTEGER", "DECIMAL", "FLOAT16"].includes(logical)
        : converted === "DECIMAL" ||
          ((converted === undefined || /^(?:U?INT)_\d+$/.test(converted)) &&
            ["INT32", "INT64", "FLOAT", "DOUBLE"].includes(element.type ?? ""));
      const numeric =
        !categories.has(element.name) && !node.children.length && numberType;
      return [element.name, numeric ? "numeric" : "categorical"];
    }),
  );
}

/** RFC-style quoted CSV fields, fed in chunks of any size. */
class CsvParser {
  private row: string[] = [];
  private value = "";
  private quoted = false;
  private quoteSeen = false;
  private skipLineFeed = false;

  constructor(private readonly record: (row: string[]) => void) {}

  push(text: string): void {
    for (const c of text) {
      if (this.quoteSeen) {
        this.quoteSeen = false;
        if (c === '"') {
          this.value += '"';
          continue;
        }
        this.quoted = false;
      }
      if (this.skipLineFeed) {
        this.skipLineFeed = false;
        if (c === "\n") continue;
      }
      // A quote inside an unquoted field is a character, such as an inch mark.
      if (c === '"' && (this.quoted || !this.value.trim())) {
        if (this.quoted) this.quoteSeen = true;
        else this.quoted = true;
      } else if (this.quoted) {
        this.value += c;
      } else if (c === ",") {
        this.row.push(this.value);
        this.value = "";
      } else if (c === "\n" || c === "\r") {
        this.skipLineFeed = c === "\r";
        this.flush();
      } else this.value += c;
    }
  }

  end(): void {
    if (this.quoteSeen) this.quoted = false;
    if (this.quoted) throw new Error("Unclosed quote in CSV");
    this.flush();
  }

  private flush(): void {
    this.row.push(this.value);
    const row = this.row;
    this.row = [];
    this.value = "";
    if (row.some((value) => value.trim().length)) this.record(row);
  }
}

/** Stream a CSV file so its whole text never has to be held at once. */
async function scanCsv(
  file: File,
  record: (row: string[]) => void,
  done: () => boolean = () => false,
): Promise<void> {
  const parser = new CsvParser(record);
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    parser.push(decoder.decode(chunk.value, { stream: true }));
    if (done()) {
      await reader.cancel();
      return;
    }
  }
  parser.push(decoder.decode());
  parser.end();
}

function csvHeader(record: string[]): string[] {
  // A column without a name, such as a saved index, is called by its place.
  const header = record.map((name, i) => name.trim() || `column ${i + 1}`);
  if (new Set(header).size !== header.length)
    throw new Error("Duplicate column names");
  return header;
}

async function readCsv(file: File, wanted: string[]): Promise<TableColumns> {
  const header: string[] = [];
  let rows = 0;
  let classifiers: ColumnClassifier[] = [];
  let present: boolean[] = [];
  let selected: { index: number; cells: string[] }[] = [];
  const values = new Map<string, string[]>();
  await scanCsv(file, (record) => {
    if (!header.length) {
      header.push(...csvHeader(record));
      classifiers = header.map(() => new ColumnClassifier());
      present = header.map(() => false);
      for (const name of new Set(wanted)) {
        const index = header.indexOf(name);
        if (index < 0) continue;
        const cells: string[] = [];
        values.set(name, cells);
        selected.push({ index, cells });
      }
      return;
    }
    if (record.length > header.length)
      throw new Error("Row has more fields than the header");
    rows++;
    for (let i = 0; i < header.length; i++) {
      classifiers[i].add(record[i]);
      present[i] ||= numericValue(record[i]).value !== null;
    }
    for (const { index, cells } of selected) cells.push(record[index] ?? "");
  });
  selected = [];
  return {
    rows,
    values,
    columns: header.map((name, i) => ({
      name,
      kind: classifiers[i].kind,
      empty: !present[i],
    })),
  };
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object")
    return JSON.stringify(value, (_key, item: unknown) =>
      typeof item === "bigint" ? item.toString() : item,
    );
  return typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    typeof value === "symbol"
    ? String(value)
    : "";
}

/**
 * The reader gives every time as a moment in UTC. A date, and a time stored
 * without a zone, are written back without one, to read as the file has them.
 */
function wallClock(
  element: SchemaTree["element"],
): (value: unknown) => unknown {
  const date =
    element.converted_type === "DATE" || element.logical_type?.type === "DATE";
  const local =
    element.logical_type?.type === "TIMESTAMP" &&
    !element.logical_type.isAdjustedToUTC;
  if (!date && !local) return (value) => value;
  return (value) =>
    value instanceof Date && Number.isFinite(value.getTime())
      ? value.toISOString().slice(0, date ? 10 : -1)
      : value;
}

/** Let the Parquet reader fetch only the byte ranges it needs. */
function parquetBuffer(file: File): AsyncBuffer {
  return {
    byteLength: file.size,
    slice: (start, end) => file.slice(start, end).arrayBuffer(),
  };
}

function allNull(metadata: FileMetaData, name: string): boolean {
  return metadata.row_groups.every((group) =>
    group.columns.some((chunk) => {
      const column = chunk.meta_data;
      return (
        column?.path_in_schema[0] === name &&
        column.statistics?.null_count !== undefined &&
        column.statistics.null_count === column.num_values
      );
    }),
  );
}

async function readParquet(
  file: File,
  wanted: string[],
): Promise<TableColumns> {
  const buffer = parquetBuffer(file);
  const metadata = await parquetMetadataAsync(buffer);
  const schema = parquetSchema(metadata).children;
  const header = schema.map((node) => node.element.name);
  const types = parquetColumnTypes(metadata, schema);
  const names = [...new Set(wanted)].filter((name) => header.includes(name));
  const rows = Number(metadata.num_rows);
  const records =
    names.length && rows
      ? await parquetReadObjects({
          file: buffer,
          metadata,
          columns: names,
          compressors,
        })
      : [];
  return {
    rows,
    values: new Map(
      names.map((name) => {
        const read = wallClock(schema[header.indexOf(name)].element);
        return [name, records.map((row) => cell(read(row[name])))];
      }),
    ),
    columns: header.map((name) => ({
      name,
      kind: types[name],
      empty: allNull(metadata, name),
    })),
  };
}

/** Say which file of the dataset could not be read. */
async function named<T>(file: File, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${file.name}: ${reason}`, { cause: error });
  }
}

/** Read the column names without loading observations. */
export function readHeader(file: File): Promise<string[]> {
  return named(file, () => scanHeader(file));
}

async function scanHeader(file: File): Promise<string[]> {
  if (/\.parquet$/i.test(file.name)) {
    const metadata = await parquetMetadataAsync(parquetBuffer(file));
    return parquetSchema(metadata).children.map((node) => node.element.name);
  }
  const header: string[] = [];
  await scanCsv(
    file,
    (record) => {
      if (!header.length) header.push(...csvHeader(record));
    },
    () => header.length > 0,
  );
  return header;
}

/** Describe every column and load the cells of the requested ones only. */
export async function readColumns(
  file: File,
  wanted: string[],
): Promise<TableColumns> {
  if (/\.csv$/i.test(file.name))
    return named(file, () => readCsv(file, wanted));
  if (/\.parquet$/i.test(file.name))
    return named(file, () => readParquet(file, wanted));
  throw new Error(`Unsupported file format: ${file.name}`);
}
