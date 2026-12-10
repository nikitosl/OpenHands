import React, { useState } from "react";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { ConversationBacklogPanel } from "./conversation-backlog-panel";

interface ConversationBacklogRailProps {
  workingDir: string;
  backlog: ReturnType<typeof useBacklog>;
}

/** The full backlog (add, stages, send, details) inside the context rail. */
export function ConversationBacklogRail({
  workingDir,
  backlog,
}: ConversationBacklogRailProps) {
  const [draft, setDraft] = useState("");

  return (
    <ConversationBacklogPanel
      variant="inline"
      workingDir={workingDir}
      backlog={backlog}
      draft={draft}
      onDraftChange={setDraft}
    />
  );
}
