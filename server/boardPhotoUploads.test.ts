import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import sharp from "sharp";
import { publishBoardPhotos, stageBoardPhotoUploads } from "./boardPhotoUploads";

test("listing photos strip GPS metadata before public upload serving and preserve rotation and animated frames", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "zaylist-board-photo-test-"));
  const stage = stageBoardPhotoUploads(root);
  const app = express();
  app.use("/uploads", express.static(root));
  app.post("/photo", stage.array("photos", 2), async (req, res) => {
    const files = req.files as Express.Multer.File[];
    for (const file of files) {
      const staged = await fetch(new URL(`/uploads/.board-staging/${file.filename}`, base));
      assert.equal(staged.status, 404, "the original upload must be unreachable before finalization");
    }
    try {
      res.json(await publishBoardPhotos(files));
    } catch {
      res.sendStatus(400);
    }
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  });

  const original = await sharp({ create: { width: 20, height: 12, channels: 3, background: "red" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "45/1 31/1 12/1", GPSLongitudeRef: "W", GPSLongitude: "122/1 36/1 15/1" },
    })
    .withXmp("<x:xmpmeta xmlns:x='adobe:ns:meta/'>Synthetic private location</x:xmpmeta>")
    .toBuffer();
  const metadata = await sharp(original).metadata();
  assert.equal(metadata.orientation, 6);
  assert.ok(metadata.exif?.includes(Buffer.from([0x25, 0x88])) || metadata.exif?.includes(Buffer.from([0x88, 0x25])), "the fixture must carry a GPS IFD");
  assert.ok(metadata.xmp);
  const raw = Buffer.concat([Buffer.alloc(8 * 8 * 3, 20), Buffer.alloc(8 * 8 * 3, 130)]);
  const animated = await sharp(raw, { raw: { width: 8, height: 16, channels: 3, pageHeight: 8 } }).gif({ delay: [90, 120], loop: 0 }).toBuffer();
  const submit = async (photos: [Buffer, string, string][]) => {
    const form = new FormData();
    for (const [data, name, type] of photos) form.append("photos", new Blob([new Uint8Array(data)], { type }), name);
    return fetch(new URL("/photo", base), { method: "POST", body: form });
  };
  const response = await submit([[original, "private-example.jpg", "image/jpeg"], [animated, "listing-animation.gif", "image/gif"]]);
  assert.equal(response.status, 200);
  const [photoUrl, animationUrl] = await response.json() as string[];
  const photoResponse = await fetch(new URL(photoUrl, base));
  const clean = await sharp(Buffer.from(await photoResponse.arrayBuffer())).metadata();
  assert.equal(clean.width, 12);
  assert.equal(clean.height, 20);
  assert.equal(clean.exif, undefined);
  assert.equal(clean.xmp, undefined);
  const animationResponse = await fetch(new URL(animationUrl, base));
  const cleanAnimation = await sharp(Buffer.from(await animationResponse.arrayBuffer()), { animated: true }).metadata();
  assert.equal(cleanAnimation.pages, 2);
  assert.deepEqual(cleanAnimation.delay, [90, 120]);

  const invalid = await submit([[original, "valid.jpg", "image/jpeg"], [Buffer.from("forged image bytes"), "spoof.jpg", "image/jpeg"]]);
  assert.equal(invalid.status, 400);
  assert.deepEqual((await readdir(root)).sort(), [".board-staging", path.basename(photoUrl), path.basename(animationUrl)].sort());
  assert.deepEqual(await readdir(path.join(root, ".board-staging")), []);
});
