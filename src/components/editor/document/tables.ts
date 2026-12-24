import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
  TableView,
} from "@tiptap/extension-table";
import type { Node } from "@tiptap/pm/model";
import { dataAttribute, source } from "./attributes";
import { inkOn } from "./inkColors";

/** Background of a cell. */
const fill = dataAttribute("data-fill", {
  renderHTML: ({ fill }) =>
    fill
      ? {
          "data-fill": fill,
          style: `background-color: ${fill}; color: ${inkOn(fill)}`,
        }
      : {},
});

/** Shows the direction of the table, so that the first column is on its side. */
class DirectedTableView extends TableView {
  constructor(node: Node, cellMinWidth: number) {
    super(node, cellMinWidth);
    this.table.dir = node.attrs.dir ?? "";
  }

  update(node: Node) {
    if (!super.update(node)) return false;
    this.table.dir = node.attrs.dir ?? "";
    return true;
  }
}

export const tables = [
  Table.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        source,
        dir: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute("dir"),
        },
      };
    },
  }).configure({ View: DirectedTableView }),
  TableRow.extend({ addAttributes: () => ({ source }) }),
  TableCell.extend({
    addAttributes() {
      return { ...this.parent?.(), source, fill };
    },
  }),
  TableHeader.extend({
    addAttributes() {
      return { ...this.parent?.(), source, fill };
    },
  }),
];
