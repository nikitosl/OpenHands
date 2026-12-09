import AgenticHarnessLogo from "#/assets/branding/agentic-harness-logo.svg?react";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

const DEFAULT_LOGO_WIDTH = 46;
const DEFAULT_LOGO_HEIGHT = 30;
const PRODUCT_NAME = "Agentic Harness UI";

export type AgenticHarnessLogoButtonProps = {
  className?: string;
  logoClassName?: string;
  logoWidth?: number;
  logoHeight?: number;
};

export function AgenticHarnessLogoButton({
  className,
  logoClassName,
  logoWidth = DEFAULT_LOGO_WIDTH,
  logoHeight = DEFAULT_LOGO_HEIGHT,
}: AgenticHarnessLogoButtonProps = {}) {
  return (
    <NavigationLink
      to="/conversations"
      aria-label={PRODUCT_NAME}
      className={cn(className)}
    >
      <AgenticHarnessLogo
        width={logoWidth}
        height={logoHeight}
        className={cn(
          "shrink-0 text-contrast [&_path[fill=white]]:fill-current",
          logoClassName,
        )}
      />
    </NavigationLink>
  );
}
