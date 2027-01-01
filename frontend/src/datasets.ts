/** Remember data folders in this browser; their settings stay inside the folder. */
import { emptyConfig, parseConfig } from "./config";
import type { DatasetFileType, FolderConfig } from "./config";
import { CONFIG_FILE, guardedWriter, handleFolder } from "./folder";
import type { DirectoryHandle, Folder, SaveResult, SourceFile } from "./folder";
import { NOTES_FILE, parseNotes, serializeNotes } from "./notes/model";
import type { Notes } from "./notes/model";
import { readHeader } from "./tabular-data";

export type { DatasetFileType } from "./config";

export interface DatasetRecord {
  id: string;
  name: string;
  folderName: string;
  fileType?: DatasetFileType;
  timeColumn?: string;
  /** Absent for a folder that lasts only until the page is closed. */
  handle?: DirectoryHandle;
}

export interface OpenDataset {
  record: DatasetRecord;
  config: FolderConfig;
  /** Files of the selected type. */
  files: SourceFile[];
  /** The folder holds both types, so the files of one of them are not shown. */
  mixed: boolean;
  /** Why the folder's settings file was ignored. It is then never overwritten. */
  configError: string | null;
  save(): Promise<SaveResult>;
  notes: Notes;
  /** Why the notes file was ignored. It is then never overwritten. */
  notesError: string | null;
  /** The browser can write into the folder, so notes need no download. */
  writable: boolean;
  saveNotes(): Promise<SaveResult>;
}

const DATABASE_NAME = "facet-lab";
const STORE = "folders";
interface Entry {
  record: DatasetRecord;
  folder: Folder;
  /** Added but not saved yet: neither listed nor remembered. */
  draft?: boolean;
}
const session = new Map<string, Entry>();

export async function listDatasets(): Promise<DatasetRecord[]> {
  const stored = await transaction("readonly", (store) => store.getAll());
  const records = new Map(
    (stored as DatasetRecord[]).map((record) => [record.id, record]),
  );
  for (const { record, draft } of session.values())
    if (!draft) records.set(record.id, record);
  return [...records.values()].sort((left, right) =>
    left.name.localeCompare(right.name, "en"),
  );
}

/** Take a folder in, reusing the entry of one added before. A new one is a draft. */
export async function addFolder(folder: Folder): Promise<string> {
  let id: string | undefined;
  for (const record of await listDatasets()) {
    if (
      folder.handle &&
      record.handle &&
      (await folder.handle.isSameEntry(record.handle))
    )
      id = record.id;
    else if (
      !folder.handle &&
      !record.handle &&
      record.folderName === folder.name
    )
      id = record.id;
  }
  const draft = id === undefined;
  id ??= crypto.randomUUID();
  const record: DatasetRecord = {
    id,
    name: folder.name,
    folderName: folder.name,
    handle: folder.handle,
  };
  session.set(id, { record, folder, draft });
  if (!draft) await remember(record);
  return id;
}

export function isDraft(id: string): boolean {
  return session.get(id)?.draft === true;
}

/** List and remember a draft under the settings just saved into its folder. */
export async function keepDataset(id: string): Promise<void> {
  const entry = session.get(id);
  if (!entry?.draft) return;
  entry.draft = false;
  await openDataset(id);
}

export function discardDraft(id: string): void {
  if (isDraft(id)) session.delete(id);
}

