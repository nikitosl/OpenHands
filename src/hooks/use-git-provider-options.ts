import React from "react";
import { useUserProviders } from "#/hooks/use-user-providers";
import type { GitProviderOption } from "#/utils/git-provider-option";
import { getProviderName } from "#/utils/utils";

/**
 * The git providers a repository picker offers.
 *
 * On a cloud instance with `enable_oauth_v2_login`, each linked connection that
 * does not need reconnecting is its own entry, labelled by its title, so two
 * connections of one type stay apart. Everywhere else the entries are the
 * connected provider types, with no id.
 */
export function useGitProviderOptions() {
  const { providers, isLoadingSettings } = useUserProviders();
  const options = React.useMemo<GitProviderOption[]>(() => {
    return providers.map((provider) => ({
      provider,
      gitProviderId: null,
      label: getProviderName(provider),
    }));
  }, [providers]);

  return {
    options,
    isScoped: false,
    isLoading: isLoadingSettings,
  };
}
