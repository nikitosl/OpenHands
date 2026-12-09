import React from "react";
import { useTranslation } from "react-i18next";
import { SettingsClient } from "@openhands/typescript-client/clients";
import { I18nKey } from "#/i18n/declaration";
import { isSdkHttpStatusError } from "#/api/agent-server-compatibility";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { isServedOriginHost } from "#/api/agent-server-config";
import type { Backend } from "#/api/backend-registry/types";
import { useActiveBackendContext } from "#/contexts/active-backend-context";
import { BrandButton } from "#/components/features/settings/brand-button";
import { BackendStatusDot } from "./backend-status-dot";

function isCanvasRoot(backend: Backend): boolean {
  return backend.kind === "local" && isServedOriginHost(backend.host);
}

export default function ApiKeyEntryScreen() {
  const { t } = useTranslation("openhands");
  const { active, backends, addBackend, updateBackend, setActive } =
    useActiveBackendContext();
  const rootBackend = isCanvasRoot(active.backend)
    ? active.backend
    : backends.find(isCanvasRoot);
  const host = window.location.origin;
  const [name, setName] = React.useState(rootBackend?.name ?? "Local");
  const [apiKey, setApiKey] = React.useState("");
  const [isValidating, setIsValidating] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!apiKey.trim() || !name.trim()) return;
    setIsValidating(true);
    setErrorMessage(null);
    try {
      await new SettingsClient(
        getAgentServerClientOptions({
          host,
          sessionApiKey: apiKey.trim(),
          timeout: 5000,
        }),
      ).getSettings();
      const payload = {
        name: name.trim(),
        host,
        apiKey: apiKey.trim(),
        kind: "local" as const,
      };
      if (rootBackend) {
        updateBackend(rootBackend.id, payload);
        setActive(rootBackend.id);
      } else {
        addBackend(payload);
      }
      window.location.reload();
    } catch (error) {
      setErrorMessage(
        isSdkHttpStatusError(error, 401)
          ? t(I18nKey.AUTH$INVALID_KEY)
          : `${t(I18nKey.AUTH$CONNECTION_FAILED)}${error instanceof Error ? `: ${error.message}` : ""}`,
      );
      setIsValidating(false);
    }
  };

  return (
    <div
      data-testid="api-key-entry-screen"
      className="flex min-h-screen items-center justify-center bg-canvas-base px-6"
    >
      <form
        onSubmit={submit}
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-base-secondary p-6"
      >
        <h2 className="text-lg font-semibold">
          {t(I18nKey.BACKEND$ADD_TITLE)}
        </h2>
        <label className="flex flex-col gap-1 text-sm">
          {t(I18nKey.BACKEND$NAME_LABEL)}
          <input
            data-testid="api-key-entry-name"
            className="rounded-md border border-border bg-surface px-3 py-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(I18nKey.BACKEND$HOST_LABEL)}
          <input
            data-testid="api-key-entry-host"
            className="rounded-md border border-border bg-surface px-3 py-2"
            value={host}
            readOnly
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(I18nKey.BACKEND$KEY_LABEL)}
          <input
            data-testid="api-key-entry-api-key"
            className="rounded-md border border-border bg-surface px-3 py-2"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        {errorMessage && (
          <div className="flex items-center gap-3 text-sm text-feedback-error">
            <BackendStatusDot isConnected={false} />
            <span data-testid="api-key-entry-status">{errorMessage}</span>
          </div>
        )}
        <BrandButton
          type="submit"
          variant="secondary"
          isDisabled={!name.trim() || !apiKey.trim() || isValidating}
          testId="api-key-entry-submit"
          className="w-full"
        >
          {isValidating
            ? t(I18nKey.ONBOARDING$BACKEND_STATUS_CHECKING)
            : t(I18nKey.BACKEND$CONNECT)}
        </BrandButton>
      </form>
    </div>
  );
}
