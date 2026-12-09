import { useMemo } from "react";
import type { Automation } from "#/types/automation";

interface OwnerSection {
  key: string;
  title: string;
  automations: Automation[];
}

/** Local automations have no organization-level run-as identities. */
export function useOwnerSections(
  automations: readonly Automation[],
  { enabled }: { enabled: boolean },
): OwnerSection[] {
  return useMemo(
    () =>
      enabled
        ? [{ key: "owner:local", title: "", automations: [...automations] }]
        : [],
    [automations, enabled],
  );
}
