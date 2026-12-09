import { useQuery } from "@tanstack/react-query";
import type { VSCodeStatusResponse } from "@openhands/typescript-client";
import { useTranslation } from "react-i18next";
import { useConversationId } from "#/hooks/use-conversation-id";
import { I18nKey } from "#/i18n/declaration";
import ConversationService from "#/api/conversation-service/conversation-service.api";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { transformVSCodeUrl } from "#/utils/vscode-url-helper";
import { useRuntimeIsReady } from "#/hooks/use-runtime-is-ready";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import {
  getOriginVSCodeBasePath,
  isVSCodeUrlServedByOrigin,
} from "#/utils/vscode-origin";

interface VSCodeUrlResult {
  url: string | null;
}

export const useUnifiedVSCodeUrl = () => {
  const { t } = useTranslation("openhands");
  const { conversationId } = useConversationId();
  const runtimeIsReady = useRuntimeIsReady({ allowAgentError: true });
  const { data: conversation } = useActiveConversation();
  const conversationUrl = conversation?.conversation_url ?? null;
  const sessionApiKey = conversation?.session_api_key ?? null;
  const originBasePath = getOriginVSCodeBasePath();
  const originServesEditor = originBasePath !== null;

  const statusQuery = useQuery<VSCodeStatusResponse>({
    queryKey: [
      "unified",
      "vscode_status",
      conversationId,
      conversationUrl,
      sessionApiKey,
    ],
    queryFn: () =>
      AgentServerConversationService.getVSCodeStatus(
        conversationUrl,
        sessionApiKey,
      ),
    enabled: originServesEditor && runtimeIsReady && !!conversationId,
    refetchOnMount: true,
  });

  const editorIsAvailable =
    statusQuery.data?.enabled === true && statusQuery.data?.running === true;
  const localQuery = useQuery<VSCodeUrlResult>({
    queryKey: [
      "unified",
      "vscode_url",
      conversationId,
      conversationUrl,
      sessionApiKey,
    ],
    queryFn: async () => {
      if (!conversationId) throw new Error("No conversation ID");
      const response = await AgentServerConversationService.getVSCodeUrl(
        conversationId,
        conversationUrl,
        sessionApiKey,
      ).catch(() => ConversationService.getVSCodeUrl(conversationId));
      return { url: transformVSCodeUrl(response.vscode_url) };
    },
    enabled:
      originServesEditor &&
      runtimeIsReady &&
      !!conversationId &&
      editorIsAvailable,
    refetchOnMount: true,
    retry: 3,
  });

  const errorMessage =
    localQuery.data && !localQuery.data.url
      ? t(I18nKey.VSCODE$URL_NOT_AVAILABLE)
      : null;
  const isUnavailable =
    !originServesEditor ||
    (statusQuery.isSuccess && !editorIsAvailable) ||
    (localQuery.isSuccess && !localQuery.data?.url) ||
    (localQuery.isSuccess &&
      !isVSCodeUrlServedByOrigin(localQuery.data?.url, originBasePath));

  return {
    data: localQuery.data
      ? { ...localQuery.data, error: errorMessage }
      : undefined,
    error: statusQuery.error ?? localQuery.error,
    isLoading: statusQuery.isLoading || localQuery.isLoading,
    isError: statusQuery.isError || localQuery.isError,
    isSuccess: localQuery.isSuccess,
    isUnavailable,
    status: localQuery.status,
    refetch: async () => {
      const result = await localQuery.refetch();
      return { data: result.data };
    },
  };
};
