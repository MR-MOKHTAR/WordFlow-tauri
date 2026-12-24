import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import {
  LuImage,
  LuLink,
  LuPlus,
  LuSeparatorHorizontal,
  LuUnlink,
} from "react-icons/lu";
import clsx from "clsx";
import { insertPageBreak } from "../cells/document/objects";
import { insertPicture } from "../cells/document/pictures";
import useNotify from "../contexts/toast/useNotify";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import UnifiedButton from "../ui/Buttons/UnifiedButton";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

const ROWS = 6;
const COLUMNS = 8;

/** Squares to pick the size of a table from, as in Word. */
function TableSize({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const { t, i18n } = useTranslation();
  const [size, setSize] = useState({ rows: 0, cols: 0 });
  const number = (value: number) => value.toLocaleString(i18n.language);
  const label = (rows: number, cols: number) =>
    t("insert.tableSize", { rows: number(rows), cols: number(cols) });

  return (
    <div className="p-1.5" onMouseLeave={() => setSize({ rows: 0, cols: 0 })}>
      <div className="mb-1.5 text-xs text-ink-muted">
        {size.rows ? label(size.rows, size.cols) : t("insert.table")}
      </div>
      <div
        className="grid w-max gap-0.5"
        style={{ gridTemplateColumns: `repeat(${COLUMNS}, 1fr)` }}
      >
        {Array.from({ length: ROWS * COLUMNS }, (_, index) => {
          const rows = Math.floor(index / COLUMNS) + 1;
          const cols = (index % COLUMNS) + 1;
          const show = () => setSize({ rows, cols });
          return (
            <button
              key={index}
              type="button"
              aria-label={label(rows, cols)}
              onMouseEnter={show}
              onFocus={show}
              onClick={() => onPick(rows, cols)}
              className={clsx(
                "size-5 rounded-[3px] border",
                rows <= size.rows && cols <= size.cols
                  ? "border-accent-text bg-accent-soft"
                  : "border-line-strong",
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

/** A menu row that turns into a field for the address. */
function LinkRow({ editor, close }: { editor: Editor; close: () => void }) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [address, setAddress] = useState<string>(
    () => editor.getAttributes("link").href ?? "",
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const typed = address.trim();
    close();
    if (!typed) return;
    const href = /^([a-z][a-z\d+.-]*:|#|\/)/i.test(typed)
      ? typed
      : `https://${typed}`;
    const chain = focusedChain(editor).extendMarkRange("link");
    if (editor.state.selection.empty && !editor.isActive("link")) {
      chain
        .insertContent({
          type: "text",
          text: typed,
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    } else {
      chain.setLink({ href }).run();
    }
  };

  if (!isOpen) {
    return (
      <MenuRow icon={<LuLink />} onClick={() => setIsOpen(true)}>
        {t("insert.link")}
      </MenuRow>
    );
  }
  return (
    <form onSubmit={submit} className="flex gap-2 p-1.5">
      <input
        type="text"
        dir="ltr"
        autoFocus
        autoComplete="off"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        aria-label={t("insert.linkAddress")}
        placeholder="https://"
        className="h-7 w-52 rounded-control border border-line-strong bg-surface px-2 text-xs outline-none focus:border-accent-text"
      />
      <UnifiedButton type="submit" size="small" variant="contained">
        {t("insert.link")}
      </UnifiedButton>
    </form>
  );
}

/** Table, picture, link and page break. */
export default function InsertMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const pictureInput = useRef<HTMLInputElement>(null);

  const addPicture = async (file: File | undefined) => {
    if (!file) return;
    try {
      await insertPicture(editor.view, file);
      editor.view.focus();
    } catch (error) {
      console.error(error);
      notify("error", t("insert.pictureError"));
    }
  };

  return (
    <>
      <Popover
        label={t("insert.label")}
        returnFocusTo={() => editorElement(editor)}
        trigger={
          <ButtonWithIcon
            btnSize="sm"
            label={t("insert.label")}
            icon={<LuPlus size={18} />}
          />
        }
      >
        {(close) => (
          <>
            <TableSize
              onPick={(rows, cols) => {
                close();
                focusedChain(editor)
                  .insertTable({ rows, cols, withHeaderRow: false })
                  .run();
              }}
            />
            <MenuRow
              icon={<LuImage />}
              onClick={() => {
                close();
                pictureInput.current?.click();
              }}
            >
              {t("insert.picture")}
            </MenuRow>
            <MenuRow
              icon={<LuSeparatorHorizontal />}
              onClick={() => {
                close();
                editor.view.focus();
                insertPageBreak(editor);
              }}
            >
              {t("insert.pageBreak")}
            </MenuRow>
            {editor.isActive("link") && (
              <MenuRow
                icon={<LuUnlink />}
                onClick={() => {
                  close();
                  focusedChain(editor).extendMarkRange("link").unsetLink().run();
                }}
              >
                {t("insert.unlink")}
              </MenuRow>
            )}
            <LinkRow editor={editor} close={close} />
          </>
        )}
      </Popover>
      <input
        ref={pictureInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          addPicture(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
