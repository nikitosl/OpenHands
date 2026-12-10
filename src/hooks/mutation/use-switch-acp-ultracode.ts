import { useMutation, useQueryClient } from "@tanstack/react-query";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { useActiveBackend } from "#/contexts/active-backend-context";
import {
  persistHomeAcpSelection,
  refreshAfterAcpSelection,
} from "./acp-selection";

interface SwitchAcpUltracodeVars {
  conversationId: string;
  enabled: boolean;
}

/**
 * Turns Claude Code's dynamic workflows (ultracode) on or off in a live
 * session and keeps the choice as the launch default for new sessions.
 */
export const useSwitchAcpUltracode = () => {
  const queryClient = useQueryClient();
  const { backend, orgId } = useActiveBackend();

  return useMutation({
    mutationFn: async ({ conversationId, enabled }: SwitchAcpUltracodeVars) => {
      await AgentServerConversationService.switchAcpUltracode(
        conversationId,
        enabled,
      );
      await persistHomeAcpSelection(queryClient, backend.id, orgId, {
        acp_ultracode: enabled,
      });
    },
    onSuccess: (_data, { conversationId }) => {
      refreshAfterAcpSelection(queryClient, conversationId);
      refreshAfterAcpSelection(queryClient, null);
    },
  });
};
