import React from "react";
import { HttpError } from "@openhands/typescript-client";
import { useTranslation } from "react-i18next";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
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
} from "#/utils/elicitation-form";
import { formControlFieldClassName } from "#/utils/form-control-classes";

type Values = Record<string, string | string[]>;
type Answer = Pick<ACPElicitationResponseEvent, "action" | "content">;

const optionClassName =
  "min-w-0 cursor-pointer rounded-lg border border-control p-3 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus hover:bg-interactive-hover disabled:cursor-wait disabled:opacity-60";

const filled = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.length > 0 : !!value?.trim();

function FieldHeader({ field }: { field: ElicitationField }) {
  if (!field.title && !field.description) return null;
  return (
    <div className="flex flex-col">
      {field.title && field.kind !== "text" && (
        <span className="text-xs text-muted">{field.title}</span>
      )}
      {field.description && (
        <span className="wrap-anywhere">{field.description}</span>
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

  return (
    <section
      aria-labelledby={questionId}
      data-testid="elicitation-card"
      className="mt-4 min-w-0 rounded-xl border border-border bg-surface p-4 text-sm text-contrast"
    >
      <h3 id={questionId} className="mb-3 font-medium wrap-anywhere">
        {request.message}
      </h3>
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
            aria-labelledby={questionId}
            className="flex min-w-0 flex-col gap-4"
          >
            {fields.map(renderField)}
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
        <div className="flex flex-col gap-2">
          {closed?.action === "accept" && closed.content && (
            <p className="font-medium wrap-anywhere">
              {formatElicitationAnswer(fields, closed.content)}
            </p>
          )}
          <p className="text-muted" role="status">
            {t(statusKey)}
          </p>
        </div>
      )}
      {errorKey && (
        <p role="alert" className="mt-3 text-feedback-error">
          {t(errorKey)}
        </p>
      )}
    </section>
  );
});
