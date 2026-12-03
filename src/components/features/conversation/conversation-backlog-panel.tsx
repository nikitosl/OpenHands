import React, { useState } from "react";
import { ChevronDown, Play, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  BACKLOG_FILE_PATH,
  formatBacklogPrompt,
  type BacklogItem,
} from "#/api/backlog-service";
import { BrandButton } from "#/components/features/settings/brand-button";
import { useNavigation } from "#/context/navigation-context";
import { useCreateConversation } from "#/hooks/mutation/use-create-conversation";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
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
import { formControlMultilineFieldClassName } from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";

const SMALL_BUTTON_CLASSNAME = cn(
  "inline-flex h-7 items-center gap-1 rounded-md border border-control px-2 text-xs text-contrast",
  "hover:bg-contrast/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
);

interface ConversationBacklogPanelProps {
  workingDir: string;
  backlog: ReturnType<typeof useBacklog>;
  onClose: () => void;
}

export function ConversationBacklogPanel({
  workingDir,
  backlog,
  onClose,
}: ConversationBacklogPanelProps) {
  const { t } = useTranslation("openhands");
  const { query, add, remove } = backlog;
  const isArchived = useIsArchivedConversation();
  const { conversationId } = useOptionalConversationId();
  const { navigate } = useNavigation();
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

  const [draft, setDraft] = useState("");
  const [titleError, setTitleError] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // One field: the first line is the title, the rest is the description.
  const addDraft = () => {
    const [title, ...rest] = draft.trim().split("\n");
    if (!title.trim()) {
      setTitleError(true);
      return;
    }
    add.mutate(
      { title, description: rest.join("\n") },
      { onSuccess: () => setDraft("") },
    );
  };

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    addDraft();
  };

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
    remove.mutate(item.id);
  };

  const sendNew = async (item: BacklogItem) => {
    setBusyId(item.id);
    let conversationPath: string;
    try {
      const { conversation_id: newConversationId } = await createConversation({
        query: formatBacklogPrompt(item),
        workingDir,
        entryPoint: "conversation_backlog",
      });
      conversationPath = `/conversations/${newConversationId}`;
    } catch (error) {
      displayApiErrorToast(error, t(I18nKey.CONVERSATION$BACKLOG_SEND_FAILED));
      return;
    } finally {
      setBusyId(null);
    }
    displaySuccessToastWithLink(
      t(I18nKey.CONVERSATION$BACKLOG_SENT_NEW),
      t(I18nKey.CONVERSATION$OPEN_CREATED),
      conversationPath,
      () => navigate(conversationPath),
    );
    remove.mutate(item.id);
  };

  const insertIntoInput = (item: BacklogItem) => {
    setMessageToSend(formatBacklogPrompt(item));
    onClose();
  };

  const renderItems = () => {
    if (query.isPending) {
      return (
        <div className="flex flex-col gap-2 p-2" aria-busy="true">
          {[0, 1, 2].map((key) => (
            <div
              key={key}
              className="h-14 animate-pulse rounded-md bg-contrast/5 motion-reduce:animate-none"
            />
          ))}
        </div>
      );
    }
    if (query.isError) {
      return (
        <div role="alert" className="px-4 py-6 text-center text-sm">
          <p className="font-medium text-feedback-error">
            {t(I18nKey.CONVERSATION$BACKLOG_LOAD_ERROR)}
          </p>
          <p className="mt-1 text-muted">{query.error.message}</p>
          <button
            type="button"
            className={cn(SMALL_BUTTON_CLASSNAME, "mt-3")}
            onClick={() => query.refetch()}
          >
            {t(I18nKey.CONVERSATION$BACKLOG_RETRY)}
          </button>
        </div>
      );
    }
    if (!query.data.length) {
      return (
        <p className="px-4 py-6 text-center text-sm text-muted">
          {t(I18nKey.CONVERSATION$BACKLOG_EMPTY)}
        </p>
      );
    }
    return (
      <ul className="flex flex-col divide-y divide-border-subtle p-1">
        {query.data.map((item) => {
          const isBusy = busyId === item.id;
          return (
            <li key={item.id} className="rounded-md p-2.5 hover:bg-contrast/5">
              <p className="text-sm font-medium text-contrast">{item.title}</p>
              {item.description ? (
                <p
                  className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-muted"
                  title={item.description}
                >
                  {item.description}
                </p>
              ) : null}
              <div className="relative mt-2 flex items-center gap-1">
                <button
                  type="button"
                  className={cn(SMALL_BUTTON_CLASSNAME, "rounded-r-none")}
                  disabled={isArchived || isBusy}
                  onClick={() => sendHere(item)}
                  data-testid={`backlog-send-here-${item.id}`}
                >
                  <Play className="size-3" aria-hidden />
                  {t(I18nKey.CONVERSATION$BACKLOG_SEND_HERE)}
                </button>
                <button
                  type="button"
                  className={cn(
                    SMALL_BUTTON_CLASSNAME,
                    "-ml-1 rounded-l-none border-l-0 px-1",
                  )}
                  disabled={isArchived || isBusy}
                  aria-label={t(I18nKey.CONVERSATION$BACKLOG_SEND_OPTIONS)}
                  aria-haspopup="menu"
                  aria-expanded={optionsId === item.id}
                  onClick={() =>
                    setOptionsId((id) => (id === item.id ? null : item.id))
                  }
                  data-testid={`backlog-send-options-${item.id}`}
                >
                  <ChevronDown className="size-3" aria-hidden />
                </button>
                {optionsId === item.id ? (
                  <div
                    role="menu"
                    className="absolute left-0 top-full z-10 mt-1 flex w-56 flex-col rounded-md border border-border-subtle bg-tertiary p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="rounded px-2 py-1.5 text-left text-xs hover:bg-contrast/10"
                      onClick={() => {
                        setOptionsId(null);
                        sendHere(item);
                      }}
                    >
                      {t(I18nKey.CONVERSATION$BACKLOG_SEND_AND_RUN)}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="rounded px-2 py-1.5 text-left text-xs hover:bg-contrast/10"
                      onClick={() => insertIntoInput(item)}
                      data-testid={`backlog-insert-${item.id}`}
                    >
                      {t(I18nKey.CONVERSATION$BACKLOG_INSERT_INTO_INPUT)}
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASSNAME}
                  disabled={isBusy}
                  onClick={() => sendNew(item)}
                  data-testid={`backlog-send-new-${item.id}`}
                >
                  <Plus className="size-3" aria-hidden />
                  {t(I18nKey.CONVERSATION$BACKLOG_SEND_NEW)}
                </button>
                <button
                  type="button"
                  className="ml-auto h-7 rounded-md px-2 text-xs text-feedback-error hover:bg-feedback-error/10"
                  onClick={() => setConfirmId(item.id)}
                  data-testid={`backlog-delete-${item.id}`}
                >
                  {t(I18nKey.BUTTON$DELETE)}
                </button>
              </div>
              {confirmId === item.id ? (
                <div
                  role="alertdialog"
                  className="mt-2 flex items-center gap-2 rounded-md bg-feedback-error/10 px-2 py-1.5 text-xs"
                >
                  <span className="flex-1">
                    {t(I18nKey.CONVERSATION$BACKLOG_DELETE_CONFIRM)}
                  </span>
                  <button
                    type="button"
                    className={SMALL_BUTTON_CLASSNAME}
                    onClick={() => setConfirmId(null)}
                  >
                    {t(I18nKey.BUTTON$CANCEL)}
                  </button>
                  <button
                    type="button"
                    className="h-7 rounded-md bg-feedback-error px-2 text-xs text-contrast-foreground"
                    onClick={() => {
                      setConfirmId(null);
                      remove.mutate(item.id);
                    }}
                    data-testid={`backlog-delete-confirm-${item.id}`}
                  >
                    {t(I18nKey.BUTTON$DELETE)}
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div
      role="dialog"
      aria-label={t(I18nKey.CONVERSATION$BACKLOG)}
      className="absolute right-0 top-full z-50 mt-2 flex max-h-[min(620px,calc(100vh-120px))] w-110 max-w-[calc(100vw-1rem)] flex-col rounded-lg border border-border-subtle bg-base-secondary shadow-lg"
      data-testid="conversation-backlog-panel"
    >
      <header className="flex items-start justify-between gap-2 border-b border-border-subtle px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-contrast">
            {t(I18nKey.CONVERSATION$BACKLOG)}
          </h2>
          <p
            className="truncate font-mono text-xs text-muted"
            title={workingDir}
          >
            {`${workingDir.replace(/[/\\]+$/, "")}/${BACKLOG_FILE_PATH}`}
          </p>
        </div>
        <button
          type="button"
          className="rounded p-1 text-muted hover:bg-contrast/10"
          aria-label={t(I18nKey.BUTTON$CLOSE)}
          onClick={onClose}
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-2 border-b border-border-subtle px-4 py-3"
      >
        <textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setTitleError(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              addDraft();
            }
          }}
          rows={3}
          placeholder={t(I18nKey.CONVERSATION$BACKLOG_NEW_TASK_PLACEHOLDER)}
          aria-label={t(I18nKey.CONVERSATION$BACKLOG_NEW_TASK_PLACEHOLDER)}
          aria-invalid={titleError}
          className={cn(formControlMultilineFieldClassName, "resize-y")}
          data-testid="backlog-new-task"
        />
        <div className="flex items-center justify-between gap-2">
          <span role="alert" className="text-xs text-feedback-error">
            {titleError ? t(I18nKey.CONVERSATION$BACKLOG_TITLE_REQUIRED) : null}
          </span>
          <BrandButton
            type="submit"
            variant="primary"
            className="h-8 min-h-8"
            isDisabled={!query.isSuccess || add.isPending}
            testId="backlog-add-submit"
          >
            {t(I18nKey.BUTTON$ADD)}
          </BrandButton>
        </div>
      </form>
      <div className="min-h-0 overflow-y-auto">{renderItems()}</div>
    </div>
  );
}
