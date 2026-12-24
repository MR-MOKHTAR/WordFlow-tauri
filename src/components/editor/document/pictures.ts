import { invoke } from "@tauri-apps/api/core";
import type { EditorView } from "@tiptap/pm/view";

/** Formats that Word can show. Others are stored as PNG. */
const KEPT = ["image/png", "image/jpeg", "image/gif"];
/** A picture that is wider than this is shown smaller at first, in pixels. */
const MAX_WIDTH = 600;

async function load(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toPng(image: HTMLImageElement): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), "image/png"),
  );
}

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Stores a picture in the app and puts it at the cursor. */
export async function insertPicture(view: EditorView, file: File) {
  const image = await load(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  const stored = KEPT.includes(file.type) ? file : await toPng(image);
  const media = await invoke<string>("store_media", {
    extension: stored.type.replace("image/", ""),
    data: await toBase64(stored),
  });
  if (view.isDestroyed) return;

  const scale = Math.min(1, MAX_WIDTH / width);
  const picture = view.state.schema.nodes.image.create({
    media,
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  });
  view.dispatch(view.state.tr.replaceSelectionWith(picture).scrollIntoView());
}
