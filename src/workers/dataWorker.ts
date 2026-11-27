import { computeAPWState, type RawAPWPayloads } from "../lib/apw-compute";
import type { Athlete } from "../types";

self.addEventListener("message", (event: MessageEvent) => {
  const { type, requestId, payload, previousAthletes } = event.data || {};
  if (type !== "COMPUTE_APW_STATE") return;

  try {
    let previousBySlug: Map<string, Athlete> | undefined;
    if (Array.isArray(previousAthletes) && previousAthletes.length > 0) {
      previousBySlug = new Map<string, Athlete>();
      for (const athlete of previousAthletes as Athlete[]) {
        if (athlete?.slug) previousBySlug.set(athlete.slug, athlete);
      }
    }
    const result = computeAPWState(payload as RawAPWPayloads, previousBySlug);
    self.postMessage({ type: "COMPUTE_SUCCESS", requestId, result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Worker compute failed";
    self.postMessage({ type: "COMPUTE_ERROR", requestId, error: message });
  }
});
