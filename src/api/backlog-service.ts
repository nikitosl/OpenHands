import { RemoteWorkspace } from "@openhands/typescript-client/workspace/remote-workspace";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { resolveAbsoluteAgentServerPath } from "#/api/agent-server-home";
import { randomUUID } from "#/utils/random-uuid";
import { type DropPosition, moveRelative } from "#/utils/move-relative";
import { isSdkHttpError } from "#/utils/sdk-http-error";

/** Backlog file, relative to the conversation's working directory. */
export const BACKLOG_FILE_PATH = ".agent/backlog.json";

/** Files attached to an item live in a folder named after its id. */
const BACKLOG_ATTACHMENTS_DIR = ".agent/backlog-attachments";

/** Stages in order; the agent moves an item through them. */
export const BACKLOG_STAGES = [
  "backlog",
  "developing",
  "mr",
  "deploying",
  "testing",
  "done",
] as const;

export type BacklogStage = (typeof BACKLOG_STAGES)[number];

export interface BacklogStageChange {
  stage: string;
  at: string;
  by: string;
}

export interface BacklogConversation {
  id: string;
  title: string;
  started_at: string;
}

export interface BacklogLink {
  kind: string;
  label: string;
  url: string;
}

export interface BacklogArtifact {
  label: string;
  path?: string;
  url?: string;
}

export interface BacklogItem {
  id: string;
  title: string;
  description: string;
  created_at: string;
  /** Written by the agent; may be a name outside `BACKLOG_STAGES`. */
  stage: string;
  stage_history: BacklogStageChange[];
  conversations: BacklogConversation[];
  links: BacklogLink[];
  artifacts: BacklogArtifact[];
}

export interface BacklogDraft {
  title: string;
  description?: string;
  files?: File[];
}

/** A queued item's new text, the attachments it keeps and the files to add. */
export interface BacklogEdit {
  title: string;
  description: string;
  artifacts: BacklogArtifact[];
  files: File[];
}

export class BacklogFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BacklogFormatError";
  }
}

type RawItem = Record<string, unknown>;
type RawBacklogItem = RawItem & { id: string; title: string };

function isRecord(value: unknown): value is RawItem {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Keeps the entries of an agent-written list that have the required fields. */
function entries<T>(value: unknown, read: (entry: RawItem) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const item = isRecord(entry) ? read(entry) : null;
    return item ? [item] : [];
  });
}

function toItem(raw: RawBacklogItem): BacklogItem {
  return {
    id: raw.id,
    title: raw.title,
    description: text(raw.description),
    created_at: text(raw.created_at),
    stage: text(raw.stage) || "backlog",
    stage_history: entries(raw.stage_history, (entry) =>
      text(entry.stage)
        ? { stage: text(entry.stage), at: text(entry.at), by: text(entry.by) }
        : null,
    ),
    conversations: entries(raw.conversations, (entry) =>
      text(entry.id)
        ? {
            id: text(entry.id),
            title: text(entry.title),
            started_at: text(entry.started_at),
          }
        : null,
    ),
    links: entries(raw.links, (entry) =>
      text(entry.url)
        ? {
            kind: text(entry.kind),
            label: text(entry.label),
            url: text(entry.url),
          }
        : null,
    ),
    artifacts: entries(raw.artifacts, (entry) => {
      if (!text(entry.path) && !text(entry.url)) return null;
      return {
        label: text(entry.label),
        ...(text(entry.path) ? { path: text(entry.path) } : {}),
        ...(text(entry.url) ? { url: text(entry.url) } : {}),
      };
    }),
  };
}

function parseRawItems(fileText: string): RawBacklogItem[] {
  if (!fileText.trim()) return [];

  let data: unknown;
  try {
    data = JSON.parse(fileText);
  } catch {
    throw new BacklogFormatError(`${BACKLOG_FILE_PATH} is not valid JSON.`);
  }
  if (!Array.isArray(data)) {
    throw new BacklogFormatError(`${BACKLOG_FILE_PATH} must be a JSON array.`);
  }

  return data.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      !item.title.trim()
    ) {
      throw new BacklogFormatError(
        `${BACKLOG_FILE_PATH} has an item without an id or title.`,
      );
    }
    return item as RawBacklogItem;
  });
}

