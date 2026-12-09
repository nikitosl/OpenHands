import type { IntegrationCatalogEntry as MarketplaceEntry } from "@openhands/extensions/integrations";
import type { NativeGitIntegration } from "#/hooks/query/use-native-git-integrations";

interface NativeIntegrationPanelProps {
  entry: MarketplaceEntry;
  native: NativeGitIntegration;
  onConnected: () => void;
}

/** Native SaaS connections are unavailable in the local-only product. */
export function NativeIntegrationPanel(_props: NativeIntegrationPanelProps) {
  return null;
}
