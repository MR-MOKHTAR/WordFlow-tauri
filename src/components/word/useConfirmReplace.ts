import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { askUser } from "../../stores/question";

/** Asks before a file that is already there gets replaced. */
export default function useConfirmReplace() {
  const { t } = useTranslation();
  return useCallback(
    async (name: string) => {
      const answer = await askUser({
        title: t("word.existsTitle"),
        message: t("word.existsMessage", { name }),
        choices: [{ value: "replace", label: t("word.replace"), main: true }],
      });
      return answer === "replace";
    },
    [t],
  );
}
