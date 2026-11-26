import { computeAPWState, type RawAPWPayloads } from "../lib/apw-compute";

self.addEventListener("message", (event: MessageEvent) => {
  const { type, requestId, payload } = event.data || {};
  if (type !== "COMPUTE_APW_STATE") return;

  try {
    const result = computeAPWState(payload as RawAPWPayloads);
    self.postMessage({ type: "COMPUTE_SUCCESS", requestId, result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Worker compute failed";
    self.postMessage({ type: "COMPUTE_ERROR", requestId, error: message });
  }
});
