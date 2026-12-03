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
import { useConversationStore } from "#/stores/conversation-store";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import {
  displayApiErrorToast,
  displaySuccessToast,
  displaySuccessToastWithLink,
} from "#/utils/custom-toast-handlers";

/**
 * Sends backlog items to the agent. Sending never removes an item: it records
 * the conversation on the item, and the agent moves the stage from there.
 */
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
  const setMessageToSend = useConversationStore(
    (state) => state.setMessageToSend,
  );
  const enqueuePendingMessage = useOptimisticUserMessageStore(
    (state) => state.enqueuePendingMessage,
  );
  const markPendingMessageError = useOptimisticUserMessageStore(
    (state) => state.markPendingMessageError,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const sendHere = async (item: BacklogItem) => {
    const text = formatBacklogPrompt(item);
    const timestamp = new Date().toISOString();
    const pendingId = conversationId
      ? enqueuePendingMessage({ conversationId, text, timestamp })
      : null;
    setBusyId(item.id);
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
      return;
    } finally {
      setBusyId(null);
    }
    displaySuccessToast(t(I18nKey.CONVERSATION$BACKLOG_SENT_HERE));
    if (conversation) {
      attach.mutate({
        id: item.id,
        conversation: {
          id: conversation.id,
          title: conversation.title ?? undefined,
        },
      });
    }
  };

  const sendNew = async (item: BacklogItem) => {
    setBusyId(item.id);
    let newConversationId: string;
    try {
      ({ conversation_id: newConversationId } = await createConversation({
        query: formatBacklogPrompt(item),
        workingDir,
        entryPoint: "conversation_backlog",
      }));
    } catch (error) {
      displayApiErrorToast(error, t(I18nKey.CONVERSATION$BACKLOG_SEND_FAILED));
      return;
    } finally {
      setBusyId(null);
    }
    const conversationPath = `/conversations/${newConversationId}`;
    displaySuccessToastWithLink(
      t(I18nKey.CONVERSATION$BACKLOG_SENT_NEW),
      t(I18nKey.CONVERSATION$OPEN_CREATED),
      conversationPath,
      () => navigate(conversationPath),
    );
    attach.mutate({ id: item.id, conversation: { id: newConversationId } });
  };

  const insertIntoInput = (item: BacklogItem) =>
    setMessageToSend(formatBacklogPrompt(item));

  return { busyId, sendHere, sendNew, insertIntoInput };
}
