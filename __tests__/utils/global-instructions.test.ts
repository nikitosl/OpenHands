import { describe, expect, it } from "vitest";
import {
  getGlobalInstructionsCommand,
  getGlobalInstructionsPath,
} from "#/utils/global-instructions";

describe("global instructions", () => {
  it.each([
    ["claude-code", "~/.claude/CLAUDE.md"],
    ["codex", "~/.codex/AGENTS.md"],
  ])("knows the global rules file of %s", (server, path) => {
    expect(getGlobalInstructionsPath(server)).toBe(path);
    expect(getGlobalInstructionsCommand(server)).toBe(
      `cat "$HOME/${path.slice(2)}"`,
    );
  });

  it("has no file for agents without a global rules file", () => {
    expect(getGlobalInstructionsPath("gemini-cli")).toBeNull();
    expect(getGlobalInstructionsPath(null)).toBeNull();
    expect(getGlobalInstructionsCommand(undefined)).toBeNull();
  });
});
