import { BaseEvent } from "../base/event";

/**
 * One field of an ACP form elicitation, as the ACP server sent it: a
 * `string` with `oneOf` options (pick one), an `array` whose `items.anyOf`
 * are the options (pick several), or a free-text `string`. Read defensively
 * by `parseElicitationForm`.
 */
export interface ACPElicitationOption {
  const: string;
  title?: string;
  description?: string;
  _meta?: Record<string, unknown>;
}

export interface ACPElicitationProperty {
  type: string;
  title?: string;
  description?: string;
  oneOf?: ACPElicitationOption[];
  items?: { anyOf?: ACPElicitationOption[] };
  [key: string]: unknown;
}

export interface ACPElicitationSchema {
  type?: "object";
  title?: string;
  properties?: Record<string, ACPElicitationProperty>;
  required?: string[];
}

export type ACPElicitationValue = string | number | boolean | string[];

/**
 * ACPElicitationRequestEvent — an ACP agent (Claude Code's AskUserQuestion,
 * Codex's request_user_input) asks the person to fill in a form. The agent's
 * turn waits until an `ACPElicitationResponseEvent` answers it.
 */
export interface ACPElicitationRequestEvent extends BaseEvent {
  kind: "ACPElicitationRequestEvent";
  source: "agent";
  message: string;
  requested_schema: ACPElicitationSchema;
  tool_call_id?: string | null;
}

/**
 * ACPElicitationResponseEvent — how the question ended: `accept` with the
 * form's `content`, `decline` when the person skipped it, `cancel` when it
 * was withdrawn (interrupt, a new message, a restart).
 */
export interface ACPElicitationResponseEvent extends BaseEvent {
  kind: "ACPElicitationResponseEvent";
  source: "user";
  request_id: string;
  action: "accept" | "decline" | "cancel";
  content?: Record<string, ACPElicitationValue> | null;
}
