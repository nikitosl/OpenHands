import React, { useState } from "react";
import { ArrowLeft, ExternalLink, Play, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BACKLOG_STAGES, type BacklogItem } from "#/api/backlog-service";
import { AppearancePortal } from "#/components/shared/appearance-portal";
import { useNavigation } from "#/context/navigation-context";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { useBacklogSend } from "#/hooks/use-backlog-send";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import {
  CONVERSATION_SECONDARY_DRAWER_CLOSE_BUTTON_CLASSNAME,
  CONVERSATION_SECONDARY_DRAWER_HEADER_CLASSNAME,
} from "./conversation-secondary-drawer.classes";
import { BACKLOG_SMALL_BUTTON_CLASSNAME } from "./conversation-backlog-panel";
import {
  BACKLOG_STAGE_LABEL_KEYS,
  BacklogStageBadge,
  isKnownStage,
} from "./conversation-backlog-stage";

const ROW_CLASSNAME =
  "flex min-w-0 items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-contrast/5";
const ROW_KEY_CLASSNAME = "w-20 shrink-0 truncate text-xs text-muted";
const ROW_VALUE_LINK_CLASSNAME =
  "min-w-0 flex-1 truncate text-left text-contrast underline-offset-2 hover:underline";

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  empty?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="mt-5">
      <h4 className="mb-2 text-2xs font-semibold uppercase tracking-wide text-muted">
        {title}
      </h4>
      {children ?? <p className="text-xs text-muted">{empty}</p>}
    </section>
  );
}

const formatTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

interface ConversationBacklogDetailsProps {
  drawerRef: React.Ref<HTMLElement>;
  item: BacklogItem;
  workingDir: string;
  backlog: ReturnType<typeof useBacklog>;
  onBack: () => void;
  onClose: () => void;
}

