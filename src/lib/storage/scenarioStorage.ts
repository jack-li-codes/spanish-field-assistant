"use client";

const CURRENT_SCENARIO_KEY = "spanish-field-assistant.currentScenario.v1";

export function loadCurrentScenarioId(fallback = "free-talk") {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(CURRENT_SCENARIO_KEY) || fallback;
}

export function saveCurrentScenarioId(scenarioId: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CURRENT_SCENARIO_KEY, scenarioId);
}
