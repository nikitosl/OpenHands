import React from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Backend } from "#/api/backend-registry/types";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ConfirmationModal } from "#/components/shared/modals/confirmation-modal";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { ModalCloseButton } from "#/components/shared/modals/modal-close-button";
import { useActiveBackendContext } from "#/contexts/active-backend-context";
import { useBackendsHealth } from "#/hooks/query/use-backends-health";
import { I18nKey } from "#/i18n/declaration";
import { BackendFormModal } from "./backend-form-modal";
import { BackendRow } from "./backend-row";
import { useBackendSwitchRedirect } from "./use-backend-switch-redirect";

interface ManageBackendsModalProps {
  onClose: () => void;
  recoveryMode?: boolean;
  initialView?: "backends" | "managed-agents";
}

export function ManageBackendsModal({
  onClose,
  recoveryMode = false,
}: ManageBackendsModalProps) {
  const { t } = useTranslation("openhands");
  const { backends, active, removeBackend, setActive } =
    useActiveBackendContext();
  const health = useBackendsHealth(backends, { probeDisabledOnce: true });
  const redirectAfterSwitch = useBackendSwitchRedirect();
  const [editing, setEditing] = React.useState<Backend | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<Backend | null>(null);

  const selectBackend = (backend: Backend) => {
    if (active.backend.id !== backend.id) {
      redirectAfterSwitch();
      setActive(backend.id);
    }
    onClose();
  };

  return (
    <>
      <ModalBackdrop
        onClose={
          recoveryMode || editing || adding || removing ? undefined : onClose
        }
        closeOnEscape={!recoveryMode && !editing && !adding && !removing}
        aria-label={t(I18nKey.BACKEND$MANAGE_TITLE)}
      >
        <div
          data-testid="manage-backends-modal"
          className="relative flex max-h-[70vh] w-full max-w-2xl flex-col rounded-xl border border-border bg-surface"
        >
          {!recoveryMode && (
            <ModalCloseButton
              onClose={onClose}
              testId="close-manage-backends-modal"
            />
          )}
          <div className="p-5 pr-12">
            <h2 className="text-xl font-semibold">
              {t(I18nKey.BACKEND$MANAGE_TITLE)}
            </h2>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-5">
            <ul className="divide-y divide-border rounded-md border border-border">
              {backends.map((backend) => (
                <BackendRow
                  key={backend.id}
                  backend={backend}
                  health={health[backend.id]}
                  onSelect={() => selectBackend(backend)}
                  onEdit={() => setEditing(backend)}
                  onRemove={() => setRemoving(backend)}
                />
              ))}
            </ul>
          </div>
          <div className="flex justify-end gap-2 p-5">
            <BrandButton
              type="button"
              variant={recoveryMode ? "primary" : "secondary"}
              onClick={() => setAdding(true)}
              testId="manage-backends-add"
              startContent={<Plus className="size-4" />}
            >
              {t(I18nKey.BACKEND$ADD)}
            </BrandButton>
            {!recoveryMode && (
              <BrandButton
                type="button"
                variant="primary"
                onClick={onClose}
                testId="manage-backends-done"
              >
                {t(I18nKey.HOME$DONE)}
              </BrandButton>
            )}
          </div>
        </div>
      </ModalBackdrop>
      {adding && (
        <BackendFormModal mode="add" onClose={() => setAdding(false)} />
      )}
      {editing && (
        <BackendFormModal
          mode="edit"
          backend={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <ConfirmationModal
          text={t(I18nKey.BACKEND$REMOVE_CONFIRMATION, { name: removing.name })}
          onConfirm={() => {
            removeBackend(removing.id);
            setRemoving(null);
          }}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}
