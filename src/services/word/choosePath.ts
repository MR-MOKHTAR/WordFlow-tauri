import { documentDir, homeDir, join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { fileModified } from "./wordFiles";

const LAST_FOLDER_KEY = "wordflow.lastFolder";

/** LibreOffice converts the ones that are not made by a recent Word. */
const READABLE = ["docx", "docm", "dotx", "dotm", "doc", "dot", "odt", "rtf"];

function remember(path: string): string {
  localStorage.setItem(LAST_FOLDER_KEY, path.replace(/[\\/][^\\/]*$/, ""));
  return path;
}

const lastFolder = async () =>
  localStorage.getItem(LAST_FOLDER_KEY) ||
  // Not every Linux system names a folder for documents.
  (await documentDir().catch(homeDir));

/** Lets the user pick a Word file. Resolves to null if they don't. */
export async function chooseWordFile(labels: {
  word: string;
  all: string;
}): Promise<string | null> {
  const path = await open({
    defaultPath: await lastFolder(),
    filters: [
      { name: labels.word, extensions: READABLE },
      { name: labels.all, extensions: ["*"] },
    ],
  });
  return path && remember(path);
}

/** Lets the user pick where to save. Resolves to null if they don't. */
export async function chooseTarget(
  name: string,
  extension: "docx" | "pdf",
  confirmReplace: (fileName: string) => Promise<boolean>,
): Promise<string | null> {
  const fileName = name.replace(/[\\/:*?"<>|]/g, "-");
  const path = await save({
    defaultPath: await join(await lastFolder(), `${fileName}.${extension}`),
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (!path) return null;
  if (path.toLowerCase().endsWith(`.${extension}`)) return remember(path);

  // The dialog has only asked about the name as it was typed.
  const target = `${path}.${extension}`;
  const taken = (await fileModified(target)) !== null;
  if (taken && !(await confirmReplace(`${name}.${extension}`))) return null;
  return remember(target);
}
