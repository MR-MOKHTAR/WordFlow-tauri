import { getHTMLFromFragment, getSchema, type JSONContent } from "@tiptap/core";
import { DOMParser as ContentParser, Node } from "@tiptap/pm/model";
import type { CellType } from "../../components/Types";
import { editorExtensions } from "../../components/cells/editorExtensions";

const schema = getSchema(editorExtensions);

/** Turns what was read from a Word file into the HTML that notes are kept in. */
export function toHtml(content: JSONContent): string {
  return getHTMLFromFragment(Node.fromJSON(schema, content).content, schema);
}

function parse(html: string): JSONContent[] {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const doc = ContentParser.fromSchema(schema).parse(body, {
    preserveWhitespace: "full",
  });
  return doc.toJSON().content ?? [];
}

/** The whole note as one document; the titles of its sections are headings. */
export function toDocument(cells: CellType[]): JSONContent {
  const content = cells.flatMap(({ title, content }) => {
    const text = title?.trim();
    const heading: JSONContent[] = text
      ? [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text }] }]
      : [];
    return [...heading, ...parse(content)];
  });
  return { type: "doc", content };
}
