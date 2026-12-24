import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import {
  LuBetweenHorizontalEnd,
  LuBetweenHorizontalStart,
  LuBetweenVerticalEnd,
  LuBetweenVerticalStart,
  LuTable,
  LuTableCellsMerge,
  LuTableCellsSplit,
  LuTrash2,
} from "react-icons/lu";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

type Chain = ReturnType<Editor["chain"]>;
type Action = {
  name: string;
  icon: ReactNode;
  run: (chain: Chain) => Chain;
  danger?: boolean;
  /** Shown only while it would do something. */
  optional?: boolean;
};

const mirrored = "rtl:-scale-x-100";

const ACTIONS: Action[] = [
  {
    name: "rowAbove",
    icon: <LuBetweenHorizontalEnd />,
    run: (c) => c.addRowBefore(),
  },
  {
    name: "rowBelow",
    icon: <LuBetweenHorizontalStart />,
    run: (c) => c.addRowAfter(),
  },
  {
    name: "columnBefore",
    icon: <LuBetweenVerticalEnd className={mirrored} />,
    run: (c) => c.addColumnBefore(),
  },
  {
    name: "columnAfter",
    icon: <LuBetweenVerticalStart className={mirrored} />,
    run: (c) => c.addColumnAfter(),
  },
  {
    name: "merge",
    icon: <LuTableCellsMerge />,
    run: (c) => c.mergeCells(),
    optional: true,
  },
  {
    name: "split",
    icon: <LuTableCellsSplit />,
    run: (c) => c.splitCell(),
    optional: true,
  },
  {
    name: "deleteRow",
    icon: <LuTrash2 />,
    run: (c) => c.deleteRow(),
    danger: true,
  },
  {
    name: "deleteColumn",
    icon: <LuTrash2 />,
    run: (c) => c.deleteColumn(),
    danger: true,
  },
  {
    name: "deleteTable",
    icon: <LuTrash2 />,
    run: (c) => c.deleteTable(),
    danger: true,
  },
];

/** Rows, columns and cells of the table that the cursor is in. */
export default function TableMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  return (
    <Popover
      label={t("table.label")}
      returnFocusTo={() => editorElement(editor)}
      trigger={
        <ButtonWithIcon
          btnSize="sm"
          active
          label={t("table.label")}
          icon={<LuTable size={16} />}
        />
      }
    >
      {(close) =>
        ACTIONS.filter(
          ({ optional, run }) =>
            !optional || run(editor.can().chain() as Chain).run(),
        ).map(({ name, icon, run, danger }) => (
          <MenuRow
            key={name}
            icon={icon}
            danger={danger}
            onClick={() => {
              close();
              run(focusedChain(editor)).run();
            }}
          >
            {t(`table.${name}`)}
          </MenuRow>
        ))
      }
    </Popover>
  );
}
