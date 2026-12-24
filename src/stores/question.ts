import { create } from "zustand";

export type Choice<T extends string = string> = {
  value: T;
  label: string;
  /** The choice that Enter picks. */
  main?: boolean;
};

type Question = {
  title: string;
  message: string;
  choices: Choice[];
  answer: (value: string | null) => void;
};

export const useQuestion = create<{ question: Question | null }>(() => ({
  question: null,
}));

/** Asks in a small window. Resolves to null if it is closed without a choice. */
export function askUser<T extends string>(question: {
  title: string;
  message: string;
  choices: Choice<T>[];
}): Promise<T | null> {
  useQuestion.getState().question?.answer(null);
  return new Promise((resolve) => {
    useQuestion.setState({
      question: {
        ...question,
        answer: (value) => {
          useQuestion.setState({ question: null });
          resolve(value as T | null);
        },
      },
    });
  });
}
