import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storagePath = path.join(rootDir, "src/lib/storage/preparedTalkStorage.ts");
const parserPath = path.join(rootDir, "src/lib/preparedTalkParser.ts");
const originalLoad = Module._load;
const originalTs = Module._extensions[".ts"];

function installHook() {
  Module._extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
  Module._load = function loadAlias(request, parent, isMain) {
    if (request.startsWith("@/")) {
      return originalLoad.call(this, path.join(rootDir, "src", request.slice(2)), parent, isMain);
    }
    return originalLoad.call(this, request, parent, isMain);
  };
}

function restoreHook() {
  Module._load = originalLoad;
  if (originalTs) {
    Module._extensions[".ts"] = originalTs;
  } else {
    delete Module._extensions[".ts"];
  }
}

function createLocalStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.get(key) || null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

function loadModules() {
  installHook();
  delete require.cache[storagePath];
  delete require.cache[parserPath];
  return {
    storage: require(storagePath),
    parser: require(parserPath),
  };
}

test("prepared talk storage saves and loads plans from localStorage", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage, parser } = loadModules();
  try {
    const plan = parser.parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 身份\n你好" });
    storage.savePreparedTalkPlans([plan]);

    assert.equal(storage.loadPreparedTalkPlans()[0].scenarioId, "camp");
    assert.equal(storage.getPreparedTalkPlanByScenario("camp").categories[0].items[0].sourceText, "你好");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage safely falls back on invalid JSON", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    window.localStorage.setItem(storage.preparedTalkStorageKey, "{not json");

    assert.deepEqual(storage.loadPreparedTalkPlans(), []);
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage does not write conversation storage key", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage, parser } = loadModules();
  try {
    const plan = parser.parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 身份\n你好" });
    storage.upsertPreparedTalkPlan(plan);

    assert.equal(window.localStorage.getItem("spanish-field-assistant.session.v1"), null);
    assert.notEqual(window.localStorage.getItem(storage.preparedTalkStorageKey), null);
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage keeps checklist state after reload", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage, parser } = loadModules();
  try {
    const plan = parser.parsePreparedTalkText({ scenarioId: "camp", now: 1, text: "1. 身份\n你好" });
    const donePlan = parser.setPreparedTalkItemStatus(plan, plan.categories[0].items[0].id, "done", 2);
    storage.upsertPreparedTalkPlan(donePlan);

    assert.equal(storage.getPreparedTalkPlanByScenario("camp").categories[0].items[0].status, "done");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage preserves manually added empty categories", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    storage.upsertPreparedTalkPlan({
      id: "plan-empty-category",
      scenarioId: "camp",
      title: "沟通清单",
      categories: [{ id: "cat-empty", title: "新增类别", isCollapsed: false, isLocked: false, sortOrder: 0, items: [] }],
      createdAt: 1,
      updatedAt: 1,
    });

    assert.equal(storage.getPreparedTalkPlanByScenario("camp").categories[0].title, "新增类别");
  } finally {
    restoreHook();
    delete global.window;
  }
});
