import type { Attribute } from "@tiptap/core";

/** An attribute that is kept in the HTML of the note as `data-…`. */
export function dataAttribute(
  name: string,
  options: Partial<Attribute> = {},
): Partial<Attribute> {
  return {
    default: null,
    parseHTML: (element) => element.getAttribute(name),
    renderHTML: (attributes) => {
      const value = attributes[name.replace(/^data-/, "")];
      return value == null || value === "" ? {} : { [name]: value };
    },
    ...options,
  };
}

/**
 * The place in the opened Word file that something came from. Saving copies
 * whatever didn't change from there, and keeps the formatting of the rest.
 */
export const source = dataAttribute("data-source");
