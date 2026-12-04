import { useEffect } from "react";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useSendMessage } from "#/hooks/use-send-message";
import { createChatMessage } from "#/services/chat-service";
import { useConversationStateStore } from "#/stores/conversation-state-store";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { matchesPendingConversationId } from "#/utils/pending-task-message-link";

/** Statuses in which the agent no longer works on a turn. */
const AGENT_FREE_STATUSES = new Set<ExecutionStatus>([
  ExecutionStatus.IDLE,
  ExecutionStatus.FINISHED,
  ExecutionStatus.PAUSED,
  ExecutionStatus.ERROR,
  ExecutionStatus.STUCK,
]);

/**
 * Sends the messages `useSendMessage` queued while the agent was running once
 * the agent is free. Several queued messages go out as one: a second send
 * would arrive while the first runs and cancel it on the agent server.
 */
export function useFlushQueuedMessages() {
  const { conversationId } = useOptionalConversationId();
  const { send } = useSendMessage();
  const executionStatus = useConversationStateStore((state) =>
    conversationId
      ? state.executionStatusByConversation[conversationId]
      : undefined,
  );
  const pendingMessages = useOptimisticUserMessageStore(
    (state) => state.pendingMessages,
  );

  useEffect(() => {
    if (
      !conversationId ||
      !executionStatus ||
      !AGENT_FREE_STATUSES.has(executionStatus)
    ) {
      return;
    }
    const queued = pendingMessages.filter(
      (message) =>
        message.status === "queued" &&
        matchesPendingConversationId(conversationId, message.conversationId),
    );
    if (!queued.length) return;

    const store = useOptimisticUserMessageStore.getState();
    queued.forEach((message) => store.removePendingMessage(message.id));
    const combined = {
      conversationId,
      text: queued.map((message) => message.text).join("\n\n"),
      content: queued.map((message) => message.content).join("\n\n"),
      imageUrls: queued.flatMap((message) => message.imageUrls),
      fileUrls: queued.flatMap((message) => message.fileUrls),
      timestamp: new Date().toISOString(),
    };
    const id = store.enqueuePendingMessage(combined);
    send(
      createChatMessage(
        combined.content,
        combined.imageUrls,
        combined.fileUrls,
        combined.timestamp,
      ),
    ).catch((error: unknown) => {
      store.markPendingMessageError(
        id,
        error instanceof Error ? error.message : undefined,
      );
    });
  }, [conversationId, executionStatus, pendingMessages, send]);
}
