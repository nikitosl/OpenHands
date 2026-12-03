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
  formatBacklogPrompt,
  loadBacklog,
  parseBacklog,
  removeBacklogItem,
} from "#/api/backlog-service";

const downloadAsTextMock = vi.fn();
const uploadTextMock = vi.fn();
const getHomeMock = vi.fn();

vi.mock("@openhands/typescript-client/workspace/remote-workspace", () => ({
  RemoteWorkspace: vi.fn(function RemoteWorkspaceMock() {
    return { downloadAsText: downloadAsTextMock, uploadText: uploadTextMock };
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

describe("parseBacklog", () => {
  it("reads a JSON array of items", () => {
    expect(parseBacklog(JSON.stringify([ITEM]))).toEqual([ITEM]);
  });

  it("treats an empty file as an empty backlog", () => {
    expect(parseBacklog("  \n")).toEqual([]);
  });

  it("defaults a missing description to an empty string", () => {
    const { description: _omit, ...withoutDescription } = ITEM;
    expect(parseBacklog(JSON.stringify([withoutDescription]))).toEqual([
      { ...ITEM, description: "" },
    ]);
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
  it("joins title and description", () => {
    expect(formatBacklogPrompt(ITEM)).toBe("Fix login\n\nUsers see 500");
  });

  it("sends only the title when there is no description", () => {
    expect(formatBacklogPrompt({ ...ITEM, description: "" })).toBe("Fix login");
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
  });

  it("loads .agent/backlog.json from the working directory", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    await expect(loadBacklog("/repo")).resolves.toEqual([ITEM]);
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

  it("prepends a new item and writes the file", async () => {
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM]));

    const items = await addBacklogItem("/repo", {
      title: "  Add tests ",
      description: " later ",
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: "Add tests",
      description: "later",
    });
    expect(items[0].id).toEqual(expect.any(String));
    expect(items[0].id).not.toBe(ITEM.id);
    expect(items[1]).toEqual(ITEM);
    expect(uploadTextMock).toHaveBeenCalledWith(
      `${JSON.stringify(items, null, 2)}\n`,
      "/repo/.agent/backlog.json",
    );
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

  it("removes an item by id using the latest file contents", async () => {
    const other = { ...ITEM, id: "b2", title: "Other" };
    downloadAsTextMock.mockResolvedValue(JSON.stringify([ITEM, other]));

    await expect(removeBacklogItem("/repo", "a1")).resolves.toEqual([other]);
    expect(uploadTextMock).toHaveBeenCalledWith(
      `${JSON.stringify([other], null, 2)}\n`,
      "/repo/.agent/backlog.json",
    );
  });

  it("fails when the upload reports an error", async () => {
    downloadAsTextMock.mockResolvedValue("[]");
    uploadTextMock.mockResolvedValue({ success: false, error: "read-only" });

    await expect(addBacklogItem("/repo", { title: "X" })).rejects.toThrow(
      "read-only",
    );
  });
});
