import React, { useEffect, useState } from "react";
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
  const containerRef = useClickOutsideElement<HTMLDivElement>(() =>
    setIsOpen(false),
  );

  // The selected workspace is the repo the user picked; worktree
  // conversations report a temporary working dir instead.
  const workingDir =
    backend.kind === "cloud"
      ? null
      : conversation?.selected_workspace?.trim() ||
        conversation?.workspace?.working_dir?.trim() ||
        null;
  const backlog = useBacklog(workingDir);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (!workingDir) return null;

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center self-center"
    >
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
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
        {backlog.query.data ? (
          <span className="min-w-4 rounded-full bg-contrast/10 px-1.5 py-0.5 text-2xs text-foreground">
            {backlog.query.data.length}
          </span>
        ) : null}
      </button>
      {isOpen ? (
        <ConversationBacklogPanel
          workingDir={workingDir}
          backlog={backlog}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </div>
  );
}
