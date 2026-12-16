import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import sharp from "sharp";

const MAX_PHOTO_PIXELS = 50_000_000; // Allows a 48 MP phone photo while capping multi-frame decodes.
const extensions = { jpeg: "jpg", png: "png", gif: "gif", webp: "webp" } as const;
type BoardPhotoFormat = keyof typeof extensions;

/** Stage incoming bytes in a dot directory that the public static handler excludes. */
export function stageBoardPhotoUploads(uploadDirectory: string) {
  const stagingDirectory = path.join(uploadDirectory, ".board-staging");
  mkdirSync(stagingDirectory, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: stagingDirectory,
      filename: (_req, _file, callback) => callback(null, `board-${randomUUID()}`),
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, callback) => callback(null, /^image\/(jpeg|jpg|png|gif|webp)$/.test(file.mimetype)),
  });
}

/** Publish a batch only after decoding the originals and dropping embedded metadata. */
export async function publishBoardPhotos(files: Express.Multer.File[]): Promise<string[]> {
  const staged: { from: string; to: string; filename: string }[] = [];
  const publishedPaths: string[] = [];
  const cleanPaths = files.map(file => `${file.path}.clean`);
  try {
    for (const [index, file] of files.entries()) {
      const image = sharp(file.path, { animated: true, limitInputPixels: MAX_PHOTO_PIXELS, failOn: "error" });
      const { format, orientation, width, height, pageHeight, pages = 1 } = await image.metadata();
      if (!width || !height || width * (pageHeight ? pageHeight * pages : height) > MAX_PHOTO_PIXELS) {
        throw new Error("The decoded image is too large.");
      }
      if (!format || !Object.hasOwn(extensions, format)) throw new Error("Choose a JPEG, PNG, GIF, or WebP image.");
      const photoFormat = format as BoardPhotoFormat;
      const filename = `${file.filename}.${extensions[photoFormat]}`;
      if (orientation && orientation !== 1) image.autoOrient();
      const clean = photoFormat === "jpeg" ? image.jpeg({ quality: 92 }) : image.toFormat(photoFormat);
      await clean.toFile(cleanPaths[index]);
      staged.push({ from: cleanPaths[index], to: path.join(path.dirname(file.destination), filename), filename });
    }
    for (const { from, to } of staged) {
      await rename(from, to);
      publishedPaths.push(to);
    }
    return staged.map(({ filename }) => `/uploads/${filename}`);
  } catch (error) {
    await Promise.allSettled(publishedPaths.map(published => rm(published, { force: true })));
    throw error;
  } finally {
    await Promise.allSettled([...files.map(file => file.path), ...cleanPaths].map(temporary => rm(temporary, { force: true })));
  }
}
