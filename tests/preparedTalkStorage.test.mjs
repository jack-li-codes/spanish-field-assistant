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
const defaultPlansPath = path.join(rootDir, "src/lib/defaultPreparedTalkPlans.ts");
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
  delete require.cache[defaultPlansPath];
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

test("prepared talk storage defaults old plans to Chinese-first display order", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    window.localStorage.setItem(storage.preparedTalkStorageKey, JSON.stringify([{
      id: "old-plan",
      scenarioId: "camp",
      title: "沟通清单",
      categories: [],
      createdAt: 1,
      updatedAt: 1,
    }]));

    assert.equal(storage.loadPreparedTalkPlans()[0].displayLanguageOrder, "chinese-first");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage preserves display order through save and reload", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage, parser } = loadModules();
  try {
    const plan = {
      ...parser.parsePreparedTalkText({ scenarioId: "class", now: 1, text: "1. Joining Other Children / 想和其他小朋友一起玩\n我可以一起玩吗？" }),
      displayLanguageOrder: "english-first",
    };
    storage.upsertPreparedTalkPlan(plan);

    assert.equal(storage.getPreparedTalkPlanByScenario("class").displayLanguageOrder, "english-first");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage keeps each plan display order independent", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage, parser } = loadModules();
  try {
    const chineseFirst = parser.parsePreparedTalkText({ scenarioId: "bank", now: 1, text: "1. 办卡\n我要办卡。" });
    const englishFirst = {
      ...parser.parsePreparedTalkText({ scenarioId: "class", now: 2, text: "1. Play\nCan I play too?" }),
      displayLanguageOrder: "english-first",
    };
    storage.upsertPreparedTalkPlan(chineseFirst);
    storage.upsertPreparedTalkPlan(englishFirst);

    assert.equal(storage.getPreparedTalkPlanByScenario("bank").displayLanguageOrder, "chinese-first");
    assert.equal(storage.getPreparedTalkPlanByScenario("class").displayLanguageOrder, "english-first");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage normalizes old ready items missing English back to idle", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    window.localStorage.setItem(storage.preparedTalkStorageKey, JSON.stringify([{
      id: "old-plan",
      scenarioId: "camp",
      title: "沟通清单",
      categories: [{
        id: "cat",
        title: "报到",
        isCollapsed: false,
        isLocked: false,
        sortOrder: 0,
        items: [{
          id: "item",
          title: "地点",
          sourceText: "在这里吗？",
          spanishText: "¿Es aquí?",
          status: "pending",
          generationStatus: "ready",
          sortOrder: 0,
          createdAt: 1,
          updatedAt: 1,
        }],
      }],
      createdAt: 1,
      updatedAt: 1,
    }]));

    assert.equal(storage.loadPreparedTalkPlans()[0].categories[0].items[0].generationStatus, "idle");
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

test("prepared talk storage includes PILARES default plan when localStorage is empty", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    const plan = storage.getPreparedTalkPlanByScenario("pilares-james-materials");

    assert.equal(plan.title, "PILARES 补交 James 材料");
    assert.equal(plan.displayLanguageOrder, "chinese-first");
    assert.equal(plan.categories.length, 7);
    assert.equal(plan.categories.every((category) => category.isCollapsed), true);
    assert.equal(plan.categories.flatMap((category) => category.items).length, 20);
    assert.equal(plan.categories[0].items[0].sourceText, "你好，下午好。我来补交 James Li 缺少的材料。");
    assert.equal(plan.categories[0].items[0].spanishText, "Hola, buenas tardes. Vengo a entregar los documentos faltantes de James Li.");
    assert.equal(plan.categories[0].items[0].englishText, undefined);
    assert.equal(plan.categories[0].items[0].generationStatus, "idle");
  } finally {
    restoreHook();
    delete global.window;
  }
});

test("prepared talk storage does not duplicate or replace saved PILARES plans", () => {
  global.window = { localStorage: createLocalStorage() };
  const { storage } = loadModules();
  try {
    window.localStorage.setItem(storage.preparedTalkStorageKey, JSON.stringify([{
      id: "user-pilares-plan",
      scenarioId: "pilares-james-materials",
      title: "我的 PILARES 清单",
      categories: [{
        id: "user-cat",
        title: "用户保存的分类",
        isCollapsed: false,
        isLocked: false,
        sortOrder: 0,
        items: [{
          id: "user-item",
          title: "用户保存的话术",
          sourceText: "用户自己的话术",
          spanishText: "Texto guardado por el usuario.",
          status: "done",
          generationStatus: "idle",
          sortOrder: 0,
          createdAt: 1,
          updatedAt: 1,
        }],
      }],
      createdAt: 1,
      updatedAt: 2,
    }]));

    const plans = storage.loadPreparedTalkPlans().filter((plan) => plan.scenarioId === "pilares-james-materials");

    assert.equal(plans.length, 1);
    assert.equal(plans[0].id, "user-pilares-plan");
    assert.equal(plans[0].categories[0].items[0].status, "done");
  } finally {
    restoreHook();
    delete global.window;
  }
});
