import { useCallback } from "react";
import type { Provider } from "#/types/settings";

export interface NativeGitIntegration {
  provider: Provider;
  isConnected: boolean;
}

interface NativeGitIntegrationsResult {
  getNativeIntegration: (entryId: string) => NativeGitIntegration | null;
  builtInIntegrations: ReadonlySet<string> | null;
  isJiraEnabled: boolean;
  isLinearEnabled: boolean;
  isSlackEnabled: boolean;
  deploymentMode: "cloud" | "self_hosted" | null;
  isLoading: boolean;
}

export function isNativeGitCandidate(_entryId: string): boolean {
  return false;
}

/** Local integrations are configured through MCP servers. */
export function useNativeGitIntegrations(): NativeGitIntegrationsResult {
  const getNativeIntegration = useCallback(
    (_entryId: string): NativeGitIntegration | null => null,
    [],
  );

  return {
    getNativeIntegration,
    builtInIntegrations: null,
    isJiraEnabled: false,
    isLinearEnabled: false,
    isSlackEnabled: false,
    deploymentMode: null,
    isLoading: false,
  };
}
