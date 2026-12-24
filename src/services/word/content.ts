import { getHTMLFromFragment, getSchema, type JSONContent } from "@tiptap/core";
import { DOMParser as ContentParser, Node } from "@tiptap/pm/model";
import { editorExtensions } from "../../components/editor/editorExtensions";

const schema = getSchema(editorExtensions);

/** Turns what was read from a Word file into the HTML that notes are kept in. */
export function toHtml(content: JSONContent): string {
  return getHTMLFromFragment(Node.fromJSON(schema, content).content, schema);
}

/** Turns the HTML of a note into the content of a document. */
export function toDocument(html: string): JSONContent {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const document = ContentParser.fromSchema(schema).parse(body, {
    preserveWhitespace: "full",
  });
  return document.toJSON();
}
