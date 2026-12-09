import { useQuery } from "@tanstack/react-query";
import SkillsService from "#/api/skills-service";
import { SkillInfo } from "#/types/settings";
import { useActiveConversation } from "./use-active-conversation";

/**
 * Skills catalog scoped to the active conversation, so the slash-command menu
 * and skills modal list the same skills that were loaded into it.
 *
 * Uses the workspace-scoped local catalog, falling back to the global workspace dir for
 * "No workspace" conversations (`selected_workspace` is null).
 */
export const useConversationSkills = () => {
  const { data: conversation } = useActiveConversation();
  const projectDir = conversation?.selected_workspace ?? undefined;

  return useQuery<SkillInfo[]>({
    queryKey: ["skills", projectDir ?? null],
    queryFn: () => SkillsService.getSkills(projectDir),
    staleTime: 1000 * 60 * 10, // 10 minutes – skill list rarely changes
    refetchOnWindowFocus: false,
  });
};
