import { RemoteWorkspace } from "@openhands/typescript-client/workspace/remote-workspace";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { resolveAbsoluteAgentServerPath } from "#/api/agent-server-home";
import { randomUUID } from "#/utils/random-uuid";
import { isSdkHttpError } from "#/utils/sdk-http-error";

/** Backlog file, relative to the conversation's working directory. */
export const BACKLOG_FILE_PATH = ".agent/backlog.json";

export interface BacklogItem {
  id: string;
  title: string;
  description: string;
  created_at: string;
}

export interface BacklogDraft {
  title: string;
  description?: string;
}

export class BacklogFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BacklogFormatError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseBacklog(text: string): BacklogItem[] {
  if (!text.trim()) return [];

  let data: unknown;
  try {
    data = JSON.parse(text);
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
    return {
      id: item.id,
      title: item.title,
      description: typeof item.description === "string" ? item.description : "",
      created_at: typeof item.created_at === "string" ? item.created_at : "",
    };
  });
}

/** Message text sent to the agent for a backlog item. */
export function formatBacklogPrompt(item: BacklogItem): string {
  return item.description.trim()
    ? `${item.title}\n\n${item.description}`
    : item.title;
}

async function openBacklogFile(workingDir: string) {
  const root = await resolveAbsoluteAgentServerPath(workingDir);
  return {
    path: `${root}/${BACKLOG_FILE_PATH}`,
    workspace: new RemoteWorkspace(getAgentServerClientOptions({ workingDir })),
  };
}

async function readItems(
  workspace: RemoteWorkspace,
  path: string,
): Promise<BacklogItem[]> {
  try {
    return parseBacklog(await workspace.downloadAsText(path));
  } catch (error) {
    if (isSdkHttpError(error) && (error as { status: number }).status === 404) {
      return [];
    }
    throw error;
  }
}

async function writeItems(
  workspace: RemoteWorkspace,
  path: string,
  items: BacklogItem[],
): Promise<void> {
  const result = await workspace.uploadText(
    `${JSON.stringify(items, null, 2)}\n`,
    path,
  );
  if (!result.success) {
    throw new Error(result.error || `Failed to write ${BACKLOG_FILE_PATH}.`);
  }
}

export async function loadBacklog(workingDir: string): Promise<BacklogItem[]> {
  const { workspace, path } = await openBacklogFile(workingDir);
  return readItems(workspace, path);
}

/**
 * Add and remove re-read the file first so edits made outside Canvas (by
 * the agent or by hand) are not lost.
 */
export async function addBacklogItem(
  workingDir: string,
  draft: BacklogDraft,
): Promise<BacklogItem[]> {
  const title = draft.title.trim();
  if (!title) throw new Error("Backlog item title is required.");

  const { workspace, path } = await openBacklogFile(workingDir);
  const items = [
    {
      id: randomUUID(),
      title,
      description: draft.description?.trim() ?? "",
      created_at: new Date().toISOString(),
    },
    ...(await readItems(workspace, path)),
  ];
  await writeItems(workspace, path, items);
  return items;
}

export async function removeBacklogItem(
  workingDir: string,
  id: string,
): Promise<BacklogItem[]> {
  const { workspace, path } = await openBacklogFile(workingDir);
  const items = (await readItems(workspace, path)).filter(
    (item) => item.id !== id,
  );
  await writeItems(workspace, path, items);
  return items;
}
