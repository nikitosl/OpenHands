import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { BACKLOG_QUERY_KEYS } from "#/hooks/query/query-keys";
import {
  addBacklogItem,
  attachBacklogConversation,
  loadBacklog,
  moveBacklogItem,
  removeBacklogItem,
  updateBacklogItem,
  type BacklogDraft,
  type BacklogEdit,
  type BacklogItem,
} from "#/api/backlog-service";
import { type DropPosition, moveRelative } from "#/utils/move-relative";

/** The agent edits the file while it works; re-read it this often while visible. */
const BACKLOG_POLL_INTERVAL_MS = 10_000;

/** Backlog of `workingDir`; disabled while there is no directory. */
export function useBacklog(
  workingDir: string | null,
  { poll = false }: { poll?: boolean } = {},
) {
  const { backend } = useActiveBackend();
  const queryClient = useQueryClient();
  const queryKey = BACKLOG_QUERY_KEYS.items(backend.id, workingDir ?? "");
  const setItems = (items: BacklogItem[]) =>
    queryClient.setQueryData(queryKey, items);

  const query = useQuery({
    queryKey,
    queryFn: () => loadBacklog(workingDir!),
    enabled: !!workingDir,
    retry: false,
    refetchInterval: poll ? BACKLOG_POLL_INTERVAL_MS : false,
  });

  const add = useMutation({
    mutationFn: (draft: BacklogDraft) => addBacklogItem(workingDir!, draft),
    onSuccess: setItems,
  });

  const update = useMutation({
    mutationFn: ({ id, edit }: { id: string; edit: BacklogEdit }) =>
      updateBacklogItem(workingDir!, id, edit),
    onSuccess: setItems,
  });

  const remove = useMutation({
    mutationFn: (id: string | string[]) => removeBacklogItem(workingDir!, id),
    onSuccess: setItems,
  });

  // The list follows the drop at once; the write confirms or restores it.
  const move = useMutation({
    mutationFn: ({
      id,
      targetId,
      position,
    }: {
      id: string;
      targetId: string;
      position: DropPosition;
    }) => moveBacklogItem(workingDir!, id, targetId, position),
    onMutate: async ({ id, targetId, position }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<BacklogItem[]>(queryKey);
      if (previous) {
        setItems(
          moveRelative(previous, (item) => item.id, id, targetId, position),
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) setItems(context.previous);
    },
    onSuccess: setItems,
  });

  const attach = useMutation({
    mutationFn: ({
      id,
      conversation,
    }: {
      id: string | string[];
      conversation: { id: string; title?: string };
    }) => attachBacklogConversation(workingDir!, id, conversation),
    onSuccess: setItems,
  });

  return { query, add, update, remove, move, attach };
}
