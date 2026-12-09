import type { Backend } from "./types";

/** Build the local agent-server authentication header. */
export function buildAuthHeaders(backend: Backend): Record<string, string> {
  if (!backend.apiKey) return {};
  return { "X-Session-API-Key": backend.apiKey };
}
