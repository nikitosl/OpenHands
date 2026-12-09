import { useQuery } from "@tanstack/react-query";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";
import { useActiveBackend } from "#/contexts/active-backend-context";
import {
  CONFIG_CACHE_OPTIONS,
  AGENT_PROFILES_QUERY_KEYS,
  AGENT_PROFILES_RETRY_OPTIONS,
} from "./query-keys";

export { AGENT_PROFILES_QUERY_KEYS };

interface UseAgentProfilesOptions {
  enabled?: boolean;
  includeProjectProfiles?: boolean;
}

/** Project launches also need access to saved built-in agent profiles. */
export function useAgentProfiles(options: UseAgentProfilesOptions = {}) {
  const { backend, orgId } = useActiveBackend();

  const includeProjectProfiles = options.includeProjectProfiles ?? false;
  return useQuery({
    // Backend identity isolates the cache across backend/org switches.
    queryKey: [
      ...AGENT_PROFILES_QUERY_KEYS.all,
      backend.id,
      orgId,
      ...(includeProjectProfiles ? ["all-profiles"] : []),
    ],
    queryFn: includeProjectProfiles
      ? AgentProfilesService.listAllProfiles
      : AgentProfilesService.listProfiles,
    ...CONFIG_CACHE_OPTIONS,
    ...AGENT_PROFILES_RETRY_OPTIONS,
    enabled: options.enabled ?? true,
    meta: { disableToast: true },
  });
}
