// Pictures added in the chat box are redrawn before they're sent:
// - at most 1536 px on the long side (plenty for the models, quick to send on phones)
// - turned the right way up (phone photos store that separately)
// - without hidden details such as where a photo was taken
const MAX_SIDE = 1536;
const MAX_FILE = 40 * 1024 * 1024; // bigger files aren't opened at all
const KEEP_PNG_UNDER = 2.5 * 1024 * 1024; // screenshots stay sharp as PNG; big ones become JPEG

export const PICTURE_ACCEPT = 'image/png,image/jpeg,image/webp';

const UNREADABLE = "That picture can't be opened. Please choose a JPEG, PNG or WebP.";

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function shrinkPicture(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a picture (JPEG, PNG or WebP).');
  if (file.size > MAX_FILE) throw new Error('That picture is too big. Please use one under 40 MB.');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(UNREADABLE);
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); throw new Error(UNREADABLE); }

  if (file.type === 'image/png') {
    ctx.drawImage(bitmap, 0, 0, width, height);
    const png = await toBlob(canvas, 'image/png');
    if (png && png.size <= KEEP_PNG_UNDER) { bitmap.close(); return png; }
  }
  // JPEG has no see-through parts: put the picture on white
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.9);
  if (!jpeg) throw new Error(UNREADABLE);
  return jpeg;
}

// The first picture among dropped or pasted files, if any
export const firstPicture = (files: FileList | File[] | null | undefined) =>
  [...(files ?? [])].find((f) => f.type.startsWith('image/'));
