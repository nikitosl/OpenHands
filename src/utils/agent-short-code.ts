// Two-letter codes for the agents the sidebar labels; any other agent
// (OpenHands, Gemini, a custom ACP command) gets no label.
const AGENT_SHORT_CODES: Readonly<Record<string, string>> = {
  "claude-code": "cd",
  codex: "cx",
  opencode: "oc",
};

export function getAgentShortCode(
  agentKind: "openhands" | "acp" | null | undefined,
  acpServer: string | null | undefined,
): string | null {
  if (agentKind !== "acp" || !acpServer) return null;
  return AGENT_SHORT_CODES[acpServer] ?? null;
}
