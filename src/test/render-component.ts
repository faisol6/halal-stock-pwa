import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import ts from "typescript";

// Render actual TSX components without adding a browser or a test-only UI library.
export function loadComponent<T>(url: URL): T {
  const cache = new Map<string, { exports: unknown }>();
  const load = (filename: string): unknown => {
    const saved = cache.get(filename);
    if (saved) return saved.exports;
    const record = { exports: {} as unknown };
    cache.set(filename, record);
    const nativeRequire = createRequire(filename);
    const localRequire = (specifier: string) => {
      if (!specifier.startsWith(".")) return nativeRequire(specifier);
      const base = resolve(dirname(filename), specifier);
      const target = [base, base + ".tsx", base + ".ts"].find(existsSync);
      if (!target) throw new Error("Cannot resolve " + specifier);
      return /\.tsx?$/.test(target) ? load(target) : nativeRequire(target);
    };
    const output = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const execute = runInThisContext(`(function(require,module,exports){${output}\n})`, { filename });
    execute(localRequire, record, record.exports);
    return record.exports;
  };
  return load(fileURLToPath(url)) as T;
}
