import { Extension, getAttributes } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { openUrl } from "@tauri-apps/plugin-opener";
import { insertPicture } from "./pictures";

/** Looks of a web page that would not fit into the note, or be unreadable. */
const DROPPED_STYLES = ["color", "background", "font-family", "font-size"];

function cleanPastedHtml(html: string): string {
  // Text that was copied in this editor keeps everything.
  if (html.includes("data-pm-slice")) return html;
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const element of page.querySelectorAll<HTMLElement>("[style]")) {
    for (const name of DROPPED_STYLES) element.style.removeProperty(name);
    if (!element.style.length) element.removeAttribute("style");
  }
  return page.body.innerHTML;
}

/** Pasting text and pictures, and opening links with Ctrl+click. */
export const DocumentBehavior = Extension.create({
  name: "documentBehavior",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPastedHTML: cleanPastedHtml,

          handlePaste: (view, event) => {
            const data = event.clipboardData;
            // Word puts a picture of the text next to the text itself.
            if (!data || data.types.includes("text/plain")) return false;
            const pictures = [...data.files].filter((file) =>
              file.type.startsWith("image/"),
            );
            for (const file of pictures) {
              insertPicture(view, file).catch(console.error);
            }
            return pictures.length > 0;
          },

          handleClick: (view, _pos, event) => {
            if (!event.ctrlKey && !event.metaKey) return false;
            const { href } = getAttributes(view.state, "link");
            if (!/^(https?|mailto):/i.test(href ?? "")) return false;
            openUrl(href).catch(console.error);
            return true;
          },
        },
      }),
    ];
  },
});
