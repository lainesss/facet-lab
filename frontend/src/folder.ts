/** Read a data folder chosen or dropped by the user, and keep its settings file. */
import { NOTES_FILE } from "./notes/model";

export const CONFIG_FILE = "facet-lab.json";

export interface SourceFile {
  /** Path relative to the folder, with forward slashes. */
  path: string;
  file: File;
}

export type SaveResult = "saved" | "downloaded";

export interface Folder {
  name: string;
  /** Present when the browser can reopen and write the folder. */
  handle?: DirectoryHandle;
  list(): Promise<SourceFile[]>;
  /** A settings file in the root of the folder. */
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<SaveResult>;
}

interface Permission {
  mode: "read" | "readwrite";
}

/** The part of the File System Access API this app uses. */
export interface DirectoryHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterable<DirectoryHandle | FileHandle>;
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileHandle>;
  isSameEntry(other: DirectoryHandle): Promise<boolean>;
  queryPermission(permission: Permission): Promise<PermissionState>;
  requestPermission(permission: Permission): Promise<PermissionState>;
}

interface FileHandle {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string): Promise<void>;
    close(): Promise<void>;
  }>;
}

type PickerWindow = Window & {
  showDirectoryPicker?: () => Promise<DirectoryHandle>;
};

export function handleFolder(handle: DirectoryHandle): Folder {
  return {
    name: handle.name,
    handle,
    list: () => walk(handle, ""),
    async read(name) {
      try {
        const file = await handle.getFileHandle(name);
        return await (await file.getFile()).text();
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError")
          return null;
        throw error;
      }
    },
    async write(name, text) {
      // Asked first: the browser only shows the prompt right after a click.
      const permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") return download(name, text);
      const file = await handle.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
      return "saved";
    },
  };
}

/**
 * Write a settings file of the folder, one write at a time. A file that someone
 * replaced since it was read is left alone.
 */
export function guardedWriter(
  folder: Folder,
  name: string,
  seen: string | null,
): (text: string) => Promise<SaveResult> {
  let last: Promise<unknown> = Promise.resolve();
  return (text) => {
    const written = last.then(async () => {
      if ((await folder.read(name)) !== seen)
        throw new Error(
          `${name} was changed in the folder. Reload the page to use it.`,
        );
      const result = await folder.write(name, text);
      // A download leaves the folder as it was, unless it is only a copy here.
      seen = result === "saved" ? text : await folder.read(name);
      return result;
    });
    last = written.catch(() => undefined);
    return written;
  };
}

/** A folder the browser lets us read once; settings leave it as a download. */
export function listedFolder(name: string, files: SourceFile[]): Folder {
  const written = new Map<string, string>();
  return {
    name,
    list: () => Promise.resolve(files.filter((item) => !isSettings(item))),
    async read(wanted) {
      const file = files.find((item) => item.path === wanted)?.file;
      return written.get(wanted) ?? (await file?.text()) ?? null;
    },
    write(wanted, text) {
      written.set(wanted, text);
      return Promise.resolve(download(wanted, text));
    },
  };
}

export async function pickFolder(
  input: HTMLInputElement,
): Promise<Folder | null> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (picker) {
    try {
      return handleFolder(await picker.call(window));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return null;
      throw error;
    }
  }
  return new Promise((resolve) => {
    input.value = "";
    input.onchange = () => {
      resolve(folderFromInput(input.files));
    };
    input.click();
  });
}

export function folderFromInput(list: FileList | null): Folder | null {
  const files = Array.from(list ?? []);
  if (!files.length) return null;
  const name = files[0].webkitRelativePath.split("/")[0];
  return listedFolder(
    name,
    files.map((file) => ({
      path: file.webkitRelativePath.slice(name.length + 1),
      file,
    })),
  );
}

/** Must be called inside the drop event: the items expire when it returns. */
export function folderFromDrop(transfer: DataTransfer): Promise<Folder | null> {
  const item = Array.from(transfer.items).find((item) => item.kind === "file");
  if (!item) return Promise.resolve(null);
  const modern = item as DataTransferItem & {
    getAsFileSystemHandle?: () => Promise<DirectoryHandle | FileHandle | null>;
  };
  const entry = item.webkitGetAsEntry();
  const handle = modern.getAsFileSystemHandle?.();
  return (async () => {
    const opened = await handle;
    if (opened?.kind === "directory") return handleFolder(opened);
    if (!entry?.isDirectory) return null;
    return listedFolder(
      entry.name,
      await walkEntry(entry as FileSystemDirectoryEntry, ""),
    );
  })();
}

async function walk(
  folder: DirectoryHandle,
  prefix: string,
): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for await (const child of folder.values()) {
    const path = prefix + child.name;
    if (child.kind === "directory")
      files.push(...(await walk(child, `${path}/`)));
    else if (/\.(csv|parquet)$/i.test(path))
      files.push({ path, file: await child.getFile() });
  }
  return files;
}

async function walkEntry(
  folder: FileSystemDirectoryEntry,
  prefix: string,
): Promise<SourceFile[]> {
  const reader = folder.createReader();
  const files: SourceFile[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch.length) return files;
    for (const child of batch) {
      const path = prefix + child.name;
      if (child.isDirectory)
        files.push(
          ...(await walkEntry(child as FileSystemDirectoryEntry, `${path}/`)),
        );
      else
        files.push({
          path,
          file: await new Promise<File>((resolve, reject) => {
            (child as FileSystemFileEntry).file(resolve, reject);
          }),
        });
    }
  }
}

function isSettings(item: SourceFile): boolean {
  return item.path === CONFIG_FILE || item.path === NOTES_FILE;
}

function download(name: string, text: string): SaveResult {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return "downloaded";
}
