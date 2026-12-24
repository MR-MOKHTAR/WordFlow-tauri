import useFilesContext from "../FilesContext/useFilesContext";

/** The open note. */
export default function useFileName() {
  const { activeFile, setActiveFile } = useFilesContext();
  return { fileName: activeFile, setFileName: setActiveFile };
}
