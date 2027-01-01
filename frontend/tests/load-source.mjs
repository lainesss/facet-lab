import {
  readFileSync,
  readdirSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import { after } from "node:test";
import ts from "typescript";

const sourceDir = fileURLToPath(new URL("../src/", import.meta.url));
const compiledDir = mkdtempSync(
  fileURLToPath(new URL(".compiled-", import.meta.url)),
);
for (const name of readdirSync(sourceDir, { recursive: true }).filter((name) =>
  name.endsWith(".ts"),
)) {
  const source = readFileSync(join(sourceDir, name), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
  const output = join(compiledDir, name.replace(/\.ts$/, ".js"));
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(
    output,
    compiled.replace(/(from\s*["'])(\.\.?\/[^"']+)(["'])/g, "$1$2.js$3"),
  );
}
after(() => rmSync(compiledDir, { recursive: true, force: true }));
export const loadSource = (name) =>
  import(pathToFileURL(join(compiledDir, name + ".js")).href);
