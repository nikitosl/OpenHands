import React, { useRef, useState } from "react";
import type { useBacklog } from "#/hooks/query/use-backlog";
import { ConversationBacklogDetails } from "./conversation-backlog-details";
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
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const detailsRef = useRef<HTMLElement>(null);
  const details = backlog.query.data?.find((item) => item.id === detailsId);

  return (
    <>
      <ConversationBacklogPanel
        variant="inline"
        workingDir={workingDir}
        backlog={backlog}
        draft={draft}
        onDraftChange={setDraft}
        onOpenDetails={setDetailsId}
      />
      {details ? (
        <ConversationBacklogDetails
          drawerRef={detailsRef}
          item={details}
          workingDir={workingDir}
          backlog={backlog}
          onBack={() => setDetailsId(null)}
          onClose={() => setDetailsId(null)}
        />
      ) : null}
    </>
  );
}
