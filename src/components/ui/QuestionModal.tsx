import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQuestion } from "../../stores/question";
import UnifiedButton from "./Buttons/UnifiedButton";
import MyModal from "./MyModal";

/** Shows the question that askUser() is waiting for. */
export default function QuestionModal() {
  const { t } = useTranslation();
  const question = useQuestion((s) => s.question);
  const cancel = useCallback(() => question?.answer(null), [question]);
  if (!question) return null;

  return (
    <MyModal contentSize="md" hasXbtn={false} onClose={cancel}>
      <h2 className="mb-2 font-bold">{question.title}</h2>
      <p className="mb-5 text-sm leading-7 text-ink-muted">
        {question.message}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <UnifiedButton onClick={cancel} color="info" variant="text">
          {t("common.cancel")}
        </UnifiedButton>
        {question.choices.map(({ value, label, main }) => (
          <UnifiedButton
            key={value}
            autoFocus={main}
            color={main ? "primary" : "info"}
            variant={main ? "contained" : "outlined"}
            onClick={() => question.answer(value)}
          >
            {label}
          </UnifiedButton>
        ))}
      </div>
    </MyModal>
  );
}
