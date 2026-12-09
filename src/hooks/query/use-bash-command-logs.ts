import { useQuery } from "@tanstack/react-query";
import BashService from "#/api/bash-service/bash-service.api";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useUserConversation } from "./use-user-conversation";

export const BASH_COMMAND_LOGS_QUERY_KEY = ["bash-command-logs"] as const;

export type SandboxIssue =
  "missing" | "paused" | "starting" | "errored" | "unreachable";

interface UseBashCommandLogsOptions {
  conversationId: string | null | undefined;
  sandboxId?: string | null;
  bashCommandId: string | null | undefined;
  enabled?: boolean;
}

/** Search BashOutput events on the local agent server. */
export function useBashCommandLogs(options: UseBashCommandLogsOptions) {
  const { conversationId, bashCommandId, enabled = true } = options;
  const active = useActiveBackend();
  const conversationQuery = useUserConversation(
    enabled && conversationId ? conversationId : null,
  );
  const conversation = conversationQuery.data;
  const runtimeUrl = conversation?.conversation_url ?? null;
  const sessionApiKey = conversation?.session_api_key ?? null;

  const query = useQuery({
    queryKey: [
      ...BASH_COMMAND_LOGS_QUERY_KEY,
      bashCommandId,
      runtimeUrl,
      sessionApiKey,
      active.backend.id,
    ],
    queryFn: () =>
      BashService.listOutputs(
        runtimeUrl,
        sessionApiKey,
        bashCommandId as string,
      ),
    enabled: enabled && !!bashCommandId,
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });

  return {
    data: query.data,
    error: query.error,
    isFetching: query.isFetching,
    isPending: query.isPending,
    isResolvingConversation: conversationQuery.isLoading,
    conversationMissing: false,
    sandboxIssue: null as SandboxIssue | null,
  };
}
