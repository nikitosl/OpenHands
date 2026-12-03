import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBashCommandRunner } from "#/hooks/use-bash-command-runner";
import {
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
 */
export const useSubscriptionLimits = () => {
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const conversationId = conversation?.id;
  const workingDir = conversation?.workspace?.working_dir?.trim();
  const enabled = backend.kind === "local" && !!conversationId && !!workingDir;

  const runCommand = useBashCommandRunner(
    conversation?.conversation_url,
    conversation?.session_api_key,
    enabled,
    conversationId,
  );
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;

  const query = useQuery<ProviderLimits[]>({
    queryKey: ["subscription-limits", workingDir],
    queryFn: async () => {
      try {
        const result = await runCommandRef.current(
          SUBSCRIPTION_LIMITS_COMMAND,
          // Guaranteed non-empty by the `enabled` guard above.
          workingDir!,
          30,
        );
        return parseSubscriptionLimits(result.stdout);
      } catch {
        return parseSubscriptionLimits("");
      }
    },
    enabled,
    retry: false,
    staleTime: 60_000,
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
