import React from "react";
import { useTranslation } from "react-i18next";
import type { BacklogStage } from "#/api/backlog-service";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";

export const BACKLOG_STAGE_LABEL_KEYS: Record<BacklogStage, I18nKey> = {
  backlog: I18nKey.CONVERSATION$BACKLOG_STAGE_BACKLOG,
  developing: I18nKey.CONVERSATION$BACKLOG_STAGE_DEVELOPING,
  mr: I18nKey.CONVERSATION$BACKLOG_STAGE_MR,
  deploying: I18nKey.CONVERSATION$BACKLOG_STAGE_DEPLOYING,
  testing: I18nKey.CONVERSATION$BACKLOG_STAGE_TESTING,
  done: I18nKey.CONVERSATION$BACKLOG_STAGE_DONE,
};

const STAGE_CLASSNAMES: Record<BacklogStage, string> = {
  backlog: "bg-contrast/10 text-muted",
  developing: "bg-info-soft text-info-soft-foreground",
  mr: "bg-accent/15 text-accent",
  deploying: "bg-warning-soft text-warning-soft-foreground",
  testing: "bg-contrast/10 text-contrast",
  done: "bg-success-soft text-success-soft-foreground",
};

export const isKnownStage = (stage: string): stage is BacklogStage =>
  stage in BACKLOG_STAGE_LABEL_KEYS;

/** Stage pill; an agent-written stage outside the known set shows its raw name. */
export function BacklogStageBadge({ stage }: { stage: string }) {
  const { t } = useTranslation("openhands");
  const known = isKnownStage(stage);
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-semibold",
        known ? STAGE_CLASSNAMES[stage] : "bg-contrast/10 text-muted",
      )}
    >
      {known ? t(BACKLOG_STAGE_LABEL_KEYS[stage]) : stage}
    </span>
  );
}
