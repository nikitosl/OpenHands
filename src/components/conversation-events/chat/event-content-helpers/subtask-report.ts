import { MessageEvent } from "#/types/agent-server/core";

// The agent-server posts this into a lead conversation each time a delegated
// child's run ends (`_report_run_to_parent`): `[subtask] {json}`, a blank
// line, then the child's final response. Keep in sync with the SDK.
const SUBTASK_REPORT_PREFIX = "[subtask] ";

export interface SubtaskReport {
  conversationId: string;
  title: string | null;
  agent: string | null;
  status: string;
  result: string;
}

/**
 * The child's report when `event` is one; `null` for any other message,
 * including a user's own message that merely starts with the prefix.
 */
export function parseSubtaskReport(event: MessageEvent): SubtaskReport | null {
  if (!event.sender?.startsWith("conversation:")) return null;
  const [part] = event.llm_message.content;
  if (part?.type !== "text" || !part.text.startsWith(SUBTASK_REPORT_PREFIX)) {
    return null;
  }
  const body = part.text.slice(SUBTASK_REPORT_PREFIX.length);
  const lineEnd = body.indexOf("\n");
  const headerText = lineEnd === -1 ? body : body.slice(0, lineEnd);
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(headerText);
  } catch {
    return null;
  }
  if (typeof header.conversation_id !== "string") return null;
  return {
    conversationId: header.conversation_id,
    title: typeof header.title === "string" ? header.title : null,
    agent: typeof header.agent === "string" ? header.agent : null,
    status: typeof header.status === "string" ? header.status : "",
    result: lineEnd === -1 ? "" : body.slice(lineEnd + 1).trim(),
  };
}
