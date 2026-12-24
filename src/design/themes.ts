/**
 * The themes offered in the settings panel. Colours live only in
 * themes/<id>.css; the label is the translation key `settings.themes.<id>`.
 */
export const THEMES = ["orange", "red", "amber", "blue"] as const;
export type ThemeId = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeId = "orange";

export const COLOR_MODES = ["light", "dark", "system"] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export const DEFAULT_COLOR_MODE: ColorMode = "light";
