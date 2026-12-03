// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat

/**
 * Archive the images (author avatars + photos attached to reviews) of a harvest as WebP files.
 *
 * Why archive instead of hot-linking the lh3.googleusercontent.com URLs: those URLs are
 * served at the (tiny) size requested, can expire, and hot-linking leaks every visitor's IP
 * to Google. Each picture is downloaded once, resized, converted to WebP and stored as
 * `<outDir>/images/<id>.webp`, where `<id>` is derived from the source URL (see
 * `GoogleReviewImage.id`). The JSON only keeps the ids, never the pixels.
 */
import sharp from "sharp";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { GoogleReview, GoogleReviewImage, GoogleReviewsData, SeedData } from "./types.js";

/** Avatars are stored as a square of this size: enough for a 96 px display on a 2x screen. */
export const AVATAR_SIZE = 192;
/** Review photos are shrunk to fit in a square of this size (never enlarged). */
export const PHOTO_MAX_SIZE = 1280;
/** WebP quality: visually lossless for photos while ~10x smaller than the PNG/JPEG original. */
const WEBP_QUALITY = 80;
/** Number of simultaneous downloads: polite towards Google and enough for a few hundred files. */
const CONCURRENCY = 6;

/**
 * Remove the size parameters Google appends after the last "=" of an image URL
 * (e.g. "...=w36-h36-p-rp-mo-br100"), so that the same picture always gives the same URL.
 */
export function baseImageUrl(url: string): string {
  const eq = url.lastIndexOf("=");
  // the "=" of a query string ("?a=b") is not a size parameter: only strip a suffix
  // that has no "/" or "?" after the "="
  return eq > 0 && !/[/?&]/.test(url.slice(eq + 1)) ? url.slice(0, eq) : url;
}

/** Stable id of an image: first 16 hex chars of the SHA-256 of its size-less URL. */
export function imageId(url: string): string {
  return createHash("sha256").update(baseImageUrl(url)).digest("hex").slice(0, 16);
}

/**
 * Download one image, retrying a few times (Google answers 429/5xx under load).
 * @returns the raw bytes
 * @throws after 3 failed attempts
 */
async function download(url: string): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (e) {
      lastError = e;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError;
}

/**
 * Make sure the WebP of one image exists in `imagesDir` and describe it.
 * Re-uses the file when it is already there (idempotent runs).
 * @param url the Google URL, with or without size parameters
 * @param kind "avatar" → square crop, "photo" → shrunk to fit
 * @param imagesDir folder receiving `<id>.webp`
 */
async function archiveOne(url: string, kind: GoogleReviewImage["kind"], imagesDir: string): Promise<GoogleReviewImage> {
  const id = imageId(url);
  const file = path.join(imagesDir, `${id}.webp`);
  const sourceUrl = baseImageUrl(url);
  const existing = await fs.stat(file).catch(() => null);
  if (!existing) {
    // Ask Google directly for the wanted size: "=s192-c" = 192 px square crop, "=s1280" = max 1280 px
    const wanted = sourceUrl + (kind === "avatar" ? `=s${AVATAR_SIZE}-c` : `=s${PHOTO_MAX_SIZE}`);
    const input = await download(wanted);
    const output =
      kind === "avatar"
        ? sharp(input).resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
        : sharp(input).resize(PHOTO_MAX_SIZE, PHOTO_MAX_SIZE, { fit: "inside", withoutEnlargement: true });
    // rotate() applies the EXIF orientation before the metadata is stripped by the conversion
    await fs.writeFile(file, await output.rotate().webp({ quality: WEBP_QUALITY }).toBuffer());
  }
  const meta = await sharp(file).metadata();
  const { size } = await fs.stat(file);
  return { id, kind, width: meta.width ?? 0, height: meta.height ?? 0, bytes: size, sourceUrl };
}

/**
 * Run `worker` on every item with at most `CONCURRENCY` calls in flight.
 */
async function pool<T>(items: T[], worker: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await worker(item);
    })
  );
}

/**
 * Archive every avatar and photo of the reviews and return the final document.
 *
 * - Reviews keep only ids (`authorImage`, `photos`); the Google URLs are dropped from the output.
 * - An image that cannot be downloaded is skipped with a warning: the review stays valid
 *   and simply has no picture, so one broken URL never blocks the whole run.
 *
 * @param data the harvested document (reviews still carrying Google URLs)
 * @param outDir the `googlesrc` folder; WebP files go to `<outDir>/images/`
 * @returns the document in its final shape, ready to be written / uploaded
 */
export async function archiveImages(data: SeedData, outDir: string): Promise<GoogleReviewsData> {
  const imagesDir = path.join(outDir, "images");
  await fs.mkdir(imagesDir, { recursive: true });

  // 1. Collect the distinct pictures to archive (an avatar can appear on several reviews)
  const wanted = new Map<string, { url: string; kind: GoogleReviewImage["kind"] }>();
  for (const review of data.reviews) {
    if (review.authorPhoto) wanted.set(imageId(review.authorPhoto), { url: review.authorPhoto, kind: "avatar" });
    for (const url of review.photoUrls ?? []) wanted.set(imageId(url), { url, kind: "photo" });
  }

  // 2. Download + convert them
  const images: Record<string, GoogleReviewImage> = {};
  let done = 0;
  await pool([...wanted.values()], async ({ url, kind }) => {
    try {
      const image = await archiveOne(url, kind, imagesDir);
      images[image.id] = image;
    } catch (e) {
      console.warn(`\n${kind} skipped (${(e as Error).message}): ${baseImageUrl(url)}`);
    }
    process.stdout.write(`\r${++done}/${wanted.size} images archived`);
  });
  process.stdout.write("\n");

  // 3. Replace the URLs by ids in the reviews
  const reviews: GoogleReview[] = data.reviews.map(({ authorPhoto, photoUrls, ...review }) => {
    const authorImage = authorPhoto && images[imageId(authorPhoto)] ? imageId(authorPhoto) : review.authorImage;
    const photos = (photoUrls ?? []).map(imageId).filter((id) => images[id]);
    return {
      ...review,
      ...(authorImage ? { authorImage } : {}),
      ...(photos.length ? { photos } : {}),
    };
  });
  return { ...data, images: { ...data.images, ...images }, reviews };
}
