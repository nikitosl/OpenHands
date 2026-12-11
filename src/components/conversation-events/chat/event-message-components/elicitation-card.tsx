import React from "react";
import { HttpError } from "@openhands/typescript-client";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { patchConversationInCache } from "#/hooks/mutation/conversation-mutation-utils";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { BrandButton } from "#/components/features/settings/brand-button";
import { I18nKey } from "#/i18n/declaration";
import type {
  ACPElicitationRequestEvent,
  ACPElicitationResponseEvent,
} from "#/types/agent-server/core/events/acp-elicitation-event";
import {
  type ElicitationField,
  formatElicitationAnswer,
  parseElicitationForm,
  splitQuestion,
} from "#/utils/elicitation-form";
import { formControlFieldClassName } from "#/utils/form-control-classes";
import { useEventStore } from "#/stores/use-event-store";
import {
  isACPElicitationRequestEvent,
  isACPElicitationResponseEvent,
} from "#/types/agent-server/type-guards";

type Values = Record<string, string | string[]>;
type Answer = Pick<ACPElicitationResponseEvent, "action" | "content">;

const optionClassName =
  "min-w-0 cursor-pointer rounded-lg border border-control p-3 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus hover:bg-interactive-hover disabled:cursor-wait disabled:opacity-60";

const blockClassName =
  "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-4";

// The headings agents send when the text is in the questions themselves.
const genericMessages = new Set([
  "Please answer the following questions.",
  "Codex needs your input to continue.",
]);

const filled = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.length > 0 : !!value?.trim();

/** Questions answered here whose answer event has not come back yet. */
const answeredLocally = new Set<string>();

/**
 * Whether another question of the same agent (the session's own, or its
 * planner's) still waits for an answer.
 */
const hasOtherOpenQuestion = (request: ACPElicitationRequestEvent) => {
  const { events } = useEventStore.getState();
  const fromPlanner = (event: object) =>
    "isFromPlanningAgent" in event && event.isFromPlanningAgent === true;
  const answered = new Set([
    ...answeredLocally,
    ...events.filter(isACPElicitationResponseEvent).map((e) => e.request_id),
  ]);
  return events.some(
    (event) =>
      isACPElicitationRequestEvent(event) &&
      event.id !== request.id &&
      fromPlanner(event) === fromPlanner(request) &&
      !answered.has(event.id),
  );
};

function FieldHeader({ field }: { field: ElicitationField }) {
  if (!field.title && !field.description) return null;
  return (
    <div className="flex flex-col">
      {field.title && field.kind !== "text" && (
        <span className="text-xs text-muted">{field.title}</span>
      )}
      {field.description && (
        <span className="wrap-anywhere">
          {splitQuestion(field.description).question}
        </span>
      )}
    </div>
  );
}

/**
 * An ACP agent's question (Claude Code's AskUserQuestion, Codex's
 * request_user_input) as a form. The agent waits inside its turn; the answer
 * goes back through the Agent Server, which records it as an
 * `ACPElicitationResponseEvent` that closes the card.
 */
