import { useEffect } from "react";
import { cn } from "#/utils/utils";
import { useConversationReadStore } from "#/stores/conversation-read-store";
import { getConversationAttentionStatus } from "#/utils/conversation-attention-status";
import type { ExecutionStatus } from "#/types/agent-server/core/base/common";

interface ConversationAttentionDotProps {
  conversationId: string;
  executionStatus: ExecutionStatus | null | undefined;
  updatedAt: string;
  isActive?: boolean;
}

export function ConversationAttentionDot({
  conversationId,
  executionStatus,
  updatedAt,
  isActive = false,
}: ConversationAttentionDotProps) {
  const seenUpdates = useConversationReadStore((state) => state.seenUpdates);
  const markRead = useConversationReadStore((state) => state.markRead);

  useEffect(() => {
    if (isActive) markRead(conversationId, updatedAt);
  }, [conversationId, isActive, markRead, updatedAt]);

  const effectiveSeenUpdates = isActive
    ? { ...seenUpdates, [conversationId]: updatedAt }
    : seenUpdates;
  const status = getConversationAttentionStatus(
    {
      id: conversationId,
      execution_status: executionStatus ?? null,
      updated_at: updatedAt,
    },
    effectiveSeenUpdates,
  );

  if (!status) return null;

  return (
    <span
      aria-hidden
      data-testid={`conversation-attention-${status}`}
      className={cn(
        "size-2 shrink-0 rounded-full",
        status === "attention" && "bg-warning",
        status === "unread" && "bg-status-success",
        status === "working" && "bg-contrast",
      )}
    />
  );
}
