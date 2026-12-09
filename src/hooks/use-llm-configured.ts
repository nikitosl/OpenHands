import { useActiveAgentProfile } from "#/hooks/use-active-agent-profile";

/** An ACP agent manages its own model and credentials. */
export function useLlmConfigured() {
  const { activeProfile, isLoading, isError } = useActiveAgentProfile();
  return {
    isConfigured: activeProfile?.agent_kind === "acp",
    isLoading: isLoading || isError,
  };
}
