import type { ColorThemeDefinition } from "../types";
import {
  LIGHT_PLUS_HEROUI,
  LIGHT_PLUS_SCALE,
  LIGHT_PLUS_TOKENS,
} from "./light-plus";

/**
 * Neutral light palette for the focused three-column workspace. Status colors
 * stay semantic; chrome, focus, links, and primary actions use monochrome ink.
 */
export const mono: ColorThemeDefinition = {
  label: "Mono",
  appearance: "light",
  scale: {
    ...LIGHT_PLUS_SCALE,
    "--cool-grey-900": "#F0F0F0",
    "--cool-grey-925": "#F6F6F6",
    "--cool-grey-950": "#FFFFFF",
    "--cool-grey-975": "#FAFAFA",
  },
  heroui: LIGHT_PLUS_HEROUI,
  tokens: {
    ...LIGHT_PLUS_TOKENS,
    "--oh-color-primary": "#202020",
    "--oh-color-logo": "#202020",
    "--oh-color-danger": "#A11F16",
    "--oh-feedback-error": "#A11F16",
    "--oh-color-base": "#FFFFFF",
    "--oh-color-base-secondary": "#F6F6F6",
    "--oh-background": "#FFFFFF",
    "--oh-foreground": "#202020",
    "--oh-contrast": "#202020",
    "--oh-contrast-foreground": "#FFFFFF",
    "--oh-surface": "#F6F6F6",
    "--oh-surface-foreground": "#202020",
    "--oh-surface-raised": "#ECECEC",
    "--oh-surface-deep": "#E8E8E8",
    "--oh-overlay": "#FFFFFF",
    "--oh-overlay-foreground": "#202020",
    "--oh-interactive-hover": "#D0D0D0",
    "--oh-interactive-hover-low": "#DCDCDC",
    "--oh-interactive-active": "#DCDCDC",
    "--oh-interactive-selected": "#E8E8E8",
    "--oh-default": "#ECECEC",
    "--oh-default-foreground": "#202020",
    "--oh-accent": "#202020",
    "--oh-accent-foreground": "#FFFFFF",
    "--oh-danger": "#A11F16",
    "--oh-warning": "#E3B100",
    "--oh-warning-foreground": "#202020",
    // Keep warning fills quiet in the neutral theme while using dark ink.
    // Inheriting light-plus' warning-colored soft foreground made yellow text
    // sit on a pale yellow badge at less than 2:1 contrast.
    "--oh-warning-soft-foreground": "#5B4600",
    "--oh-status-success": "#1F9D55",
    "--oh-border": "#D7D7D7",
    "--oh-border-input": "#737373",
    "--oh-border-subtle": "#E4E4E4",
    "--oh-focus": "#202020",
    "--oh-link": "#202020",
    "--oh-info": "#404040",
    "--oh-bg-light": "#F6F6F6",
    "--oh-bg-workspace": "#FAFAFA",
    "--oh-bg-editor-sidebar": "#F6F6F6",
    "--oh-bg-editor-active": "#ECECEC",
    "--oh-border-editor-sidebar": "#D7D7D7",
  },
};
