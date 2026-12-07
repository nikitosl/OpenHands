import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  GitPullRequest,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  BACKLOG_FILE_PATH,
  BACKLOG_STAGES,
  type BacklogItem,
} from "#/api/backlog-service";
import { BrandButton } from "#/components/features/settings/brand-button";
import { useNavigation } from "#/context/navigation-context";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { useBacklogSend } from "#/hooks/use-backlog-send";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { I18nKey } from "#/i18n/declaration";
import { formControlMultilineFieldClassName } from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";
import { BacklogStageBadge } from "./conversation-backlog-stage";

export const BACKLOG_SMALL_BUTTON_CLASSNAME = cn(
  "inline-flex h-7 items-center gap-1 rounded-md border border-control px-2 text-xs text-contrast",
  "hover:bg-contrast/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
);

const META_LINK_CLASSNAME =
  "inline-flex min-w-0 items-center gap-1 truncate text-muted underline-offset-2 hover:text-contrast hover:underline";

/** First MR link the agent recorded on the item. */
const findMergeRequestLink = (item: BacklogItem) =>
  item.links.find((link) => link.kind.toLowerCase() === "mr");

/** Latest-stage work first; agent-written stage names we do not know go last. */
const stageOrder = (stage: string) => {
  const index = BACKLOG_STAGES.indexOf(
    stage as (typeof BACKLOG_STAGES)[number],
  );
  return index === -1 ? 0 : index;
};

