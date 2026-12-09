import type { Automation } from "#/types/automation";

export const VIEW_AUTOMATIONS = "view_automations";
export const MANAGE_AUTOMATIONS = "manage_automations";

export interface AutomationPermissionsResult {
  canView: boolean;
  canManage: boolean;
  userId: string | null;
  isLoading: boolean;
}

/** Local users own and manage every automation on their agent server. */
export function useAutomationPermissions(): AutomationPermissionsResult {
  return { canView: true, canManage: true, userId: null, isLoading: false };
}

export function useIsAutomationOwner(_automation: Automation): boolean {
  return true;
}

export function useAutomationCreatorFilterUserId(): string | null {
  return null;
}
