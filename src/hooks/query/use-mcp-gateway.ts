import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBashCommandRunner } from "#/hooks/use-bash-command-runner";
import {
  buildMcpGatewayReconnectCommand,
  MCP_GATEWAY_STATUS_COMMAND,
  parseMcpGatewayStatus,
  type McpGatewayServer,
} from "#/utils/mcp-gateway";

// Long enough to finish the OAuth login in the browser.
const RECONNECT_WATCH_MS = 120_000;
const RECONNECT_POLL_MS = 3_000;

/**
 * MCP servers of the agents on this machine and whether each is reachable
 * with the shared mcp-remote login (see `MCP_GATEWAY_STATUS_COMMAND`).
 * `reconnect` starts mcp-remote's browser login for one server and polls the
 * status until it connects or the login window passes. Local backends only.
 */
export const useMcpGateway = () => {
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const conversationId = conversation?.id;
  const workingDir = conversation?.workspace?.working_dir?.trim();
  const enabled = backend.kind === "local" && !!conversationId && !!workingDir;
  const [reconnecting, setReconnecting] = useState<string | null>(null);

  const runCommand = useBashCommandRunner(
    conversation?.conversation_url,
    conversation?.session_api_key,
    enabled,
    conversationId,
  );
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;

  const query = useQuery<McpGatewayServer[]>({
    queryKey: ["mcp-gateway", workingDir],
    queryFn: async () => {
      // Guaranteed non-empty by the `enabled` guard above.
      const result = await runCommandRef.current(
        MCP_GATEWAY_STATUS_COMMAND,
        workingDir!,
        30,
      );
      if (result.exit_code !== 0) {
        throw new Error("MCP gateway check failed");
      }
      return parseMcpGatewayStatus(result.stdout);
    },
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchInterval: reconnecting ? RECONNECT_POLL_MS : false,
    meta: { disableToast: true },
  });

  const reconnected = query.data?.some(
    (server) => server.name === reconnecting && server.status === "connected",
  );
  useEffect(() => {
    if (!reconnecting) return undefined;
    if (reconnected) {
      setReconnecting(null);
      return undefined;
    }
    const timer = setTimeout(() => setReconnecting(null), RECONNECT_WATCH_MS);
    return () => clearTimeout(timer);
  }, [reconnecting, reconnected]);

  const reconnect = async (name: string) => {
    if (!enabled) return;
    setReconnecting(name);
    try {
      await runCommandRef.current(
        buildMcpGatewayReconnectCommand(name),
        workingDir!,
        30,
      );
    } catch {
      setReconnecting(null);
    }
  };

  return {
    servers: query.data ?? [],
    isLoading: query.isFetching,
    error: query.isError,
    reconnecting,
    reconnect,
    checkAll: () => query.refetch(),
  };
};
