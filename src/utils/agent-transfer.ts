import { AgentServerClient } from "@openhands/typescript-client/clients";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import EventService from "#/api/event-service/event-service.api";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { SendMessageRequest } from "#/api/conversation-service/agent-server-conversation-service.types";
import type { MessageEvent, OpenHandsEvent } from "#/types/agent-server/core";
import { isMessageEvent } from "#/types/agent-server/type-guards";

/** How long the old agent gets to refresh its handoff before the switch. */
export const HANDOFF_WAIT_TIMEOUT_MS = 3 * 60_000;
const HANDOFF_POLL_MS = 2000;
/** The server's cli-continues run may download and build the tool first. */
const SESSION_SUMMARY_TIMEOUT_MS = 150_000;
/** Keeps a long session summary from crowding out the rest of the message. */
const SESSION_SUMMARY_MAX_CHARS = 40_000;
/** Statuses in which the old agent is still working on the handoff request. */
const BUSY_STATUSES = new Set(["running", "waiting_for_confirmation"]);

/** Asks the old agent to bring its handoff up to date before it is stopped. */
export function buildHandoffRequestPrompt(toAgent: string): string {
  return [
    `The user is moving this task to another agent ("${toAgent}") in a new session.`,
    "Stop the current work and update the task's handoff file (`.agent/tasks/<task-slug>/handoff.md`):",
    "what was done, files changed, what was verified, the current state, and the next concrete step.",
    "Then reply with the handoff file's path and a short summary. Do not start anything else.",
  ].join("\n");
}

const textOf = (event: MessageEvent) =>
  (event.llm_message?.content ?? [])
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n");

const imagesOf = (event: MessageEvent) =>
  (event.llm_message?.content ?? []).flatMap((part) =>
    part.type === "image" ? part.image_urls : [],
  );

/**
 * The first message of the new session: what it continues, the handoff, and
 * every user message of the old session verbatim (links, uploaded file paths)
 * with their images attached in order.
 */
export function buildAgentTransferMessage(input: {
  sourceTitle: string;
  fromAgent: string;
  toAgent: string;
  handoffReply: string | null;
  userMessages: MessageEvent[];
  /** cli-continues summary of the old agent's own session, if available. */
  sessionSummary?: string | null;
}): SendMessageRequest {
  const imageUrls: string[] = [];
  const messages = input.userMessages.map((event, index) => {
    const images = imagesOf(event);
    const firstImage = imageUrls.length + 1;
    imageUrls.push(...images);
    const imageNote =
      images.length === 0
        ? ""
        : `\n\n[Attached: image ${firstImage}${images.length > 1 ? `–${imageUrls.length}` : ""}]`;
    return `### Message ${index + 1} (${event.timestamp})\n\n${textOf(event)}${imageNote}`;
  });

  const handoff = input.handoffReply
    ? `The previous agent updated the handoff and replied:\n\n${input.handoffReply}`
    : "The previous agent did not confirm a handoff update. Find the task's handoff under `.agent/tasks/*/handoff.md` and check it against the workspace.";

  const summary = input.sessionSummary
    ? input.sessionSummary.length > SESSION_SUMMARY_MAX_CHARS
      ? `${input.sessionSummary.slice(0, SESSION_SUMMARY_MAX_CHARS)}\n\n[summary truncated]`
      : input.sessionSummary
    : null;

  const text = [
    `Continue the task from the previous session "${input.sourceTitle}" (${input.fromAgent} → ${input.toAgent}).`,
    "The previous session has been stopped. Read the handoff, reconcile it with the workspace, and continue from the recorded next step.",
    `## Handoff\n\n${handoff}`,
    ...(summary
      ? [
          `## Previous session summary (tool activity, files, decisions)\n\n${summary}`,
        ]
      : []),
    `## User messages from the previous session (verbatim, oldest first)\n\n${messages.join("\n\n")}`,
  ].join("\n\n");

  const message: SendMessageRequest = {
    role: "user",
    content: [{ type: "text", text }],
  };
  if (imageUrls.length > 0) {
    message.content.push({ type: "image", image_urls: imageUrls });
  }
  return message;
}

/**
 * The agent server's cli-continues summary of the conversation's own agent
 * session (Claude Code, Codex, OpenCode), or null when it has none.
 */
export async function loadAgentSessionSummary(
  conversationId: string,
): Promise<string | null> {
  const { host, apiKey } = getAgentServerClientOptions();
  const client = new AgentServerClient({
    host,
    apiKey,
    timeout: SESSION_SUMMARY_TIMEOUT_MS,
  });
  try {
    const data = await client.get<{ markdown?: unknown }>(
      `/api/conversations/${conversationId}/agent_handoff`,
      {
        acceptableStatusCodes: new Set([200]),
        responseType: "json",
        timeoutSeconds: Math.floor(SESSION_SUMMARY_TIMEOUT_MS / 1000),
      },
    );
    return typeof data?.markdown === "string" && data.markdown.trim()
      ? data.markdown
      : null;
  } catch {
    return null;
  }
}

/** Every user message of a conversation, oldest first, across all pages. */
export async function loadUserMessages(
  conversationId: string,
): Promise<MessageEvent[]> {
  const messages: MessageEvent[] = [];
  let pageId: string | undefined;
  do {
    const page = await EventService.searchEvents(conversationId, null, null, {
      kind: "MessageEvent",
      source: "user",
      sortOrder: "TIMESTAMP",
      ...(pageId ? { pageId } : {}),
    });
    messages.push(
      ...page.items.filter((event: OpenHandsEvent) => isMessageEvent(event)),
    );
    pageId = page.next_page_id ?? undefined;
  } while (pageId);
  return messages;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/**
 * Waits until the old agent has answered the handoff request (an agent
 * message after `sentAt`) and stopped working. Returns that answer, or null on
 * timeout or abort.
 */
export async function waitForHandoffReply(
  conversationId: string,
  sentAt: string,
  {
    signal,
    timeoutMs = HANDOFF_WAIT_TIMEOUT_MS,
    pollMs = HANDOFF_POLL_MS,
  }: { signal: AbortSignal; timeoutMs?: number; pollMs?: number },
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (!signal.aborted && Date.now() < deadline) {
    await sleep(pollMs, signal);
    if (signal.aborted) break;
    try {
      const [page, conversation] = await Promise.all([
        EventService.searchEvents(conversationId, null, null, {
          kind: "MessageEvent",
          source: "agent",
          sortOrder: "TIMESTAMP_DESC",
          timestampGte: sentAt,
          limit: 1,
        }),
        AgentServerConversationService.getRuntimeConversation(
          conversationId,
          null,
        ),
      ]);
      const reply = page.items.find((event: OpenHandsEvent) =>
        isMessageEvent(event),
      );
      if (reply && !BUSY_STATUSES.has(conversation.status)) {
        return textOf(reply);
      }
    } catch {
      // A failed poll is retried until the deadline.
    }
  }
  return null;
}
