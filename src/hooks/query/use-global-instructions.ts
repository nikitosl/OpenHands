import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";

import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBashCommandRunner } from "#/hooks/use-bash-command-runner";
import {
  getGlobalInstructionsCommand,
  getGlobalInstructionsPath,
} from "#/utils/global-instructions";

/**
 * The global rules file of the session's ACP agent (`~/.claude/CLAUDE.md`,
 * `~/.codex/AGENTS.md`), read on the local Agent Server where it lives.
 * `text` is null when the file is missing; `path` is null when the agent has
 * no such file.
 */
export const useGlobalInstructions = () => {
  const { data: conversation } = useActiveConversation();
  const { backend } = useActiveBackend();
  const conversationId = conversation?.id;
  const workingDir = conversation?.workspace?.working_dir?.trim();
  const acpServer = conversation?.acp_server;
  const command = getGlobalInstructionsCommand(acpServer);
  const enabled =
    backend.kind === "local" && !!conversationId && !!workingDir && !!command;

  const runCommand = useBashCommandRunner(
    conversation?.conversation_url,
    conversation?.session_api_key,
    enabled,
    conversationId,
  );
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;

  const query = useQuery<string | null>({
    queryKey: ["global-instructions", command, workingDir],
    queryFn: async () => {
      try {
        // Guaranteed non-empty by the `enabled` guard above.
        const result = await runCommandRef.current(command!, workingDir!, 10);
        return result.exit_code === 0 ? result.stdout : null;
      } catch {
        return null;
      }
    },
    enabled,
    retry: false,
    staleTime: 60_000,
    meta: { disableToast: true },
  });

  return {
    path: getGlobalInstructionsPath(acpServer),
    text: query.data ?? null,
  };
};
