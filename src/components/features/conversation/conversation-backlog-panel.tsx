import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  GitPullRequest,
  MessageSquare,
  Paperclip,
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
import { useDragReorder } from "#/hooks/use-drag-reorder";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { I18nKey } from "#/i18n/declaration";
import { formControlMultilineFieldClassName } from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";
import {
  AttachFilesButton,
  AttachmentChips,
  BACKLOG_SMALL_BUTTON_CLASSNAME,
  filesFromDrop,
} from "./conversation-backlog-attachments";
import { BacklogItemDetails } from "./conversation-backlog-details";
import { BacklogStageBadge } from "./conversation-backlog-stage";

export { BACKLOG_SMALL_BUTTON_CLASSNAME };

/** Compact brand buttons of the selection bar. */
const SELECTION_BUTTON_CLASSNAME = "h-7 min-h-7 px-2.5 text-xs";
const SELECTION_TEXT_BUTTON_CLASSNAME =
  "text-muted underline-offset-2 hover:text-contrast hover:underline";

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
  variant?: "popover" | "inline";
}

export function ConversationBacklogPanel({
  workingDir,
  backlog,
  draft,
  onDraftChange,
  onClose,
  variant = "popover",
}: ConversationBacklogPanelProps) {
  const { t } = useTranslation("openhands");
  const { query, add, remove, move } = backlog;
  const isArchived = useIsArchivedConversation();
  const { navigate } = useNavigation();
  const { busyId, sendHere, sendNew } = useBacklogSend(workingDir, backlog);

  const [titleError, setTitleError] = useState(false);
  const [draftFiles, setDraftFiles] = useState<File[]>([]);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDoneOpen, setIsDoneOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { draggedId, dragSourceProps, dropTargetProps, dropLineClassName } =
    useDragReorder((id, targetId, position) =>
      move.mutate({ id, targetId, position }),
    );

  // Any card can be selected; only "Backlog" cards can be reordered.
  const queued = query.data?.filter((item) => item.stage === "backlog") ?? [];
  const selected = query.data?.filter((item) => selectedIds.has(item.id)) ?? [];

  const toggleIn = (setIds: typeof setSelectedIds) => (id: string) =>
    setIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleSelected = toggleIn(setSelectedIds);
  const toggleExpanded = toggleIn(setExpandedIds);
  const clearSelection = () => {
    setSelectedIds(new Set());
    setIsConfirmingDelete(false);
  };

  const sendSelected = async (sendTo: typeof sendHere) => {
    if (await sendTo(selected)) clearSelection();
  };

  const deleteSelected = () => {
    remove.mutate(selected.map((item) => item.id));
    clearSelection();
  };

  // Alt+Arrow moves a card past its neighbour, as dragging would.
  const handleCardKeyDown = (event: React.KeyboardEvent, id: string) => {
    if (!event.altKey) return;
    const index = queued.findIndex((item) => item.id === id);
    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      move.mutate({ id, targetId: queued[index - 1].id, position: "before" });
    } else if (event.key === "ArrowDown" && index < queued.length - 1) {
      event.preventDefault();
      move.mutate({ id, targetId: queued[index + 1].id, position: "after" });
    }
  };

  // One field: the first line is the title, the rest is the description.
  const addDraft = () => {
    const [title, ...rest] = draft.trim().split("\n");
    if (!title.trim()) {
      setTitleError(true);
      return;
    }
    add.mutate(
      {
        title,
        description: rest.join("\n"),
        ...(draftFiles.length ? { files: draftFiles } : {}),
      },
      {
        onSuccess: () => {
          onDraftChange("");
          setDraftFiles([]);
        },
      },
    );
  };

  const handleAdd = (event: React.FormEvent) => {
    event.preventDefault();
    addDraft();
  };

  // Actions apply to the selected "Backlog" cards; the cards themselves only
  // open details, so a stray click never starts or deletes anything.
  const renderSelectionBar = () => {
    const isBusy = busyId !== null;
    return (
      <div className="border-b border-border-subtle">
        <div
          className="flex min-h-11 flex-wrap items-center gap-1.5 whitespace-nowrap px-4 py-2 text-xs"
          data-testid="backlog-selection-bar"
        >
          {selected.length ? (
            <>
              <span className="font-medium text-contrast">
                {t(I18nKey.CONVERSATION$BACKLOG_SELECTED_COUNT, {
                  count: selected.length,
                })}
              </span>
              <button
                type="button"
                className={cn(SELECTION_TEXT_BUTTON_CLASSNAME, "mr-auto")}
                onClick={clearSelection}
                data-testid="backlog-selection-clear"
              >
                {t(I18nKey.CONVERSATION$BACKLOG_CLEAR_SELECTION)}
              </button>
              <BrandButton
                type="button"
                variant="secondary"
                className={SELECTION_BUTTON_CLASSNAME}
                isDisabled={isArchived || isBusy}
                onClick={() => sendSelected(sendHere)}
                testId="backlog-selection-send-here"
              >
                {t(I18nKey.CONVERSATION$BACKLOG_SEND_HERE)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="primary"
                className={SELECTION_BUTTON_CLASSNAME}
                isDisabled={isBusy}
                onClick={() => sendSelected(sendNew)}
                testId="backlog-selection-send-new"
              >
                {t(I18nKey.CONVERSATION$BACKLOG_SEND_NEW)}
              </BrandButton>
              <BrandButton
                type="button"
                variant="secondary"
                className={cn(
                  SELECTION_BUTTON_CLASSNAME,
                  "text-feedback-error",
                )}
                onClick={() => setIsConfirmingDelete(true)}
                testId="backlog-selection-delete"
              >
                {t(I18nKey.BUTTON$DELETE)}
              </BrandButton>
            </>
          ) : (
            <>
              <span className="mr-auto text-muted">
                {t(I18nKey.CONVERSATION$BACKLOG_SELECT_HINT)}
              </span>
              <button
                type="button"
                className={SELECTION_TEXT_BUTTON_CLASSNAME}
                onClick={() =>
                  setSelectedIds(new Set(queued.map((item) => item.id)))
                }
                data-testid="backlog-select-all"
              >
                {t(I18nKey.CONVERSATION$BACKLOG_SELECT_ALL)}
              </button>
            </>
          )}
        </div>
        {isConfirmingDelete && selected.length ? (
          <div
            role="alertdialog"
            className="flex items-center gap-1.5 bg-feedback-error/10 px-4 py-2 text-xs"
          >
            <span className="flex-1 text-contrast">
              {t(I18nKey.CONVERSATION$BACKLOG_DELETE_MANY_CONFIRM, {
                count: selected.length,
              })}
            </span>
            <BrandButton
              type="button"
              variant="secondary"
              className={SELECTION_BUTTON_CLASSNAME}
              onClick={() => setIsConfirmingDelete(false)}
            >
              {t(I18nKey.BUTTON$CANCEL)}
            </BrandButton>
            <BrandButton
              type="button"
              variant="danger"
              className={SELECTION_BUTTON_CLASSNAME}
              onClick={deleteSelected}
              testId="backlog-selection-delete-confirm"
            >
              {t(I18nKey.BUTTON$DELETE)}
            </BrandButton>
          </div>
        ) : null}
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

  const renderItem = (item: BacklogItem) => {
    const isExpanded = expandedIds.has(item.id);
    // An expanded card is not draggable, so its text can be selected.
    const isDraggable = item.stage === "backlog" && !isExpanded;
    const title = (
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => toggleExpanded(item.id)}
        aria-expanded={isExpanded}
        data-testid={`backlog-item-${item.id}`}
      >
        <ChevronRight
          className={cn(
            "mt-1 size-3 shrink-0 text-muted transition-transform",
            isExpanded && "rotate-90 text-contrast",
          )}
          aria-hidden
        />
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
    );
    return (
      <li
        key={item.id}
        className={cn(
          "rounded-md p-2.5 hover:bg-contrast/5",
          isDraggable && "cursor-grab",
          isExpanded && "bg-contrast/5",
          selectedIds.has(item.id) && "bg-contrast/5",
          draggedId === item.id && "opacity-50",
          dropLineClassName(item.id),
        )}
        data-testid={`backlog-card-${item.id}`}
        data-item-id={item.id}
        {...(isDraggable
          ? {
              ...dragSourceProps(item.id),
              ...dropTargetProps(item.id),
              onKeyDown: (event: React.KeyboardEvent) =>
                handleCardKeyDown(event, item.id),
            }
          : {})}
      >
        <div className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 size-3.5 shrink-0 cursor-pointer"
            checked={selectedIds.has(item.id)}
            onChange={() => toggleSelected(item.id)}
            aria-label={t(I18nKey.CONVERSATION$BACKLOG_SELECT_ITEM, {
              title: item.title,
            })}
            data-testid={`backlog-select-${item.id}`}
          />
          <div className="min-w-0 flex-1">{title}</div>
        </div>
        {renderMeta(item)}
        {isExpanded ? (
          <BacklogItemDetails item={item} update={backlog.update} />
        ) : null}
      </li>
    );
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
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            const files = filesFromDrop(event);
            if (!files.length) return;
            event.preventDefault();
            setDraftFiles((current) => [...current, ...files]);
          }}
          rows={3}
          placeholder={t(I18nKey.CONVERSATION$BACKLOG_NEW_TASK_PLACEHOLDER)}
          aria-label={t(I18nKey.CONVERSATION$BACKLOG_NEW_TASK_PLACEHOLDER)}
          aria-invalid={titleError}
          className={cn(formControlMultilineFieldClassName, "resize-y")}
          data-testid="backlog-new-task"
        />
        <AttachmentChips
          names={draftFiles.map((file) => file.name)}
          onRemove={(index) =>
            setDraftFiles((current) => current.filter((_, i) => i !== index))
          }
        />
        <div className="flex items-center justify-between gap-2">
          <AttachFilesButton
            testId="backlog-new-task-files"
            onFiles={(files) =>
              setDraftFiles((current) => [...current, ...files])
            }
          />
          <span role="alert" className="mr-auto text-xs text-feedback-error">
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
      {queued.length ? renderSelectionBar() : null}
      <div className="min-h-0 overflow-y-auto">{renderItems()}</div>
    </div>
  );
}
