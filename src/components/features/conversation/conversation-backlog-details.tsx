import React, { useState } from "react";
import { ExternalLink, Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import { BACKLOG_STAGES, type BacklogItem } from "#/api/backlog-service";
import { BrandButton } from "#/components/features/settings/brand-button";
import { useNavigation } from "#/context/navigation-context";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { I18nKey } from "#/i18n/declaration";
import {
  formControlFieldClassName,
  formControlMultilineFieldClassName,
} from "#/utils/form-control-classes";
import { cn } from "#/utils/utils";
import {
  AttachFilesButton,
  AttachmentChips,
  BACKLOG_SMALL_BUTTON_CLASSNAME,
} from "./conversation-backlog-attachments";
import {
  BACKLOG_STAGE_LABEL_KEYS,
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
    <section className="mt-4">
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

type BacklogUpdate = ReturnType<typeof useBacklog>["update"];

/** Edit form of a queued item: its text, kept attachments and new files. */
function BacklogItemEditor({
  item,
  update,
  onDone,
}: {
  item: BacklogItem;
  update: BacklogUpdate;
  onDone: () => void;
}) {
  const { t } = useTranslation("openhands");
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);
  const [artifacts, setArtifacts] = useState(item.artifacts);
  const [files, setFiles] = useState<File[]>([]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    update.mutate(
      { id: item.id, edit: { title, description, artifacts, files } },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={save} className="mt-3 flex flex-col gap-2">
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={t(I18nKey.CONVERSATION$BACKLOG_ITEM_TITLE)}
        aria-invalid={!title.trim()}
        className={formControlFieldClassName}
        data-testid="backlog-edit-title"
      />
      <textarea
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        rows={4}
        aria-label={t(I18nKey.FORM$DESCRIPTION)}
        className={cn(formControlMultilineFieldClassName, "resize-y")}
      />
      <AttachmentChips
        names={[
          ...artifacts.map((artifact) => artifact.label || artifact.path || ""),
          ...files.map((file) => file.name),
        ]}
        onRemove={(index) => {
          if (index < artifacts.length) {
            setArtifacts((current) => current.filter((_, i) => i !== index));
          } else {
            const fileIndex = index - artifacts.length;
            setFiles((current) => current.filter((_, i) => i !== fileIndex));
          }
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <AttachFilesButton
          testId="backlog-edit-files"
          onFiles={(added) => setFiles((current) => [...current, ...added])}
        />
        <span className="flex-1" />
        <BrandButton
          type="button"
          variant="secondary"
          className="h-7 min-h-7 px-2.5 text-xs"
          onClick={onDone}
        >
          {t(I18nKey.BUTTON$CANCEL)}
        </BrandButton>
        <BrandButton
          type="submit"
          variant="primary"
          className="h-7 min-h-7 px-2.5 text-xs"
          isDisabled={!title.trim() || update.isPending}
        >
          {t(I18nKey.BUTTON$SAVE)}
        </BrandButton>
      </div>
    </form>
  );
}

/**
 * Everything recorded on one backlog item, shown under its card when the
 * card is expanded. An item the agent has not taken yet can be edited and
 * given files here; other actions live in the panel's selection bar.
 */
export function BacklogItemDetails({
  item,
  update,
}: {
  item: BacklogItem;
  update: BacklogUpdate;
}) {
  const { t } = useTranslation("openhands");
  const { navigate } = useNavigation();
  const [isEditing, setIsEditing] = useState(false);
  const latestConversationId = item.conversations.at(-1)?.id;
  const isQueued = item.stage === "backlog";

  if (isEditing) {
    return (
      <div data-testid={`backlog-details-${item.id}`}>
        <BacklogItemEditor
          item={item}
          update={update}
          onDone={() => setIsEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="mt-3" data-testid={`backlog-details-${item.id}`}>
      {isQueued ? (
        <div className="mb-3 flex gap-1.5">
          <button
            type="button"
            className={BACKLOG_SMALL_BUTTON_CLASSNAME}
            onClick={() => setIsEditing(true)}
          >
            <Pencil className="size-3" aria-hidden />
            {t(I18nKey.BUTTON$EDIT)}
          </button>
          <AttachFilesButton
            testId={`backlog-attach-${item.id}`}
            disabled={update.isPending}
            onFiles={(files) =>
              update.mutate({
                id: item.id,
                edit: {
                  title: item.title,
                  description: item.description,
                  artifacts: item.artifacts,
                  files,
                },
              })
            }
          />
        </div>
      ) : null}
      <ol
        className="flex gap-1"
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
                  onClick={() => navigate(`/conversations/${conversation.id}`)}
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
              <li key={`${link.kind}-${link.url}`} className={ROW_CLASSNAME}>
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
                    <span className={ROW_KEY_CLASSNAME}>{artifact.label}</span>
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
  );
}
