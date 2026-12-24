import { invoke } from "@tauri-apps/api/core";

let families: Promise<string[]> | undefined;

/**
 * Names of the fonts that are installed on this computer. PDF files can use the
 * same ones. Looked up once, because it takes a moment.
 */
export function systemFonts(): Promise<string[]> {
  families ??= invoke<string[]>("system_fonts").catch(() => {
    families = undefined;
    return [];
  });
  return families;
}
