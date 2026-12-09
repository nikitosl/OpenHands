import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ApiKeyModalBase } from "#/components/features/settings/api-key-modal-base";
import { I18nKey } from "#/i18n/declaration";

interface AgentSwitchConfirmModalProps {
  fromAgent: string;
  toAgent: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirms moving a started conversation's task to another agent. */
export function AgentSwitchConfirmModal({
  fromAgent,
  toAgent,
  onCancel,
  onConfirm,
}: AgentSwitchConfirmModalProps) {
  const { t } = useTranslation("openhands");
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const footer = (
    <>
      <BrandButton
        ref={cancelButtonRef}
        testId="agent-switch-cancel"
        type="button"
        variant="tertiary"
        onClick={onCancel}
      >
        {t(I18nKey.BUTTON$CANCEL)}
      </BrandButton>
      <BrandButton
        testId="agent-switch-confirm"
        type="button"
        variant="primary"
        onClick={onConfirm}
      >
        {t(I18nKey.CHAT$AGENT_SWITCH_CONFIRM)}
      </BrandButton>
    </>
  );

  return (
    <ApiKeyModalBase
      isOpen
      title={t(I18nKey.CHAT$AGENT_SWITCH_TITLE, { agent: toAgent })}
      footer={footer}
      onClose={onCancel}
      initialFocusRef={cancelButtonRef}
    >
      <p className="text-sm break-words">
        {t(I18nKey.CHAT$AGENT_SWITCH_BODY, { from: fromAgent, to: toAgent })}
      </p>
    </ApiKeyModalBase>
  );
}
