#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat

/**
 * Command line interface of @sctg/google-review.
 *
 *   google-review harvest --place-id ChIJ... --i-own-this-listing [--out DIR] [--lang fr|en]
 *   google-review images  --place-id ChIJ... [--out DIR]
 *
 * `harvest` opens Chrome (attended), reads the reviews, archives the images and writes
 * `<out>/google-reviews-<placeId>.json` + `<out>/images/*.webp`.
 * `images` re-runs only the image archiving on an existing JSON (no browser involved).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { harvestReviews } from "./harvest.js";
import { archiveImages } from "./images.js";
import type { SeedData } from "./types.js";

const BANNER = `
@sctg/google-review - FOR LISTINGS YOU OWN OR MANAGE ONLY
  * Reading Google Maps with automation may violate Google's Terms of Service.
  * The harvested data contains personal data (names, photos): GDPR/privacy law applies.
  * Never use this tool on a listing you do not manage, nor to build a database of reviews.
  Read the "Responsible use" section of the README before continuing.
`;

const USAGE = `Usage:
  google-review harvest --place-id <id> --i-own-this-listing [--out <dir>] [--lang fr|en] [--profile-dir <dir>]
  google-review images  --place-id <id> [--out <dir>]

Environment: GOOGLE_REVIEW_I_OWN_THIS_LISTING=yes is accepted instead of --i-own-this-listing.`;

/** Parse the command line, run the requested command, and exit with a non-zero code on failure. */
async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "place-id": { type: "string" },
      out: { type: "string", default: "./google-reviews-data" },
      lang: { type: "string", default: "fr" },
      "profile-dir": { type: "string" },
      "i-own-this-listing": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const command = positionals[0];
  const placeId = values["place-id"] ?? "";
  if (values.help || !command || !placeId || !["harvest", "images"].includes(command)) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 1);
  }
  if (values.lang !== "fr" && values.lang !== "en") {
    console.error('--lang must be "fr" or "en"');
    process.exit(1);
  }
  const outDir = values.out as string;
  const file = path.join(outDir, `google-reviews-${placeId}.json`);
  console.error(BANNER);

  if (command === "harvest") {
    const attested = values["i-own-this-listing"] || process.env.GOOGLE_REVIEW_I_OWN_THIS_LISTING === "yes";
    if (!attested) {
      console.error("Refusing to run: pass --i-own-this-listing to attest that you manage this listing.");
      process.exit(1);
    }
    const seed = await harvestReviews({
      placeId,
      confirmOwnership: true,
      language: values.lang,
      profileDir: values["profile-dir"],
    });
    await fs.mkdir(outDir, { recursive: true });
    const data = await archiveImages(seed, outDir);
    await fs.writeFile(file, JSON.stringify(data, null, 2));
    console.log(`Wrote ${data.reviews.length} reviews and ${Object.keys(data.images).length} images to ${outDir}`);
  } else {
    const seed = JSON.parse(await fs.readFile(file, "utf8")) as SeedData;
    const data = await archiveImages(seed, outDir);
    await fs.writeFile(file, JSON.stringify(data, null, 2));
    console.log(`${Object.keys(data.images).length} images in ${path.join(outDir, "images")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