function BacklogGroup({
  testId,
  label,
  count,
  children,
}: {
  testId: string;
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  if (!count) return null;
  return (
    <section data-testid={testId}>
      <h3 className="px-2.5 pb-1 pt-3 text-2xs font-semibold uppercase tracking-wide text-muted">
        {`${label} · ${count}`}
      </h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

interface ConversationBacklogPanelProps {
  workingDir: string;
  backlog: ReturnType<typeof useBacklog>;
  draft: string;
  onDraftChange: (draft: string) => void;
  /** Absent when the panel is inline (context rail) and cannot be closed. */
  onClose?: () => void;
  onOpenDetails: (id: string) => void;
  variant?: "popover" | "inline";
}

export function ConversationBacklogPanel({
  workingDir,
  backlog,
  draft,
  onDraftChange,
  onClose,
  onOpenDetails,
  variant = "popover",
}: ConversationBacklogPanelProps) {
  const { t } = useTranslation("openhands");
  const { query, add, remove } = backlog;
  const isArchived = useIsArchivedConversation();
  const { navigate } = useNavigation();
  const { busyId, sendHere, sendNew, insertIntoInput } = useBacklogSend(
    workingDir,
    backlog,
  );

  const [titleError, setTitleError] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const [isDoneOpen, setIsDoneOpen] = useState(false);

  // One field: the first line is the title, the rest is the description.
  const addDraft = () => {
    const [title, ...rest] = draft.trim().split("\n");
    if (!title.trim()) {
      setTitleError(true);
      return;
    }
    add.mutate(
      { title, description: rest.join("\n") },
      { onSuccess: () => onDraftChange("") },
    );
  };

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    addDraft();
  };

  const renderSendActions = (item: BacklogItem) => {
    const isBusy = busyId === item.id;
    return (
      <div className="relative mt-2 flex items-center gap-1">
        <button
          type="button"
          className={cn(BACKLOG_SMALL_BUTTON_CLASSNAME, "rounded-r-none")}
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
            BACKLOG_SMALL_BUTTON_CLASSNAME,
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
              onClick={() => {
                insertIntoInput(item);
                onClose?.();
              }}
              data-testid={`backlog-insert-${item.id}`}
            >
              {t(I18nKey.CONVERSATION$BACKLOG_INSERT_INTO_INPUT)}
            </button>
          </div>
        ) : null}
        <button
          type="button"
          className={BACKLOG_SMALL_BUTTON_CLASSNAME}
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
    );
  };

  const renderMeta = (item: BacklogItem) => {
    const mergeRequest = findMergeRequestLink(item);
    const latest = item.conversations.at(-1);
    if (!mergeRequest && !latest && !item.artifacts.length) return null;
    return (
      <div className="mt-1 flex items-center gap-3 text-2xs">
        {mergeRequest ? (
          <a
            href={mergeRequest.url}
            target="_blank"
            rel="noopener noreferrer"
            className={META_LINK_CLASSNAME}
          >
            <GitPullRequest className="size-3 shrink-0" aria-hidden />
            {mergeRequest.label || mergeRequest.url}
          </a>
        ) : null}
        {latest ? (
          <button
            type="button"
            className={META_LINK_CLASSNAME}
            onClick={() => navigate(`/conversations/${latest.id}`)}
          >
            <MessageSquare className="size-3 shrink-0" aria-hidden />
            {latest.title || latest.id}
          </button>
        ) : null}
        {item.artifacts.length ? (
          <span className="inline-flex items-center gap-1 text-muted">
            <Paperclip className="size-3" aria-hidden />
            {item.artifacts.length}
          </span>
        ) : null}
      </div>
    );
  };

  const renderItem = (item: BacklogItem) => (
    <li key={item.id} className="rounded-md p-2.5 hover:bg-contrast/5">
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => onOpenDetails(item.id)}
        data-testid={`backlog-item-${item.id}`}
      >
        <BacklogStageBadge stage={item.stage} />
        <span
          className={cn(
            "text-sm font-medium",
            item.stage === "done" ? "text-muted" : "text-contrast",
          )}
        >
          {item.title}
        </span>
      </button>
      {renderMeta(item)}
      {item.stage === "backlog" ? renderSendActions(item) : null}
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
            className={BACKLOG_SMALL_BUTTON_CLASSNAME}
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
            className={cn(BACKLOG_SMALL_BUTTON_CLASSNAME, "mt-3")}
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
    const inProgress = query.data
      .filter((item) => item.stage !== "backlog" && item.stage !== "done")
      .sort((a, b) => stageOrder(b.stage) - stageOrder(a.stage));
    const queued = query.data.filter((item) => item.stage === "backlog");
    const done = query.data.filter((item) => item.stage === "done");
    return (
      <div className="p-1">
        <BacklogGroup
          testId="backlog-group-in-progress"
          label={t(I18nKey.CONVERSATION$BACKLOG_GROUP_IN_PROGRESS)}
          count={inProgress.length}
        >
          {inProgress.map(renderItem)}
        </BacklogGroup>
        <BacklogGroup
          testId="backlog-group-backlog"
          label={t(I18nKey.CONVERSATION$BACKLOG_STAGE_BACKLOG)}
          count={queued.length}
        >
          {queued.map(renderItem)}
        </BacklogGroup>
        {done.length ? (
          <section>
            <button
              type="button"
              className="flex w-full items-center gap-1 px-2.5 pb-1 pt-3 text-2xs font-semibold uppercase tracking-wide text-muted hover:text-contrast"
              aria-expanded={isDoneOpen}
              onClick={() => setIsDoneOpen((open) => !open)}
              data-testid="backlog-group-done-toggle"
            >
              {isDoneOpen ? (
                <ChevronDown className="size-3" aria-hidden />
              ) : (
                <ChevronRight className="size-3" aria-hidden />
              )}
              {`${t(I18nKey.CONVERSATION$BACKLOG_STAGE_DONE)} · ${done.length}`}
            </button>
            {isDoneOpen ? (
              <ul className="flex flex-col">{done.map(renderItem)}</ul>
            ) : null}
          </section>
        ) : null}
      </div>
    );
  };

  return (
    <div
      role={variant === "popover" ? "dialog" : undefined}
      aria-label={t(I18nKey.CONVERSATION$BACKLOG)}
      className={cn(
        "flex flex-col",
        variant === "popover" &&
          "absolute right-0 top-full z-50 mt-2 max-h-[min(620px,calc(100vh-120px))] w-110 max-w-[calc(100vw-1rem)] rounded-lg border border-border-subtle bg-base-secondary shadow-lg",
      )}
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
        {onClose ? (
          <button
            type="button"
            className="rounded p-1 text-muted hover:bg-contrast/10"
            aria-label={t(I18nKey.BUTTON$CLOSE)}
            onClick={onClose}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </header>
      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-2 border-b border-border-subtle px-4 py-3"
      >
        <textarea
          value={draft}
          onChange={(event) => {
            onDraftChange(event.target.value);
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