export async function openDataset(id: string): Promise<OpenDataset> {
  const folder = await access(id);
  const all = await folder.list();
  let config = emptyConfig();
  let configError: string | null = null;
  let text: string | null = null;
  try {
    text = await folder.read(CONFIG_FILE);
    if (text !== null) config = parseConfig(text);
  } catch (error) {
    configError = `facet-lab.json was ignored: ${error instanceof Error ? error.message : "it could not be read."} Fix or delete the file to save settings.`;
  }
  const writeConfig = guardedWriter(folder, CONFIG_FILE, text);
  let notes: Notes = new Map();
  let notesError: string | null = null;
  let notesText: string | null = null;
  try {
    notesText = await folder.read(NOTES_FILE);
    if (notesText !== null) notes = parseNotes(notesText);
  } catch (error) {
    notesError = `${NOTES_FILE} was ignored: ${error instanceof Error ? error.message : "it could not be read."} Fix or delete the file to draw.`;
  }
  const writeNotes = guardedWriter(folder, NOTES_FILE, notesText);
  config.fileType ??= commonType(all);
  const files = ofType(all, config.fileType);
  const record: DatasetRecord = {
    id,
    name: config.name?.trim() ? config.name : folder.name,
    folderName: folder.name,
    fileType: config.fileType,
    timeColumn: config.timeColumn,
    handle: folder.handle,
  };
  const draft = isDraft(id);
  session.set(id, { record, folder, draft });
  if (!draft) await remember(record);
  return {
    record,
    config,
    files,
    mixed: ofType(all, "csv").length > 0 && ofType(all, "parquet").length > 0,
    configError,
    async save() {
      if (configError) throw new Error(configError);
      return writeConfig(`${JSON.stringify(config, null, 2)}\n`);
    },
    notes,
    notesError,
    writable: Boolean(folder.handle),
    async saveNotes() {
      if (notesError) throw new Error(notesError);
      return writeNotes(serializeNotes(notes));
    },
  };
}

export async function datasetFiles(
  id: string,
  fileType: DatasetFileType,
): Promise<File[]> {
  const all = await (await access(id)).list();
  return ofType(all, fileType).map(({ file }) => file);
}

/** Column names across the files of one type, for the settings dialog. */
export async function datasetColumns(
  id: string,
  fileType: DatasetFileType,
): Promise<{ columns: string[]; files: number; errors: string[] }> {
  const files = ofType(await (await access(id)).list(), fileType);
  const names = new Set<string>();
  const errors: string[] = [];
  for (const { file } of files) {
    try {
      for (const name of await readHeader(file)) names.add(name);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { columns: [...names].sort(), files: files.length, errors };
}

export async function deleteDataset(id: string): Promise<void> {
  session.delete(id);
  await transaction("readwrite", (store) => store.delete(id));
}

async function access(id: string): Promise<Folder> {
  const current = session.get(id);
  const handle =
    current?.record.handle ??
    (
      (await transaction("readonly", (store) => store.get(id))) as
        DatasetRecord | undefined
    )?.handle;
  if (!handle) {
    if (current) return current.folder;
    throw new Error("This folder is no longer available. Drop it here again.");
  }
  if ((await handle.queryPermission({ mode: "read" })) !== "granted") {
    let state: PermissionState = "prompt";
    try {
      state = await handle.requestPermission({ mode: "read" });
    } catch {
      /* Without a click the browser refuses to ask. */
    }
    if (state !== "granted")
      throw new Error("Press Open folder to allow access to this folder.");
  }
  return current?.folder ?? handleFolder(handle);
}

async function remember(record: DatasetRecord): Promise<void> {
  // A folder without a handle cannot be reopened, so it is not stored.
  if (record.handle)
    await transaction("readwrite", (store) => store.put(record));
}

function ofType(files: SourceFile[], type: DatasetFileType): SourceFile[] {
  return files.filter(({ path }) => path.toLowerCase().endsWith(`.${type}`));
}

function commonType(files: SourceFile[]): DatasetFileType {
  return ofType(files, "parquet").length > ofType(files, "csv").length
    ? "parquet"
    : "csv";
}

async function transaction(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<unknown> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE_NAME, 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(STORE, { keyPath: "id" });
    };
    opening.onsuccess = () => {
      resolve(opening.result);
    };
    opening.onerror = () => {
      reject(opening.error ?? new Error("Could not open dataset storage."));
    };
  });
  try {
    return await new Promise((resolve, reject) => {
      const operation = run(
        database.transaction(STORE, mode).objectStore(STORE),
      );
      operation.onsuccess = () => {
        resolve(operation.result);
      };
      operation.onerror = () => {
        reject(operation.error ?? new Error("Dataset storage request failed."));
      };
    });
  } finally {
    database.close();
  }
}