/** Read-only view of one backlog item; only the agent changes its stage. */
export function ConversationBacklogDetails({
  drawerRef,
  item,
  workingDir,
  backlog,
  onBack,
  onClose,
}: ConversationBacklogDetailsProps) {
  const { t } = useTranslation("openhands");
  const { navigate } = useNavigation();
  const isArchived = useIsArchivedConversation();
  const { busyId, sendHere, sendNew } = useBacklogSend(workingDir, backlog);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const isBusy = busyId === item.id;
  const latestConversationId = item.conversations.at(-1)?.id;

  return (
    <AppearancePortal>
      <aside
        ref={drawerRef}
        role="dialog"
        aria-label={item.title}
        className="fixed inset-y-0 right-0 z-50 flex w-120 max-w-full flex-col border-l border-border bg-base-secondary shadow-lg"
        data-testid="conversation-backlog-details"
      >
        <div className={CONVERSATION_SECONDARY_DRAWER_HEADER_CLASSNAME}>
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-contrast/10 hover:text-contrast"
            onClick={onBack}
            data-testid="backlog-details-back"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            {t(I18nKey.CONVERSATION$BACKLOG)}
          </button>
          <span className="flex-1" />
          <button
            type="button"
            className={CONVERSATION_SECONDARY_DRAWER_CLOSE_BUTTON_CLASSNAME}
            aria-label={t(I18nKey.BUTTON$CLOSE)}
            onClick={onClose}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
          <div className="flex items-start gap-2">
            <h3 className="flex-1 text-base font-semibold text-contrast">
              {item.title}
            </h3>
            {isKnownStage(item.stage) ? null : (
              <BacklogStageBadge stage={item.stage} />
            )}
          </div>
          <ol
            className="mt-3 flex gap-1"
            aria-label={t(I18nKey.CONVERSATION$BACKLOG_STAGES_HINT)}
            title={t(I18nKey.CONVERSATION$BACKLOG_STAGES_HINT)}
          >
            {BACKLOG_STAGES.map((stage, index) => {
              const current = BACKLOG_STAGES.indexOf(
                item.stage as (typeof BACKLOG_STAGES)[number],
              );
              return (
                <li
                  key={stage}
                  aria-current={index === current ? "step" : undefined}
                  className={cn(
                    "flex-1 truncate rounded-md border px-1 py-1.5 text-center text-2xs",
                    index === current &&
                      "border-contrast bg-contrast font-semibold text-contrast-foreground",
                    index < current &&
                      "border-transparent bg-contrast/10 text-contrast",
                    index > current && "border-border-subtle text-muted",
                  )}
                  data-testid={`backlog-stage-${stage}`}
                >
                  {t(BACKLOG_STAGE_LABEL_KEYS[stage])}
                </li>
              );
            })}
          </ol>

          {item.description ? (
            <Section title={t(I18nKey.FORM$DESCRIPTION)}>
              <p className="whitespace-pre-wrap text-sm text-contrast">
                {item.description}
              </p>
            </Section>
          ) : null}

          <Section
            title={`${t(I18nKey.SIDEBAR$CONVERSATIONS)} · ${item.conversations.length}`}
            empty={t(I18nKey.CONVERSATION$BACKLOG_NO_CONVERSATIONS)}
          >
            {item.conversations.length ? (
              <ul>
                {item.conversations.map((conversation) => (
                  <li key={conversation.id} className={ROW_CLASSNAME}>
                    <span className={ROW_KEY_CLASSNAME}>
                      {conversation.id === latestConversationId
                        ? t(I18nKey.CONVERSATION$BACKLOG_CURRENT_CONVERSATION)
                        : null}
                    </span>
                    <button
                      type="button"
                      className={ROW_VALUE_LINK_CLASSNAME}
                      onClick={() =>
                        navigate(`/conversations/${conversation.id}`)
                      }
                    >
                      {conversation.title || conversation.id}
                    </button>
                    <span className="shrink-0 text-2xs text-muted">
                      {formatTime(conversation.started_at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : undefined}
          </Section>

          <Section
            title={t(I18nKey.CONVERSATION$BACKLOG_LINKS)}
            empty={t(I18nKey.CONVERSATION$BACKLOG_NO_LINKS)}
          >
            {item.links.length ? (
              <ul>
                {item.links.map((link) => (
                  <li
                    key={`${link.kind}-${link.url}`}
                    className={ROW_CLASSNAME}
                  >
                    <span className={ROW_KEY_CLASSNAME}>{link.kind}</span>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={ROW_VALUE_LINK_CLASSNAME}
                    >
                      {link.label || link.url}
                    </a>
                    <ExternalLink
                      className="size-3 shrink-0 text-muted"
                      aria-hidden
                    />
                  </li>
                ))}
              </ul>
            ) : undefined}
          </Section>

          <Section
            title={t(I18nKey.CONVERSATION$BACKLOG_ARTIFACTS)}
            empty={t(I18nKey.CONVERSATION$BACKLOG_NO_ARTIFACTS)}
          >
            {item.artifacts.length ? (
              <ul>
                {item.artifacts.map((artifact) => (
                  <li
                    key={`${artifact.label}-${artifact.path ?? artifact.url}`}
                    className={ROW_CLASSNAME}
                  >
                    {artifact.url ? (
                      <a
                        href={artifact.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={ROW_VALUE_LINK_CLASSNAME}
                      >
                        {artifact.label || artifact.url}
                      </a>
                    ) : (
                      <>
                        <span className={ROW_KEY_CLASSNAME}>
                          {artifact.label}
                        </span>
                        <code className="min-w-0 flex-1 select-all truncate font-mono text-xs text-contrast">
                          {artifact.path}
                        </code>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : undefined}
          </Section>

          {item.stage_history.length ? (
            <Section title={t(I18nKey.CONVERSATION$BACKLOG_STAGE_HISTORY)}>
              <ol className="ml-1.5 border-l-2 border-border-subtle pl-3">
                {item.stage_history.map((change, index) => (
                  <li
                    key={`${change.stage}-${change.at}-${index}`}
                    className="py-1 text-xs text-muted"
                    data-testid="backlog-history-entry"
                  >
                    <span className="font-medium text-contrast">
                      {isKnownStage(change.stage)
                        ? t(BACKLOG_STAGE_LABEL_KEYS[change.stage])
                        : change.stage}
                    </span>
                    {` · ${formatTime(change.at)}${change.by ? ` · ${change.by}` : ""}`}
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
        </div>

        <footer className="border-t border-border px-4 py-3">
          {isConfirmingDelete ? (
            <div
              role="alertdialog"
              className="flex items-center gap-2 rounded-md bg-feedback-error/10 px-2 py-1.5 text-xs"
            >
              <span className="flex-1">
                {t(I18nKey.CONVERSATION$BACKLOG_DELETE_CONFIRM)}
              </span>
              <button
                type="button"
                className={BACKLOG_SMALL_BUTTON_CLASSNAME}
                onClick={() => setIsConfirmingDelete(false)}
              >
                {t(I18nKey.BUTTON$CANCEL)}
              </button>
              <button
                type="button"
                className="h-7 rounded-md bg-feedback-error px-2 text-xs text-contrast-foreground"
                onClick={() =>
                  backlog.remove.mutate(item.id, { onSuccess: onClose })
                }
                data-testid={`backlog-delete-confirm-${item.id}`}
              >
                {t(I18nKey.BUTTON$DELETE)}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                className={BACKLOG_SMALL_BUTTON_CLASSNAME}
                disabled={isArchived || isBusy}
                onClick={() => sendHere(item)}
              >
                <Play className="size-3" aria-hidden />
                {item.conversations.length
                  ? t(I18nKey.CONVERSATION$BACKLOG_SEND_AGAIN_HERE)
                  : t(I18nKey.CONVERSATION$BACKLOG_SEND_HERE)}
              </button>
              <button
                type="button"
                className={BACKLOG_SMALL_BUTTON_CLASSNAME}
                disabled={isBusy}
                onClick={() => sendNew(item)}
              >
                <Plus className="size-3" aria-hidden />
                {t(I18nKey.CONVERSATION$BACKLOG_SEND_NEW)}
              </button>
              <button
                type="button"
                className="ml-auto h-7 rounded-md px-2 text-xs text-feedback-error hover:bg-feedback-error/10"
                onClick={() => setIsConfirmingDelete(true)}
                data-testid={`backlog-delete-${item.id}`}
              >
                {t(I18nKey.BUTTON$DELETE)}
              </button>
            </div>
          )}
        </footer>
      </aside>
    </AppearancePortal>
  );
}