export const ElicitationCard = React.memo(function ElicitationCard({
  request,
  response,
  readOnly = false,
}: {
  request: ACPElicitationRequestEvent;
  response?: ACPElicitationResponseEvent;
  /** A shared, read-only view: the card shows its state but takes no answer. */
  readOnly?: boolean;
}) {
  const { t } = useTranslation("openhands");
  const { conversationId } = useOptionalConversationId();
  const { data: conversation } = useActiveConversation();
  const queryClient = useQueryClient();
  const fields = React.useMemo(
    () => parseElicitationForm(request.requested_schema),
    [request.requested_schema],
  );
  const [values, setValues] = React.useState<Values>({});
  const [sending, setSending] = React.useState(false);
  const [errorKey, setErrorKey] = React.useState<I18nKey>();
  const [saved, setSaved] = React.useState<Answer>();
  const inFlight = React.useRef(false);
  const questionId = React.useId();
  const fieldId = React.useId();
  const closed = response ?? saved;
  const canAnswer = !closed && !readOnly && !!conversationId;
  // Each choice is a block of its own, with the text field after it.
  const blocks = React.useMemo(
    () =>
      fields.reduce<ElicitationField[][]>((groups, field) => {
        const last = groups.at(-1);
        if (
          field.kind === "text" &&
          last?.length === 1 &&
          last[0].kind !== "text"
        ) {
          last.push(field);
        } else {
          groups.push([field]);
        }
        return groups;
      }, []),
    [fields],
  );
  const heading = genericMessages.has(request.message.trim())
    ? undefined
    : splitQuestion(request.message);
  const choices = fields.filter((field) => field.kind !== "text");
  // A single pick-one question is answered by tapping its option.
  const oneTap = choices.length === 1 && choices[0].kind === "single";
  const canSend =
    fields.some((field) => filled(values[field.name])) &&
    fields.every((field) => !field.required || filled(values[field.name]));

  const submit = async (answer: Answer) => {
    if (!canAnswer || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setErrorKey(undefined);
    try {
      await AgentServerConversationService.respondToElicitation(
        conversationId,
        request.id,
        answer,
        conversation?.id === conversationId
          ? {
              conversationUrl: conversation.conversation_url ?? null,
              sessionApiKey: conversation.session_api_key ?? null,
            }
          : undefined,
      );
      setSaved(answer);
      // The sidebar polls slowly; stop showing the session as waiting for an
      // answer now, unless another question is still open, then let the list
      // confirm it with the server.
      answeredLocally.add(request.id);
      if (!hasOtherOpenQuestion(request)) {
        patchConversationInCache(queryClient, conversationId, {
          waiting_for_answer: false,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["user", "conversations"] });
    } catch (error) {
      setErrorKey(
        error instanceof HttpError && error.status === 400
          ? I18nKey.ASK_USER$SUPERSEDED
          : I18nKey.ASK_USER$SEND_FAILED,
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const accept = (extra: Values = {}) => {
    const content = Object.fromEntries(
      Object.entries({ ...values, ...extra })
        .filter(([, value]) => filled(value))
        .map(([name, value]) => [
          name,
          Array.isArray(value) ? value : value.trim(),
        ]),
    );
    void submit({ action: "accept", content });
  };

  const setValue = (name: string, value: string | string[]) =>
    setValues((current) => ({ ...current, [name]: value }));

  const toggle = (name: string, option: string) => {
    const current = (values[name] as string[] | undefined) ?? [];
    setValue(
      name,
      current.includes(option)
        ? current.filter((value) => value !== option)
        : [...current, option],
    );
  };

  const renderField = (field: ElicitationField, index: number) => {
    const id = `${fieldId}-${index}`;
    if (field.kind === "text") {
      return (
        <div key={field.name} className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-muted">
            {field.title ?? field.description}
          </label>
          <input
            id={id}
            type="text"
            value={(values[field.name] as string | undefined) ?? ""}
            onChange={(event) => setValue(field.name, event.target.value)}
            className={formControlFieldClassName}
          />
        </div>
      );
    }
    if (field.kind === "single" && oneTap) {
      return (
        <div key={field.name} className="flex min-w-0 flex-col gap-2">
          <FieldHeader field={field} />
          {field.options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => accept({ [field.name]: option.value })}
              className={optionClassName}
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="font-medium">{option.label}</span>
                {option.description && (
                  <span className="mt-1 block text-muted">
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      );
    }
    const multi = field.kind === "multi";
    return (
      <fieldset key={field.name} className="flex min-w-0 flex-col gap-2">
        <FieldHeader field={field} />
        {multi && (
          <span className="text-xs text-muted">
            {t(I18nKey.ELICITATION$PICK_SEVERAL)}
          </span>
        )}
        {field.options.map((option) => (
          <div key={option.value} className="flex min-w-0 flex-col">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type={multi ? "checkbox" : "radio"}
                name={`${id}-${field.name}`}
                checked={
                  multi
                    ? (
                        (values[field.name] as string[] | undefined) ?? []
                      ).includes(option.value)
                    : values[field.name] === option.value
                }
                onChange={() =>
                  multi
                    ? toggle(field.name, option.value)
                    : setValue(field.name, option.value)
                }
              />
              <span className="font-medium wrap-anywhere">{option.label}</span>
            </label>
            {option.description && (
              <span className="ml-6 text-muted wrap-anywhere">
                {option.description}
              </span>
            )}
          </div>
        ))}
      </fieldset>
    );
  };

  const statusKey = closed
    ? {
        accept: I18nKey.ASK_USER$ANSWERED,
        decline: I18nKey.ELICITATION$SKIPPED,
        cancel: I18nKey.ELICITATION$CANCELLED,
      }[closed.action]
    : I18nKey.ASK_USER$WAITING;

  const labelledBy = heading ? questionId : undefined;
  const headingElement = heading && (
    <h3 id={questionId} className="font-medium wrap-anywhere">
      {heading.question}
    </h3>
  );
  const context = (text?: string) =>
    text && <p className="wrap-anywhere">{text}</p>;
  // Option previews are material to read before answering, so they come
  // first, as plain text, like the rest of the agent's message.
  const previews = (block: ElicitationField[]) =>
    block.flatMap((field) =>
      field.kind === "text"
        ? []
        : field.options
            .filter((option) => option.preview)
            .map((option) => (
              <figure
                key={`${field.name}-${option.value}`}
                className="flex min-w-0 flex-col gap-1"
              >
                <figcaption className="text-muted">{option.label}</figcaption>
                <pre className="font-sans whitespace-pre-wrap wrap-anywhere">
                  {option.preview}
                </pre>
              </figure>
            )),
    );

  return (
    <section
      aria-labelledby={labelledBy}
      data-testid="elicitation-card"
      className="mt-4 flex min-w-0 flex-col gap-3 text-sm text-contrast"
    >
      {context(heading?.context)}
      {canAnswer ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (canSend) accept();
          }}
          className="flex flex-col gap-3"
          aria-busy={sending}
        >
          <fieldset
            disabled={sending}
            aria-labelledby={labelledBy}
            className="flex min-w-0 flex-col gap-3"
          >
            {blocks.map((block, index) => (
              <React.Fragment key={block[0].name}>
                {context(
                  block[0].description &&
                    splitQuestion(block[0].description).context,
                )}
                {previews(block)}
                <div
                  data-testid="elicitation-question"
                  className={blockClassName}
                >
                  {index === 0 && headingElement}
                  {block.map((field) =>
                    renderField(field, fields.indexOf(field)),
                  )}
                </div>
              </React.Fragment>
            ))}
          </fieldset>
          <div className="flex justify-end gap-2">
            <BrandButton
              variant="secondary"
              type="button"
              isDisabled={sending}
              onClick={() => void submit({ action: "decline" })}
            >
              {t(I18nKey.ELICITATION$SKIP)}
            </BrandButton>
            <BrandButton
              variant="primary"
              type="submit"
              isDisabled={sending || !canSend}
              aria-busy={sending}
            >
              {t(I18nKey.ASK_USER$SEND)}
            </BrandButton>
          </div>
        </form>
      ) : (
        <>
          {previews(fields)}
          <div data-testid="elicitation-question" className={blockClassName}>
            {headingElement}
            {closed?.action === "accept" && closed.content && (
              <p className="font-medium wrap-anywhere">
                {formatElicitationAnswer(fields, closed.content)}
              </p>
            )}
            <p className="text-muted" role="status">
              {t(statusKey)}
            </p>
          </div>
        </>
      )}
      {errorKey && (
        <p role="alert" className="text-feedback-error">
          {t(errorKey)}
        </p>
      )}
    </section>
  );
});
