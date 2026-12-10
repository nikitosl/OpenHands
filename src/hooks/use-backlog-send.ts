import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatBacklogPrompt, type BacklogItem } from "#/api/backlog-service";
import { useNavigation } from "#/context/navigation-context";
import { useCreateConversation } from "#/hooks/mutation/use-create-conversation";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useSendMessage } from "#/hooks/use-send-message";
import { I18nKey } from "#/i18n/declaration";
import { createChatMessage } from "#/services/chat-service";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import {
  displayApiErrorToast,
  displaySuccessToast,
  displaySuccessToastWithLink,
} from "#/utils/custom-toast-handlers";

/**
 * Sends backlog items to the agent, one or several in one message. Sending
 * never removes an item: it records the conversation on each item, and the
 * agent moves the stage from there.
 */
/** Busy state of a send that covers several items. */
const BATCH_BUSY_ID = "selection";

export function useBacklogSend(
  workingDir: string,
  { attach }: Pick<ReturnType<typeof useBacklog>, "attach">,
) {
  const { t } = useTranslation("openhands");
  const { navigate } = useNavigation();
  const { data: conversation } = useActiveConversation();
  const { conversationId } = useOptionalConversationId();
  const { send } = useSendMessage();
  const { mutateAsync: createConversation } = useCreateConversation();
  const enqueuePendingMessage = useOptimisticUserMessageStore(
    (state) => state.enqueuePendingMessage,
  );
  const markPendingMessageError = useOptimisticUserMessageStore(
    (state) => state.markPendingMessageError,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // A single item keeps its own id for the busy state and the attach call.
  const target = (items: BacklogItem | BacklogItem[]) => {
    const list = Array.isArray(items) ? items : [items];
    return list.length === 1
      ? { sendingId: list[0].id, ids: list[0].id, count: 1 }
      : {
          sendingId: BATCH_BUSY_ID,
          ids: list.map((item) => item.id),
          count: list.length,
        };
  };

  /** Resolves to whether the message went out. */
  const sendHere = async (items: BacklogItem | BacklogItem[]) => {
    const { sendingId, ids, count } = target(items);
    const text = formatBacklogPrompt(items);
    const timestamp = new Date().toISOString();
    const pendingId = conversationId
      ? enqueuePendingMessage({ conversationId, text, timestamp })
      : null;
    setBusyId(sendingId);
    try {
      await send(createChatMessage(text, [], [], timestamp));
    } catch (error) {
      if (pendingId) {
        markPendingMessageError(
          pendingId,
          error instanceof Error ? error.message : undefined,
        );
      }
      displayApiErrorToast(error, t(I18nKey.CONVERSATION$BACKLOG_SEND_FAILED));
      return false;
    } finally {
      setBusyId(null);
    }
    displaySuccessToast(
      count > 1
        ? t(I18nKey.CONVERSATION$BACKLOG_SENT_MANY_HERE, { count })
        : t(I18nKey.CONVERSATION$BACKLOG_SENT_HERE),
    );
    if (conversation) {
      attach.mutate({
        id: ids,
        conversation: {
          id: conversation.id,
          title: conversation.title ?? undefined,
        },
      });
    }
    return true;
  };

  const sendNew = async (items: BacklogItem | BacklogItem[]) => {
    const { sendingId, ids, count } = target(items);
    setBusyId(sendingId);
    let newConversationId: string;
    try {
      ({ conversation_id: newConversationId } = await createConversation({
        query: formatBacklogPrompt(items),
        workingDir,
        entryPoint: "conversation_backlog",
      }));
    } catch (error) {
      displayApiErrorToast(error, t(I18nKey.CONVERSATION$BACKLOG_SEND_FAILED));
      return false;
    } finally {
      setBusyId(null);
    }
    const conversationPath = `/conversations/${newConversationId}`;
    displaySuccessToastWithLink(
      count > 1
        ? t(I18nKey.CONVERSATION$BACKLOG_SENT_MANY_NEW, { count })
        : t(I18nKey.CONVERSATION$BACKLOG_SENT_NEW),
      t(I18nKey.CONVERSATION$OPEN_CREATED),
      conversationPath,
      () => navigate(conversationPath),
    );
    attach.mutate({ id: ids, conversation: { id: newConversationId } });
    return true;
  };

  return { busyId, sendHere, sendNew };
}
