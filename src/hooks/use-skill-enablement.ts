import React from "react";
import { useSaveSettings } from "#/hooks/mutation/use-save-settings";

import { useSettings } from "#/hooks/query/use-settings";
import i18n from "#/i18n";
import { I18nKey } from "#/i18n/declaration";
import type { Settings, SkillInfo } from "#/types/settings";
import { displayErrorToast } from "#/utils/custom-toast-handlers";
import { retrieveAxiosErrorMessage } from "#/utils/retrieve-axios-error-message";
import {
  buildSkillEnablementFilter,
  CATALOG_SKILL_NAMES,
  isCatalogSkill,
  resolveEnabledCatalogSkills,
  type SkillEnablement,
} from "#/utils/skill-enablement";

/**
 * Settings → the two local catalog lists.
 */
function readSkillEnablement(
  settings: Settings | undefined,
  usesCatalogAllowList: boolean,
): SkillEnablement {
  return {
    enabledSkills: usesCatalogAllowList
      ? settings?.enabled_skills
      : [...CATALOG_SKILL_NAMES],
    disabledSkills: settings?.disabled_skills ?? [],
  };
}

export function useSkillEnabledFilter(): (skill: SkillInfo) => boolean {
  const { data: settings } = useSettings();
  return React.useMemo(() => {
    const enabled = buildSkillEnablementFilter(
      readSkillEnablement(settings, true),
    );
    return (skill: SkillInfo) => enabled(skill.name);
  }, [settings?.enabled_skills, settings?.disabled_skills]);
}

export interface SkillEnablementController {
  isEnabled: (skill: SkillInfo) => boolean;
  setEnabled: (skillName: string, enabled: boolean) => void;
  /** The list couldn't be read, so switching a skill would save nothing. */
  isUnavailable: boolean;
}

/** Stable form of both lists, so an unchanged set can skip the save. */
function snapshot(enablement: SkillEnablement): string {
  return JSON.stringify([
    [...resolveEnabledCatalogSkills(enablement)].sort(),
    [...(enablement.disabledSkills ?? [])].sort(),
  ]);
}

/** Same array reference when the membership already matches, to skip a save. */
function withMembership(
  list: string[],
  name: string,
  present: boolean,
): string[] {
  if (list.includes(name) === present) return list;
  return present ? [...list, name] : list.filter((entry) => entry !== name);
}

/**
 * Shared toggle state for every surface that switches skills on and off.
 *
 * Which of the two lists a skill belongs to is decided here alone, so one
 * surface cannot write a preference another cannot see.
 */
export function useSkillEnablement(): SkillEnablementController {
  const usesCatalogAllowList = true;

  const { data: settings, isLoading: settingsLoading, isError } = useSettings();
  const { mutateAsync: saveSettings } = useSaveSettings();
  const [enablement, setEnablement] = React.useState<SkillEnablement>({});
  const savedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (settingsLoading || !settings) return;
    const hydrated = readSkillEnablement(settings, usesCatalogAllowList);
    savedRef.current = snapshot(hydrated);
    setEnablement(hydrated);
  }, [
    settingsLoading,
    settings?.enabled_skills,
    settings?.disabled_skills,
    usesCatalogAllowList,
  ]);

  React.useEffect(() => {
    // Writing the hydrated value straight back would race the one-shot
    // migration and could narrow a workspace it had just preserved.
    const next = snapshot(enablement);
    if (savedRef.current === null || savedRef.current === next) return;
    savedRef.current = next;

    const reportFailure = (error: unknown) =>
      displayErrorToast(
        retrieveAxiosErrorMessage(error) || i18n.t(I18nKey.ERROR$GENERIC),
      );
    const disabledSkills = enablement.disabledSkills ?? [];
    saveSettings(
      usesCatalogAllowList
        ? {
            enabled_skills: resolveEnabledCatalogSkills(enablement),
            disabled_skills: disabledSkills,
          }
        : { disabled_skills: disabledSkills },
    ).catch(reportFailure);
  }, [enablement, usesCatalogAllowList, saveSettings]);

  const isEnabled = React.useMemo(() => {
    const enabled = buildSkillEnablementFilter(enablement);
    return (skill: SkillInfo) => enabled(skill.name);
  }, [enablement]);

  const setEnabled = React.useCallback(
    (skillName: string, enabled: boolean) => {
      setEnablement((previous) => {
        const allowListed = usesCatalogAllowList && isCatalogSkill(skillName);
        return {
          enabledSkills: allowListed
            ? withMembership(
                resolveEnabledCatalogSkills(previous),
                skillName,
                enabled,
              )
            : previous.enabledSkills,
          // A catalog skill switched back on also leaves the deny-list, where
          // an unmigrated workspace may still hold it.
          disabledSkills: withMembership(
            previous.disabledSkills ?? [],
            skillName,
            !enabled && !allowListed,
          ),
        };
      });
    },
    [usesCatalogAllowList],
  );

  return { isEnabled, setEnabled, isUnavailable: isError || settingsLoading };
}
