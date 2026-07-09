import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src/lib/platform/mobile.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
});

const mobileModule = new Module(sourcePath);
mobileModule.filename = sourcePath;
mobileModule.paths = Module._nodeModulePaths(rootDir);
mobileModule._compile(outputText, sourcePath);

const { isMobileUserAgent } = mobileModule.exports;

test("mobile user agents enable the recorder transcription fallback", () => {
  assert.equal(
    isMobileUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
    ),
    true
  );
  assert.equal(
    isMobileUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36"),
    true
  );
});

test("desktop user agents keep using browser speech recognition", () => {
  assert.equal(
    isMobileUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/126 Safari/537.36"),
    false
  );
});