export function parseBacklog(fileText: string): BacklogItem[] {
  return parseRawItems(fileText).map(toItem);
}

/**
 * Message sent to the agent: the task itself, then how to keep its backlog
 * item up to date. Several items go out as one numbered list, in the given
 * order. Only the agent changes stages.
 */
export function formatBacklogPrompt(
  itemOrItems: BacklogItem | BacklogItem[],
): string {
  const items = Array.isArray(itemOrItems) ? itemOrItems : [itemOrItems];
  if (items.length === 1) {
    const [item] = items;
    const task = item.description.trim()
      ? `${item.title}\n\n${item.description}`
      : item.title;
    return [
      task,
      "",
      "---",
      `This is backlog item "${item.id}" in ${BACKLOG_FILE_PATH} (in the working directory). Keep that item up to date while you work:`,
      ...trackingRules("Edit only this item"),
    ].join("\n");
  }
  const tasks = items.map((item, index) => {
    const title = `${index + 1}. ${item.title}`;
    if (!item.description.trim()) return title;
    const body = item.description
      .split("\n")
      .map((line) => (line ? `   ${line}` : line))
      .join("\n");
    return `${title}\n\n${body}`;
  });
  const ids = items.map((item) => `"${item.id}"`).join(", ");
  return [
    tasks.join("\n\n"),
    "",
    "---",
    `These are backlog items ${ids} in ${BACKLOG_FILE_PATH} (in the working directory). Keep each of them up to date while you work:`,
    ...trackingRules("Edit only these items"),
  ].join("\n");
}

function trackingRules(scope: string): string[] {
  return [
    `- Set "stage" as the work moves: "developing" (now) → "mr" → "deploying" → "testing" → "done", and append {"stage", "at": ISO time, "by": "agent"} to "stage_history".`,
    `- Add links to "links" as {"kind": "MR" | "Pipeline" | "Deploy" | ..., "label", "url"}.`,
    `- Add results to "artifacts" as {"label", "path"} for files in the working directory or {"label", "url"}.`,
    `${scope} and keep the file a valid JSON array.`,
  ];
}

async function openBacklogFile(workingDir: string) {
  const root = await resolveAbsoluteAgentServerPath(workingDir);
  return {
    root,
    path: `${root}/${BACKLOG_FILE_PATH}`,
    workspace: new RemoteWorkspace(getAgentServerClientOptions({ workingDir })),
  };
}

async function readRawItems(
  workspace: RemoteWorkspace,
  path: string,
): Promise<RawBacklogItem[]> {
  try {
    return parseRawItems(await workspace.downloadAsText(path));
  } catch (error) {
    if (isSdkHttpError(error) && (error as { status: number }).status === 404) {
      return [];
    }
    throw error;
  }
}

/** Writes the agent's raw objects back so fields Canvas does not know survive. */
async function writeRawItems(
  workspace: RemoteWorkspace,
  path: string,
  items: RawItem[],
): Promise<BacklogItem[]> {
  const result = await workspace.uploadText(
    `${JSON.stringify(items, null, 2)}\n`,
    path,
  );
  if (!result.success) {
    throw new Error(result.error || `Failed to write ${BACKLOG_FILE_PATH}.`);
  }
  return parseBacklog(JSON.stringify(items));
}

/** Uploads the files into the item's folder; returns them as artifacts. */
async function uploadAttachments(
  workspace: RemoteWorkspace,
  root: string,
  id: string,
  files: File[],
): Promise<BacklogArtifact[]> {
  return Promise.all(
    files.map(async (file) => {
      const name = file.name.replace(/[/\\]/g, "_");
      const path = `${BACKLOG_ATTACHMENTS_DIR}/${id}/${name}`;
      const result = await workspace.uploadFileObject(file, `${root}/${path}`);
      if (!result.success) {
        throw new Error(result.error || `Failed to attach ${file.name}.`);
      }
      return { label: name, path };
    }),
  );
}

export async function loadBacklog(workingDir: string): Promise<BacklogItem[]> {
  const { workspace, path } = await openBacklogFile(workingDir);
  return (await readRawItems(workspace, path)).map(toItem);
}

/**
 * Every write re-reads the file first so edits made outside Canvas (by the
 * agent or by hand) are not lost.
 */
