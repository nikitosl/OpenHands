import React from "react";
import { Clock, Pencil, X, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { StyledTooltip } from "#/components/shared/buttons/styled-tooltip";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useSendMessage } from "#/hooks/use-send-message";
import { I18nKey } from "#/i18n/declaration";
import { createChatMessage } from "#/services/chat-service";
import { useConversationStore } from "#/stores/conversation-store";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import {
  getConversationState,
  setConversationState,
} from "#/utils/conversation-local-storage";
import { matchesPendingConversationId } from "#/utils/pending-task-message-link";
import { cn } from "#/utils/utils";

const ICON_BUTTON_CLASSNAME =
  "grid size-7 cursor-pointer place-items-center rounded-md text-muted hover:bg-contrast/10 hover:text-foreground";

/**
 * Messages sent while the agent runs wait here, docked on top of the
 * composer, until `useFlushQueuedMessages` sends them. Send now interrupts the
 * agent instead.
 */
export function QueuedMessagesShelf() {
  const { t } = useTranslation("openhands");
  const { conversationId } = useOptionalConversationId();
  const { send } = useSendMessage();
  const pendingMessages = useOptimisticUserMessageStore(
    (state) => state.pendingMessages,
  );
  const restoreMessageToInputIfEmpty = useConversationStore(
    (state) => state.restoreMessageToInputIfEmpty,
  );

  const queued = conversationId
    ? pendingMessages.filter(
        (message) =>
          message.status === "queued" &&
          matchesPendingConversationId(conversationId, message.conversationId),
      )
    : [];
  if (!queued.length) return null;

  const store = useOptimisticUserMessageStore.getState;

  const sendNow = async (id: string) => {
    const message = queued.find((entry) => entry.id === id);
    if (!message) return;
    store().markPendingMessageSending(id);
    try {
      await send(
        createChatMessage(
          message.content,
          message.imageUrls,
          message.fileUrls,
          message.timestamp,
        ),
        { interrupt: true },
      );
    } catch (error) {
      store().markPendingMessageError(
        id,
        error instanceof Error
          ? error.message
          : t(I18nKey.CHAT_INTERFACE$FAILED_TO_SEND_MESSAGE),
      );
    }
  };

  return (
    <section
      aria-label={t(I18nKey.CHAT_INTERFACE$QUEUE_TITLE)}
      className="mx-2.5 rounded-t-2xl border border-b-0 border-border-subtle bg-base-secondary px-1.5 pb-1 pt-1.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
      data-testid="queued-messages-shelf"
    >
      <header className="flex items-center gap-1.5 px-2 pb-1.5 pt-1 text-2xs text-muted">
        <Clock className="size-3" aria-hidden />
        <span className="font-semibold uppercase tracking-wide">
          {`${t(I18nKey.CHAT_INTERFACE$QUEUE_TITLE)} · ${queued.length}`}
        </span>
        <span className="ml-auto">
          {t(I18nKey.CHAT_INTERFACE$MESSAGE_QUEUED)}
        </span>
      </header>
      <ol className="flex flex-col">
        {queued.map((message, index) => (
          <li
            key={message.id}
            className={cn(
              "group flex items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-1.5 hover:bg-contrast/5 focus-within:bg-contrast/5",
              index > 0 && "border-t border-border-subtle/60",
            )}
            data-testid="queued-message"
          >
            <span
              aria-hidden
              className="grid size-4.5 shrink-0 place-items-center rounded-full border border-dashed border-muted text-2xs text-muted"
            >
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
              {message.text}
            </span>
            <button
              type="button"
              onClick={() => sendNow(message.id)}
              className="mr-1 inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-md bg-contrast pl-2 pr-2.5 text-xs font-semibold text-contrast-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100 group-focus-within:opacity-100"
              data-testid="queued-message-send-now"
            >
              <Zap className="size-3.5" aria-hidden />
              {t(I18nKey.CHAT_INTERFACE$MESSAGE_SEND_NOW)}
            </button>
            <StyledTooltip content={t(I18nKey.BUTTON$EDIT)} placement="top">
              <button
                type="button"
                aria-label={t(I18nKey.BUTTON$EDIT)}
                className={ICON_BUTTON_CLASSNAME}
                onClick={() => {
                  // Queueing cleared the draft; save the text again so it
                  // survives leaving the chat before the user types.
                  if (
                    conversationId &&
                    !getConversationState(conversationId).draftMessage
                  ) {
                    setConversationState(conversationId, {
                      draftMessage: message.text,
                    });
                  }
                  restoreMessageToInputIfEmpty(message.text);
                  store().removePendingMessage(message.id);
                }}
              >
                <Pencil className="size-3.5" aria-hidden />
              </button>
            </StyledTooltip>
            <StyledTooltip
              content={t(I18nKey.CHAT_INTERFACE$QUEUE_REMOVE)}
              placement="top"
            >
              <button
                type="button"
                aria-label={t(I18nKey.CHAT_INTERFACE$QUEUE_REMOVE)}
                className={ICON_BUTTON_CLASSNAME}
                onClick={() => store().removePendingMessage(message.id)}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </StyledTooltip>
          </li>
        ))}
      </ol>
    </section>
  );
}
