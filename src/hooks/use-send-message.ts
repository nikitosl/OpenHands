import { useCallback } from "react";
import { useConversationWebSocket } from "#/contexts/conversation-websocket-context";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { MessageContent } from "#/api/conversation-service/agent-server-conversation-service.types";
import { useConversationStateStore } from "#/stores/conversation-state-store";
import { useConversationStore } from "#/stores/conversation-store";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { clearConfirmedConversationDraft } from "#/utils/conversation-local-storage";
import { matchesPendingConversationId } from "#/utils/pending-task-message-link";

interface SendResult {
  queued: boolean; // true if message was queued for later delivery
}

/**
 * A message sent while the agent runs would make the agent server cancel the
 * running turn. Hold it as a "queued" bubble instead; `useFlushQueuedMessages`
 * sends it once the agent finishes. The queue now holds the text, so the
 * composer draft it was sent from is cleared rather than restored on return.
 * Plan mode talks to a separate planner conversation, so it keeps sending
 * right away.
 */
function queueWhileAgentRuns(
  conversationId: string | null | undefined,
  content: string,
  imageUrls: string[] | undefined,
  timestamp: string | undefined,
): boolean {
  if (
    !conversationId ||
    useConversationStore.getState().conversationMode === "plan" ||
    useConversationStateStore.getState().executionStatusByConversation[
      conversationId
    ] !== ExecutionStatus.RUNNING
  ) {
    return false;
  }
  const store = useOptimisticUserMessageStore.getState();
  const bubble = store.pendingMessages.find(
    (message) =>
      message.status === "sending" &&
      matchesPendingConversationId(conversationId, message.conversationId) &&
      message.content === content,
  );
  if (bubble) clearConfirmedConversationDraft(conversationId, bubble);
  store.markPendingMessageQueued(
    bubble?.id ??
      store.enqueuePendingMessage({
        conversationId,
        text: content,
        imageUrls,
        timestamp,
      }),
  );
  return true;
}

/**
 * Sends user messages through the active conversation WebSocket.
 */
export function useSendMessage() {
  // Optional: this hook is reachable from the home-page chat input shell.
  // Outside a conversation route, `conversationContext` is null anyway so
  // `send` is a no-op that returns `{ queued: false }`.
  const { conversationId } = useOptionalConversationId();

  // Get agent-server context (null outside a conversation provider)
  const conversationContext = useConversationWebSocket();

  const send = useCallback(
    async (
      event: Record<string, unknown>,
      // `interrupt` skips the queue: the agent server cancels the running turn.
      { interrupt = false }: { interrupt?: boolean } = {},
    ): Promise<SendResult> => {
      if (conversationContext) {
        // Convert chat input payloads to agent-server message content.
        const { action, args } = event as {
          action: string;
          args?: {
            content?: string;
            image_urls?: string[];
            file_urls?: string[];
            timestamp?: string;
          };
        };

        if (action === "message" && args?.content) {
          if (
            !interrupt &&
            queueWhileAgentRuns(
              conversationId,
              args.content,
              args.image_urls,
              args.timestamp,
            )
          ) {
            return { queued: true };
          }

          // Build agent-server message content array
          const content: Array<MessageContent> = [
            {
              type: "text",
              text: args.content,
            },
          ];

          // Add images if present - using SDK's ImageContent format
          if (args.image_urls && args.image_urls.length > 0) {
            content.push({
              type: "image",
              image_urls: args.image_urls,
            });
          }

          // Send via WebSocket context (uses correct host/port)
          const result = await conversationContext.sendMessage({
            role: "user",
            content,
          });
          return result;
        }
        return { queued: false };
      }
      return { queued: false };
    },
    [conversationContext, conversationId],
  );

  return { send };
}
