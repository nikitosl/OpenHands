import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetActiveStoreForTests,
  setActiveSelection,
  setRegisteredBackends,
} from "#/api/backend-registry/active-store";
import { clearAgentServerHomeDirCache } from "#/api/agent-server-home";
import {
  BacklogFormatError,
  addBacklogItem,
  attachBacklogConversation,
  formatBacklogPrompt,
  loadBacklog,
  moveBacklogItem,
  parseBacklog,
  removeBacklogItem,
  updateBacklogItem,
} from "#/api/backlog-service";

const downloadAsTextMock = vi.fn();
const uploadTextMock = vi.fn();
const uploadFileObjectMock = vi.fn();
const getHomeMock = vi.fn();

vi.mock("@openhands/typescript-client/workspace/remote-workspace", () => ({
  RemoteWorkspace: vi.fn(function RemoteWorkspaceMock() {
    return {
      downloadAsText: downloadAsTextMock,
      uploadText: uploadTextMock,
      uploadFileObject: uploadFileObjectMock,
    };
  }),
}));

vi.mock("@openhands/typescript-client/clients", () => ({
  FileClient: vi.fn(function FileClientMock() {
    return { getHome: getHomeMock };
  }),
}));

function notFound() {
  return Object.assign(new Error("HTTP 404: Not Found"), {
    name: "HttpError",
    status: 404,
  });
}

const ITEM = {
  id: "a1",
  title: "Fix login",
  description: "Users see 500",
  created_at: "2026-12-03T10:00:00.000Z",
};

const EMPTY_TRACKING = {
  stage: "backlog",
  stage_history: [],
  conversations: [],
  links: [],
  artifacts: [],
};

const TRACKED = {
  ...ITEM,
  stage: "mr",
  stage_history: [
    { stage: "developing", at: "2026-12-03T11:00:00.000Z", by: "agent" },
    { stage: "mr", at: "2026-12-03T12:00:00.000Z", by: "agent" },
  ],
  conversations: [
    {
      id: "conv-1",
      title: "Login fix",
      started_at: "2026-12-03T11:00:00.000Z",
    },
  ],
  links: [{ kind: "MR", label: "!42 fix login", url: "https://git/mr/42" }],
  artifacts: [
    { label: "Test report", path: "reports/login.md" },
    { label: "Screenshot", url: "https://files/shot.png" },
  ],
};

describe("parseBacklog", () => {
  it("reads items with stages, conversations, links and artifacts", () => {
    expect(parseBacklog(JSON.stringify([TRACKED]))).toEqual([TRACKED]);
  });

  it("reads an item in the old format as a backlog item", () => {
    expect(parseBacklog(JSON.stringify([ITEM]))).toEqual([
      { ...ITEM, ...EMPTY_TRACKING },
    ]);
  });

  it("treats an empty file as an empty backlog", () => {
    expect(parseBacklog("  \n")).toEqual([]);
  });

  it("defaults a missing description to an empty string", () => {
    const { description: _omit, ...withoutDescription } = ITEM;
    expect(parseBacklog(JSON.stringify([withoutDescription]))).toEqual([
      { ...ITEM, ...EMPTY_TRACKING, description: "" },
    ]);
  });

  it("keeps an unknown stage name as written by the agent", () => {
    const [item] = parseBacklog(JSON.stringify([{ ...ITEM, stage: "review" }]));
    expect(item.stage).toBe("review");
  });

  it("skips malformed optional entries instead of failing", () => {
    const [item] = parseBacklog(
      JSON.stringify([
        {
          ...TRACKED,
          stage_history: [...TRACKED.stage_history, { at: "x" }, "mr"],
          conversations: [...TRACKED.conversations, { title: "no id" }],
          links: [...TRACKED.links, { kind: "MR", label: "no url" }],
          artifacts: [...TRACKED.artifacts, { label: "nothing" }],
        },
      ]),
    );
    expect(item).toEqual(TRACKED);
  });

  it.each([
    ["invalid JSON", "{not json"],
    ["a non-array", JSON.stringify({ items: [] })],
    ["an item without a title", JSON.stringify([{ id: "a1" }])],
  ])("rejects %s", (_label, text) => {
    expect(() => parseBacklog(text)).toThrow(BacklogFormatError);
  });
});

