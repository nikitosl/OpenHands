// The user-level rules file each ACP agent reads on every session.
const GLOBAL_INSTRUCTIONS_PATHS: Record<string, string> = {
  "claude-code": "~/.claude/CLAUDE.md",
  codex: "~/.codex/AGENTS.md",
};

export const getGlobalInstructionsPath = (
  acpServer: string | null | undefined,
): string | null => (acpServer && GLOBAL_INSTRUCTIONS_PATHS[acpServer]) || null;

export const getGlobalInstructionsCommand = (
  acpServer: string | null | undefined,
): string | null => {
  const path = getGlobalInstructionsPath(acpServer);
  return path ? `cat "$HOME/${path.slice(2)}"` : null;
};
