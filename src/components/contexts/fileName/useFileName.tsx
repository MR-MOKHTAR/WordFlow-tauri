import useFilesContext from "../FilesContext/useFilesContext";

/** The name of the open note. */
export default function useFileName() {
  const { activeFile } = useFilesContext();
  return { fileName: activeFile };
}