describe("formatBacklogPrompt", () => {
  const item = { ...ITEM, ...EMPTY_TRACKING };

  it("starts with the title and description", () => {
    expect(formatBacklogPrompt(item)).toMatch(/^Fix login\n\nUsers see 500\n/);
  });

  it("starts with the title alone when there is no description", () => {
    expect(formatBacklogPrompt({ ...item, description: "" })).toMatch(
      /^Fix login\n\n---\n/,
    );
  });

  it("tells the agent which item to track and how", () => {
    const prompt = formatBacklogPrompt(item);

    expect(prompt).toContain("a1");
    expect(prompt).toContain(".agent/backlog.json");
    for (const stage of ["developing", "mr", "deploying", "testing", "done"]) {
      expect(prompt).toContain(stage);
    }
    expect(prompt).toMatch(/links/);
    expect(prompt).toMatch(/artifacts/);
  });
});

describe("formatBacklogPrompt for several items", () => {
  const first = { ...ITEM, ...EMPTY_TRACKING };
  const second = {
    ...ITEM,
    ...EMPTY_TRACKING,
    id: "b2",
    title: "Add logout",
    description: "",
  };

  it("lists the tasks in the given order", () => {
    expect(formatBacklogPrompt([first, second])).toMatch(
      /^1\. Fix login\n\n {3}Users see 500\n\n2\. Add logout\n\n---\n/,
    );
  });

  it("tells the agent to track every listed item", () => {
    const prompt = formatBacklogPrompt([first, second]);

    expect(prompt).toContain('"a1", "b2"');
    expect(prompt).toContain(".agent/backlog.json");
    expect(prompt).toMatch(/Edit only these items/);
  });

  it("keeps the single-item message for one item", () => {
    expect(formatBacklogPrompt([first])).toBe(formatBacklogPrompt(first));
  });
});

