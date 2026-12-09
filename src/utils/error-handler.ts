import type { ErrorClassification } from "@openhands/typescript-client";

interface ErrorDetails {
  source?: string;
  metadata?: Record<string, unknown>;
  classification?: ErrorClassification | null;
}

export function trackError({
  source: _source,
  metadata: _metadata,
  classification: _classification,
}: ErrorDetails) {
  // Errors remain visible in the UI and server logs; no product analytics are sent.
}