export async function addBacklogItem(
  workingDir: string,
  draft: BacklogDraft,
): Promise<BacklogItem[]> {
  const title = draft.title.trim();
  if (!title) throw new Error("Backlog item title is required.");

  const { workspace, path, root } = await openBacklogFile(workingDir);
  const now = new Date().toISOString();
  const id = randomUUID();
  const item: BacklogItem = {
    id,
    title,
    description: draft.description?.trim() ?? "",
    created_at: now,
    stage: "backlog",
    stage_history: [{ stage: "backlog", at: now, by: "user" }],
    conversations: [],
    links: [],
    artifacts: await uploadAttachments(workspace, root, id, draft.files ?? []),
  };
  return writeRawItems(workspace, path, [
    { ...item },
    ...(await readRawItems(workspace, path)),
  ]);
}

/** Edits an item the agent has not taken yet; agent fields stay as written. */
export async function updateBacklogItem(
  workingDir: string,
  id: string,
  edit: BacklogEdit,
): Promise<BacklogItem[]> {
  const title = edit.title.trim();
  if (!title) throw new Error("Backlog item title is required.");

  const { workspace, path, root } = await openBacklogFile(workingDir);
  const items = await readRawItems(workspace, path);
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Backlog item ${id} no longer exists.`);
  if (toItem(item).stage !== "backlog") {
    throw new Error(`Backlog item ${id} is already in progress.`);
  }

  const kept = new Set(
    edit.artifacts.map((artifact) => artifact.path ?? artifact.url),
  );
  const added = await uploadAttachments(workspace, root, id, edit.files);
  const addedPaths = new Set(added.map((artifact) => artifact.path));
  item.title = title;
  item.description = edit.description.trim();
  item.artifacts = [
    ...entries(item.artifacts, (entry) => {
      const key = text(entry.path) || text(entry.url);
      return kept.has(key) && !addedPaths.has(text(entry.path)) ? entry : null;
    }),
    ...added,
  ];
  return writeRawItems(workspace, path, items);
}

export async function removeBacklogItem(
  workingDir: string,
  idOrIds: string | string[],
): Promise<BacklogItem[]> {
  const ids = new Set(Array.isArray(idOrIds) ? idOrIds : [idOrIds]);
  const { workspace, path } = await openBacklogFile(workingDir);
  const items = (await readRawItems(workspace, path)).filter(
    (item) => !ids.has(item.id),
  );
  return writeRawItems(workspace, path, items);
}

/** Moves an item next to another one; the file order is the backlog order. */
export async function moveBacklogItem(
  workingDir: string,
  id: string,
  targetId: string,
  position: DropPosition,
): Promise<BacklogItem[]> {
  const { workspace, path } = await openBacklogFile(workingDir);
  const items = await readRawItems(workspace, path);
  for (const required of [id, targetId]) {
    if (!items.some((item) => item.id === required)) {
      throw new Error(`Backlog item ${required} no longer exists.`);
    }
  }
  return writeRawItems(
    workspace,
    path,
    moveRelative(items, (item) => item.id, id, targetId, position),
  );
}

/** Records that the items were sent to a conversation; the stage is the agent's. */
export async function attachBacklogConversation(
  workingDir: string,
  idOrIds: string | string[],
  conversation: { id: string; title?: string },
): Promise<BacklogItem[]> {
  const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
  const { workspace, path } = await openBacklogFile(workingDir);
  const items = await readRawItems(workspace, path);
  const targets = ids.map((id) => {
    const item = items.find((candidate) => candidate.id === id);
    if (!item) throw new Error(`Backlog item ${id} no longer exists.`);
    return item;
  });

  let changed = false;
  for (const item of targets) {
    const conversations = Array.isArray(item.conversations)
      ? item.conversations
      : [];
    if (
      conversations.some(
        (entry) => isRecord(entry) && entry.id === conversation.id,
      )
    ) {
      continue;
    }
    item.conversations = [
      ...conversations,
      {
        id: conversation.id,
        title: conversation.title ?? "",
        started_at: new Date().toISOString(),
      },
    ];
    changed = true;
  }
  if (!changed) return items.map(toItem);
  return writeRawItems(workspace, path, items);
}
