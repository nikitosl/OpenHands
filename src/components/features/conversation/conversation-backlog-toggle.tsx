import React, { useEffect, useRef, useState } from "react";
import { ListTodo } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBacklog } from "#/hooks/query/use-backlog";
import { useClickOutsideElement } from "#/hooks/use-click-outside-element";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import {
  formControlBorderClassName,
  formControlMutedHoverClassName,
  formControlTransitionClassName,
} from "#/utils/form-control-classes";
import { ConversationBacklogDetails } from "./conversation-backlog-details";
import { ConversationBacklogPanel } from "./conversation-backlog-panel";

/** Same 28px header button as Git actions. */
const BACKLOG_BUTTON_CLASSNAME = cn(
  "inline-flex h-7 min-h-7 w-fit shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2.5",
  "rounded-md text-xs font-normal leading-none",
  formControlBorderClassName,
  formControlTransitionClassName,
  "text-muted",
  formControlMutedHoverClassName,
);

/**
 * Header control left of Git actions: opens the backlog of the
 * conversation's workspace (`.agent/backlog.json`). Local backends only.
 */
export function ConversationBacklogToggle() {
  const { t } = useTranslation("openhands");
  const { backend } = useActiveBackend();
  const { data: conversation } = useActiveConversation();
  const [isOpen, setIsOpen] = useState(false);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  // Lives here, not in the panel, so closing the panel keeps unsent text.
  const [draft, setDraft] = useState("");
  // The details drawer is portaled out of this container; clicks in it are not "outside".
  const detailsRef = useRef<HTMLElement>(null);
  const containerRef = useClickOutsideElement<HTMLDivElement>(
    () => setIsOpen(false),
    detailsRef,
  );

  // The selected workspace is the repo the user picked; worktree
  // conversations report a temporary working dir instead.
  const workingDir =
    backend.kind === "cloud"
      ? null
      : conversation?.selected_workspace?.trim() ||
        conversation?.workspace?.working_dir?.trim() ||
        null;
  const backlog = useBacklog(workingDir, {
    poll: isOpen || detailsId !== null,
  });
  const details = backlog.query.data?.find((item) => item.id === detailsId);
  const openCount = backlog.query.data?.filter(
    (item) => item.stage !== "done",
  ).length;

  useEffect(() => {
    if (!isOpen && !detailsId) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      setDetailsId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, detailsId]);

  if (!workingDir) return null;

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center self-center"
    >
      <button
        type="button"
        onClick={() => {
          setDetailsId(null);
          if (!isOpen) backlog.query.refetch();
          setIsOpen((open) => !open);
        }}
        className={cn(
          BACKLOG_BUTTON_CLASSNAME,
          isOpen && "bg-contrast/10 text-foreground",
        )}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        data-testid="conversation-backlog-toggle"
      >
        <ListTodo className="size-4 shrink-0" size={16} aria-hidden />
        <span className="whitespace-nowrap">
          {t(I18nKey.CONVERSATION$BACKLOG)}
        </span>
        {openCount !== undefined ? (
          <span className="min-w-4 rounded-full bg-contrast/10 px-1.5 py-0.5 text-2xs text-foreground">
            {openCount}
          </span>
        ) : null}
      </button>
      {isOpen ? (
        <ConversationBacklogPanel
          workingDir={workingDir}
          backlog={backlog}
          draft={draft}
          onDraftChange={setDraft}
          onClose={() => setIsOpen(false)}
          onOpenDetails={(id) => {
            setIsOpen(false);
            setDetailsId(id);
          }}
        />
      ) : null}
      {details ? (
        <ConversationBacklogDetails
          drawerRef={detailsRef}
          item={details}
          workingDir={workingDir}
          backlog={backlog}
          onBack={() => {
            setDetailsId(null);
            setIsOpen(true);
          }}
          onClose={() => {
            setDetailsId(null);
            setIsOpen(true);
          }}
        />
      ) : null}
    </div>
  );
}
