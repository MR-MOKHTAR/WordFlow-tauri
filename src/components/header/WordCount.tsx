import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { countText } from "../../Utils/textStats";
import { useOpenNote } from "../../stores/notes";
import Tooltip from "../ui/Tooltip";

/** Words of the whole note; the tooltip adds the number of characters. */
export default function WordCount() {
  const { t, i18n } = useTranslation();
  const content = useOpenNote()?.content ?? "";
  const { words, characters } = useMemo(() => countText(content), [content]);
  const format = (value: number) => value.toLocaleString(i18n.language);

  return (
    <Tooltip content={t("count.characters", { value: format(characters) })}>
      <span className="px-2 text-xs whitespace-nowrap opacity-90 max-[1160px]:hidden">
        {t("count.words", { value: format(words) })}
      </span>
    </Tooltip>
  );
}
