"use client";

import { useEffect, useMemo, useState } from "react";
import { SCENARIOS } from "@/lib/scenarios";
import type { Scenario } from "@/lib/types/scenario";

const SCENARIO_KEY = "spanish-field-assistant.scenarios.v1";

function normalizeScenario(raw: Partial<Scenario>): Scenario {
  const now = Date.now();
  return {
    id: raw.id || `scenario-${now}`,
    name: raw.name?.trim() || "新场景",
    summary: raw.summary?.trim() || "",
    background: Array.isArray(raw.background) ? raw.background.filter(Boolean) : [],
    people: Array.isArray(raw.people) ? raw.people.filter(Boolean) : [],
    facts: Array.isArray(raw.facts) ? raw.facts.filter((fact) => fact.label || fact.value) : [],
    goals: Array.isArray(raw.goals) ? raw.goals.filter(Boolean) : [],
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    lastUsedAt: raw.lastUsedAt,
    archived: Boolean(raw.archived),
  };
}

export function loadScenarioLibrary(): Scenario[] {
  if (typeof window === "undefined") return SCENARIOS;
  try {
    const raw = window.localStorage.getItem(SCENARIO_KEY);
    if (!raw) return SCENARIOS;
    const custom = JSON.parse(raw) as Scenario[];
    const byId = new Map<string, Scenario>();
    for (const scenario of SCENARIOS) byId.set(scenario.id, normalizeScenario(scenario));
    for (const scenario of Array.isArray(custom) ? custom : []) {
      const normalized = normalizeScenario(scenario);
      const builtIn = SCENARIOS.find((item) => item.id === normalized.id);
      if (builtIn && builtIn.updatedAt > normalized.updatedAt) {
        byId.set(normalized.id, normalizeScenario({ ...builtIn, lastUsedAt: normalized.lastUsedAt }));
      } else {
        byId.set(normalized.id, normalized);
      }
    }
    return [...byId.values()];
  } catch {
    return SCENARIOS;
  }
}

export function saveScenarioLibrary(scenarios: Scenario[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SCENARIO_KEY, JSON.stringify(scenarios));
}

export function useScenarioLibrary() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setScenarios(loadScenarioLibrary());
    setHasHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    saveScenarioLibrary(scenarios);
  }, [hasHydrated, scenarios]);

  const activeScenarios = useMemo(
    () => scenarios.filter((scenario) => !scenario.archived).sort((a, b) => (b.lastUsedAt || b.updatedAt) - (a.lastUsedAt || a.updatedAt)),
    [scenarios]
  );

  function upsertScenario(next: Partial<Scenario>) {
    const normalized = normalizeScenario({ ...next, updatedAt: Date.now() });
    setScenarios((current) => {
      const exists = current.some((scenario) => scenario.id === normalized.id);
      return exists
        ? current.map((scenario) => (scenario.id === normalized.id ? normalized : scenario))
        : [normalized, ...current];
    });
    return normalized;
  }

  function markUsed(id: string) {
    setScenarios((current) =>
      current.map((scenario) => (scenario.id === id ? { ...scenario, lastUsedAt: Date.now(), updatedAt: Date.now() } : scenario))
    );
  }

  function archiveScenario(id: string) {
    setScenarios((current) =>
      current.map((scenario) => (scenario.id === id ? { ...scenario, archived: true, updatedAt: Date.now() } : scenario))
    );
  }

  function deleteScenario(id: string) {
    const isBuiltIn = SCENARIOS.some((scenario) => scenario.id === id);
    setScenarios((current) =>
      isBuiltIn
        ? current.map((scenario) => (scenario.id === id ? { ...scenario, archived: true, updatedAt: Date.now() } : scenario))
        : current.filter((scenario) => scenario.id !== id)
    );
  }

  return { scenarios, activeScenarios, hasHydrated, upsertScenario, markUsed, archiveScenario, deleteScenario };
}
