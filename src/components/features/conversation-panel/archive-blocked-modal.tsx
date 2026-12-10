import { useTranslation } from "react-i18next";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import {
  BaseModalDescription,
  BaseModalTitle,
} from "#/components/shared/modals/confirmation-modals/base-modal";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { ModalBody } from "#/components/shared/modals/modal-body";
import { I18nKey } from "#/i18n/declaration";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { getAgentShortCode } from "#/utils/agent-short-code";
import { BrandButton } from "../settings/brand-button";

export interface ArchiveBlockedSubtask {
  conversation: AppConversation;
  title: string;
}

interface ArchiveBlockedModalProps {
  conversationTitle: string;
  subtasks: readonly ArchiveBlockedSubtask[];
  onClose: () => void;
}

const statusKeyFor = (conversation: AppConversation): I18nKey => {
  if (conversation.waiting_for_answer) return I18nKey.PROJECTS$GROUP_NEEDS_YOU;
  if (
    conversation.execution_status === ExecutionStatus.WAITING_FOR_CONFIRMATION
  ) {
    return I18nKey.AGENT_STATUS$WAITING_FOR_USER_CONFIRMATION;
  }
  return I18nKey.AGENT_STATUS$RUNNING_TASK;
};

/**
 * Explains why a conversation was not archived: some of its subtasks are
 * still working, and archiving takes the whole tree at once.
 */
export function ArchiveBlockedModal({
  conversationTitle,
  subtasks,
  onClose,
}: ArchiveBlockedModalProps) {
  const { t } = useTranslation("openhands");

  return (
    <ModalBackdrop onClose={onClose}>
      <ModalBody
        testID="archive-blocked-modal"
        className="items-start border border-border"
      >
        <div className="flex flex-col gap-2">
          <BaseModalTitle
            title={t(I18nKey.CONVERSATION$ARCHIVE_BLOCKED_TITLE, {
              title: conversationTitle,
            })}
          />
          <BaseModalDescription>
            {t(I18nKey.CONVERSATION$ARCHIVE_BLOCKED_SUBTASKS)}
          </BaseModalDescription>
          <ul className="list-disc pl-5 text-sm text-contrast">
            {subtasks.map(({ conversation, title }) => (
              <li
                key={conversation.id}
                data-testid="archive-blocked-subtask"
                data-conversation-id={conversation.id}
              >
                {[
                  title,
                  getAgentShortCode(
                    conversation.agent_kind,
                    conversation.acp_server,
                  ),
                  t(statusKeyFor(conversation)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </li>
            ))}
          </ul>
          <BaseModalDescription>
            {t(I18nKey.CONVERSATION$ARCHIVE_BLOCKED_HINT)}
          </BaseModalDescription>
        </div>
        <div
          className="flex w-full justify-end"
          onClick={(event) => event.stopPropagation()}
        >
          <BrandButton
            type="button"
            variant="primary"
            onClick={onClose}
            testId="archive-blocked-ok"
          >
            {t(I18nKey.CONVERSATION$ARCHIVE_BLOCKED_OK)}
          </BrandButton>
        </div>
      </ModalBody>
    </ModalBackdrop>
  );
}
