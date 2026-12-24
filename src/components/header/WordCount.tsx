import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { countText } from "../../Utils/textStats";
import { useCellsContext } from "../contexts/cell/useCellsContext";
import Tooltip from "../ui/Tooltip";

/** Words of the whole note; the tooltip adds the number of characters. */
export default function WordCount() {
  const { t, i18n } = useTranslation();
  const { cells } = useCellsContext();
  const { words, characters } = useMemo(
    () => countText(cells.map((cell) => cell.content)),
    [cells],
  );
  const format = (value: number) => value.toLocaleString(i18n.language);

  return (
    <Tooltip content={t("count.characters", { value: format(characters) })}>
      <span className="px-2 text-xs whitespace-nowrap opacity-90 max-lg:hidden">
        {t("count.words", { value: format(words) })}
      </span>
    </Tooltip>
  );
}
