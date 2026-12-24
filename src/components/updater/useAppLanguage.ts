import { useTranslation } from "react-i18next";
import type { SupportedLanguage } from "../i18next/i18n";

export default function useAppLanguage(): SupportedLanguage {
  const { i18n } = useTranslation();
  return (i18n.language || "fa").split("-")[0] as SupportedLanguage;
}
