import type { AgentKind } from "@openhands/typescript-client";
import type { AgentProfileSummary } from "#/api/agent-profiles-service/agent-profiles-service.api";
import { useAgentProfiles } from "#/hooks/query/use-agent-profiles";

/** The saved ACP profile selected for new conversations in this environment. */
export function useActiveAgentProfile(): {
  activeProfile: AgentProfileSummary | null;
  agentKind: AgentKind | undefined;
  isLoading: boolean;
  isError: boolean;
} {
  const { data, isLoading, isError: queryError } = useAgentProfiles();
  const activeId = data?.active_agent_profile_id ?? null;
  const activeProfile =
    data?.profiles?.find(
      (p) => p.agent_kind === "acp" && p.id != null && p.id === activeId,
    ) ?? null;
  const isError = queryError && !data;
  const agentKind = activeProfile?.agent_kind;
  return { activeProfile, agentKind, isLoading, isError };
}

export function useActiveAgentKind(): AgentKind | undefined {
  return useActiveAgentProfile().agentKind;
}