describe("backlog file access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetActiveStoreForTests();
    clearAgentServerHomeDirCache();
    setRegisteredBackends([
      {
        id: "local-1",
        name: "Local",
        host: "http://127.0.0.1:18000",
        apiKey: "local-key",
        kind: "local",
      },
    ]);
    setActiveSelection({ backendId: "local-1" });
    getHomeMock.mockResolvedValue({ home: "/Users/test" });
    uploadTextMock.mockResolvedValue({ success: true });
    uploadFileObjectMock.mockResolvedValue({ success: true });
  });

  it("loads .agent/backlog.json from the working directory", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    await expect(loadBacklog("/repo")).resolves.toEqual([
      { ...ITEM, ...EMPTY_TRACKING },
    ]);
    expect(downloadAsTextMock).toHaveBeenCalledWith(
      "/repo/.agent/backlog.json",
    );
  });

  it("resolves a relative working directory against the server home", async () => {
    downloadAsTextMock.mockResolvedValue("[]");

    await loadBacklog("workspace/project");

    expect(downloadAsTextMock).toHaveBeenCalledWith(
      "/Users/test/workspace/project/.agent/backlog.json",
    );
  });

  it("returns an empty backlog when the file does not exist", async () => {
    downloadAsTextMock.mockRejectedValue(notFound());

    await expect(loadBacklog("/repo")).resolves.toEqual([]);
  });

  it("propagates other download errors", async () => {
    downloadAsTextMock.mockRejectedValue(new Error("boom"));

    await expect(loadBacklog("/repo")).rejects.toThrow("boom");
  });

  it("prepends a new backlog-stage item and keeps existing items as written", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    const items = await addBacklogItem("/repo", {
      title: "  Add tests ",
      description: " later ",
    });

    const written = JSON.parse(uploadTextMock.mock.calls[0][0]);
    expect(uploadTextMock.mock.calls[0][1]).toBe("/repo/.agent/backlog.json");
    expect(written).toHaveLength(2);
    expect(written[0]).toMatchObject({
      title: "Add tests",
      description: "later",
      stage: "backlog",
      stage_history: [{ stage: "backlog", at: expect.any(String), by: "user" }],
      conversations: [],
      links: [],
      artifacts: [],
    });
    expect(written[0].id).toEqual(expect.any(String));
    expect(written[0].id).not.toBe(ITEM.id);
    expect(written[1]).toEqual(ITEM);
    expect(items).toEqual(parseBacklog(JSON.stringify(written)));
  });

  it("creates the file when adding to a missing backlog", async () => {
    downloadAsTextMock.mockRejectedValue(notFound());

    const items = await addBacklogItem("/repo", { title: "First" });

    expect(items).toEqual([expect.objectContaining({ title: "First" })]);
    expect(uploadTextMock).toHaveBeenCalledOnce();
  });

  it("rejects an empty title without writing", async () => {
    await expect(addBacklogItem("/repo", { title: "   " })).rejects.toThrow();
    expect(uploadTextMock).not.toHaveBeenCalled();
  });

  it("does not overwrite a malformed file", async () => {
    downloadAsTextMock.mockResolvedValue("{broken");

    await expect(addBacklogItem("/repo", { title: "X" })).rejects.toThrow(
      BacklogFormatError,
    );
    expect(uploadTextMock).not.toHaveBeenCalled();
  });

  it("removes an item by id and keeps the others exactly as written", async () => {
    const other = { ...TRACKED, id: "b2", agent_notes: "kept" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM, other]));

    await expect(removeBacklogItem("/repo", "a1")).resolves.toEqual(
      parseBacklog(JSON.stringify([other])),
    );
    expect(uploadTextMock).toHaveBeenCalledWith(
      `${JSON.stringify([other], null, 2)}\n`,
      "/repo/.agent/backlog.json",
    );
  });

  it("removes several items in one write", async () => {
    const b = { ...ITEM, id: "b2" };
    const c = { ...TRACKED, id: "c3" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM, b, c]));

    await removeBacklogItem("/repo", ["a1", "c3"]);

    expect(uploadTextMock).toHaveBeenCalledTimes(1);
    expect(uploadTextMock).toHaveBeenCalledWith(
      `${JSON.stringify([b], null, 2)}\n`,
      "/repo/.agent/backlog.json",
    );
  });

  it("moves an item before or after another and keeps everything else as written", async () => {
    const b = { ...ITEM, id: "b2", agent_notes: "kept" };
    const c = { ...TRACKED, id: "c3" };
    const d = { ...ITEM, id: "d4" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM, b, c, d]));

    await moveBacklogItem("/repo", "d4", "b2", "before");
    expect(
      JSON.parse(uploadTextMock.mock.calls[0][0]).map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual(["a1", "d4", "b2", "c3"]);
    expect(JSON.parse(uploadTextMock.mock.calls[0][0])[2]).toEqual(b);

    await moveBacklogItem("/repo", "a1", "c3", "after");
    expect(
      JSON.parse(uploadTextMock.mock.calls[1][0]).map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual(["b2", "c3", "a1", "d4"]);
  });

  it("does not write when a moved item is gone", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    await expect(
      moveBacklogItem("/repo", "a1", "gone", "before"),
    ).rejects.toThrow();
    expect(uploadTextMock).not.toHaveBeenCalled();
  });

  it("attaches one conversation to several items in one write", async () => {
    const b = { ...ITEM, id: "b2" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM, b]));

    await attachBacklogConversation("/repo", ["a1", "b2"], { id: "conv-9" });

    expect(uploadTextMock).toHaveBeenCalledTimes(1);
    const written = JSON.parse(uploadTextMock.mock.calls[0][0]);
    for (const item of written) {
      expect(item.conversations).toEqual([
        { id: "conv-9", title: "", started_at: expect.any(String) },
      ]);
    }
  });

  it("attaches a conversation without touching the stage or agent fields", async () => {
    const raw = { ...TRACKED, agent_notes: "kept" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([raw]));

    const items = await attachBacklogConversation("/repo", "a1", {
      id: "conv-2",
      title: "Second try",
    });

    const [written] = JSON.parse(uploadTextMock.mock.calls[0][0]);
    expect(written).toEqual({
      ...raw,
      conversations: [
        ...raw.conversations,
        { id: "conv-2", title: "Second try", started_at: expect.any(String) },
      ],
    });
    expect(items[0].stage).toBe("mr");
  });

  it("adds a conversations list to an old-format item", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    await attachBacklogConversation("/repo", "a1", { id: "conv-2" });

    const [written] = JSON.parse(uploadTextMock.mock.calls[0][0]);
    expect(written).toEqual({
      ...ITEM,
      conversations: [
        { id: "conv-2", title: "", started_at: expect.any(String) },
      ],
    });
  });

  it("does not attach the same conversation twice", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([TRACKED]));

    await attachBacklogConversation("/repo", "a1", { id: "conv-1" });

    expect(uploadTextMock).not.toHaveBeenCalled();
  });

  it("fails to attach to a missing item without writing", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    await expect(
      attachBacklogConversation("/repo", "gone", { id: "conv-2" }),
    ).rejects.toThrow();
    expect(uploadTextMock).not.toHaveBeenCalled();
  });

  it("fails when the upload reports an error", async () => {
    downloadAsTextMock.mockResolvedValue("[]");
    uploadTextMock.mockResolvedValue({ success: false, error: "read-only" });

    await expect(addBacklogItem("/repo", { title: "X" })).rejects.toThrow(
      "read-only",
    );
  });

  it("saves files attached to a new item next to the backlog and lists them as artifacts", async () => {
    downloadAsTextMock.mockResolvedValue("[]");
    const screenshot = new File(["png"], "screen shot.png");

    const [item] = await addBacklogItem("/repo", {
      title: "Fix export",
      files: [screenshot],
    });

    const path = `.agent/backlog-attachments/${item.id}/screen shot.png`;
    expect(uploadFileObjectMock).toHaveBeenCalledWith(
      screenshot,
      `/repo/${path}`,
    );
    expect(item.artifacts).toEqual([{ label: "screen shot.png", path }]);
  });

  it("edits a queued item's text, drops removed attachments and adds new ones", async () => {
    const queued = {
      ...ITEM,
      ...EMPTY_TRACKING,
      agent_notes: "kept",
      artifacts: [
        { label: "old.txt", path: ".agent/backlog-attachments/a1/old.txt" },
        { label: "log", url: "https://ci/log" },
      ],
    };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([queued]));
    const csv = new File(["1,2"], "big.csv");

    await updateBacklogItem("/repo", "a1", {
      title: " Fix login on Safari ",
      description: "Users see 500\nalso on iPad",
      artifacts: [{ label: "log", url: "https://ci/log" }],
      files: [csv],
    });

    expect(uploadFileObjectMock).toHaveBeenCalledWith(
      csv,
      "/repo/.agent/backlog-attachments/a1/big.csv",
    );
    expect(JSON.parse(uploadTextMock.mock.calls[0][0])).toEqual([
      {
        ...queued,
        title: "Fix login on Safari",
        description: "Users see 500\nalso on iPad",
        artifacts: [
          { label: "log", url: "https://ci/log" },
          { label: "big.csv", path: ".agent/backlog-attachments/a1/big.csv" },
        ],
      },
    ]);
  });

  it("refuses to edit an item the agent has already taken", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([TRACKED]));

    await expect(
      updateBacklogItem("/repo", TRACKED.id, {
        title: "X",
        description: "",
        artifacts: [],
        files: [],
      }),
    ).rejects.toThrow();
    expect(uploadTextMock).not.toHaveBeenCalled();
  });
});
