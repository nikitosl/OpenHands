import { useQuery } from "@tanstack/react-query";
import ProviderConnectionsService from "#/api/provider-connections-service/provider-connections-service.api";
import { useActiveBackend } from "#/contexts/active-backend-context";
import {
  CONFIG_CACHE_OPTIONS,
  PROVIDER_CONNECTIONS_QUERY_KEYS,
} from "./query-keys";

export { PROVIDER_CONNECTIONS_QUERY_KEYS };

/**
 * Provider connections are available on the local agent-server.
 */
export function useProviderConnections() {
  const { backend, orgId } = useActiveBackend();
  return useQuery({
    queryKey: [...PROVIDER_CONNECTIONS_QUERY_KEYS.all, backend.id, orgId],
    queryFn: ProviderConnectionsService.list,
    ...CONFIG_CACHE_OPTIONS,
    meta: { disableToast: true },
  });
}
