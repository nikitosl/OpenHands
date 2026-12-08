import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBashCommandRunner } from "#/hooks/use-bash-command-runner";
import {
  keepLastKnownLimits,
  parseSubscriptionLimits,
  type ProviderLimits,
  SUBSCRIPTION_LIMITS_COMMAND,
} from "#/utils/subscription-limits";

/**
 * Claude and Codex subscription limits, read on the local Agent Server where
 * the user's CLI sign-ins live (see `SUBSCRIPTION_LIMITS_COMMAND`).
 *
 * Local-only: a cloud runtime has neither sign-in. Limits are per user; the
 * conversation only scopes the command transport, whose endpoint requires a
 * cwd inside the conversation workspace. A failed command shows both
 * providers unavailable.
 *
 * The Claude usage endpoint refuses (429, Retry-After: 300) after a few quick
 * calls, so all chats share one query that re-checks every five minutes, and a
 * transient refusal keeps the last known numbers.
 */
const QUERY_KEY = ["subscription-limits"];
const REFRESH_MS = 5 * 60_000;

export const useSubscriptionLimits = () => {
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const conversationId = conversation?.id;
  const workingDir = conversation?.workspace?.working_dir?.trim();
  const enabled = backend.kind === "local" && !!conversationId && !!workingDir;
  const queryClient = useQueryClient();

  const runCommand = useBashCommandRunner(
    conversation?.conversation_url,
    conversation?.session_api_key,
    enabled,
    conversationId,
  );
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;

  // Per user: workingDir only scopes the command transport.
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  const query = useQuery<ProviderLimits[]>({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      let stdout = "";
      try {
        const result = await runCommandRef.current(
          SUBSCRIPTION_LIMITS_COMMAND,
          // Guaranteed non-empty by the `enabled` guard above.
          workingDir!,
          30,
        );
        stdout = result.stdout;
      } catch {
        // Both providers show unavailable.
      }
      return keepLastKnownLimits(
        parseSubscriptionLimits(stdout),
        queryClient.getQueryData<ProviderLimits[]>(QUERY_KEY),
      );
    },
    enabled,
    retry: false,
    staleTime: REFRESH_MS,
    refetchInterval: REFRESH_MS,
    gcTime: 1000 * 60 * 5,
    meta: { disableToast: true },
  });

  return {
    data: query.data,
    fetchedAt: query.dataUpdatedAt,
    isLoading: query.isLoading,
    enabled,
  };
};
