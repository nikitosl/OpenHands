import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { BACKLOG_QUERY_KEYS } from "#/hooks/query/query-keys";
import {
  addBacklogItem,
  loadBacklog,
  removeBacklogItem,
  type BacklogDraft,
  type BacklogItem,
} from "#/api/backlog-service";

/** Backlog of `workingDir`; disabled while there is no directory. */
export function useBacklog(workingDir: string | null) {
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
  });

  const add = useMutation({
    mutationFn: (draft: BacklogDraft) => addBacklogItem(workingDir!, draft),
    onSuccess: setItems,
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeBacklogItem(workingDir!, id),
    onSuccess: setItems,
  });

  return { query, add, remove };
}
