import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "#/utils/utils";
import { useConversationReadStore } from "#/stores/conversation-read-store";
import {
  CONVERSATION_ATTENTION_LABEL_KEYS,
  getConversationAttentionStatus,
} from "#/utils/conversation-attention-status";
import type { ExecutionStatus } from "#/types/agent-server/core/base/common";

interface ConversationAttentionDotProps {
  conversationId: string;
  executionStatus: ExecutionStatus | null | undefined;
  waitingForAnswer?: boolean;
  updatedAt: string;
  isActive?: boolean;
}

export function ConversationAttentionDot({
  conversationId,
  executionStatus,
  waitingForAnswer,
  updatedAt,
  isActive = false,
}: ConversationAttentionDotProps) {
  const { t } = useTranslation("openhands");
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
      waiting_for_answer: waitingForAnswer,
    },
    effectiveSeenUpdates,
  );

  if (!status) return null;

  const label = t(CONVERSATION_ATTENTION_LABEL_KEYS[status]);

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid={`conversation-attention-${status}`}
      className={cn(
        "size-2 shrink-0 rounded-full",
        status === "attention" && "bg-attention-dot",
        status === "unread" && "bg-unread-dot",
        status === "working" && "bg-contrast",
      )}
    />
  );
}
