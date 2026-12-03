// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat

/**
 * Interactive harvest of the reviews of ONE Google Maps listing that the user manages.
 *
 * Design choices (deliberate, please keep them):
 *  - always HEADFUL and attended: a human accepts the cookie consent, solves any CAPTCHA,
 *    opens the reviews tab and chooses the sort order. The tool never bypasses these checks:
 *    no headless mode, no proxy rotation, no stealth plugin, no CAPTCHA solver;
 *  - ONE place id per run: this is a backup tool for your own listing, not a crawler;
 *  - the caller must explicitly attest that they manage the listing (`confirmOwnership: true`).
 *
 * Maintenance note: Google Maps uses minified CSS class names that change without notice.
 * All of them are gathered in `DEFAULT_SELECTORS` and can be overridden through the
 * `selectors` option, so a breakage can be fixed without waiting for a new release.
 * `data-review-id` and `aria-label` are far more stable than the classes.
 */
import { chromium, type Page } from "playwright-core";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { parseRelativeDate } from "./relative-date.js";
import type { SeedData, SeedReview } from "./types.js";

/** Every Google Maps selector used by the harvest. */
export interface Selectors {
  /** One review card; carries the stable `data-review-id` attribute. */
  review: string;
  /** Scrollable container holding the list of reviews. */
  scrollPane: string;
  author: string;
  avatar: string;
  /** Photo thumbnails attached to a review: the picture is a CSS background-image. */
  photo: string;
  /** Star rating: its aria-label looks like "5 étoiles" / "5 stars". */
  stars: string;
  date: string;
  text: string;
  /** "Plus" / "More" button that expands a truncated review. */
  more: string;
  ownerReply: string;
  /** Overall rating block (big number) at the top of the Reviews tab. */
  overallRating: string;
  /** Small texts of the header; the one matching /avis|reviews/ holds the total count. */
  overallCount: string;
}

/** Selectors known to work at the time of writing (see the maintenance note above). */
export const DEFAULT_SELECTORS: Selectors = {
  review: "div[data-review-id].jftiEf, div.jftiEf[data-review-id]",
  scrollPane: "div.m6QErb.DxyBCb.kA9KIf.dS8AEf",
  author: ".d4r55",
  avatar: "img.NBa7we",
  photo: "button.Tya61d",
  stars: "span.kvMYJc[role='img']",
  date: ".rsqaWe",
  text: ".MyEned .wiI7pd",
  more: "button.w8nwRe",
  ownerReply: ".CDe7pd .wiI7pd",
  overallRating: "div.fontDisplayLarge",
  overallCount: "div.fontBodySmall",
};

/** Options of `harvestReviews`. */
export interface HarvestOptions {
  /** Google place id of the listing, e.g. "ChIJ...". */
  placeId: string;
  /**
   * Attestation that YOU own or manage this listing. The literal `true` is required on
   * purpose: read the "Responsible use" section of the README before setting it.
   */
  confirmOwnership: true;
  /** UI language of Google Maps, "fr" (default) or "en". Relative dates are only parsed in these two. */
  language?: "fr" | "en";
  /** Chrome profile kept between runs so that the consent choice is remembered. */
  profileDir?: string;
  /** Overrides of the default CSS selectors (merged over `DEFAULT_SELECTORS`). */
  selectors?: Partial<Selectors>;
  /**
   * Called when the human must act in the browser; must resolve when they are done.
   * Defaults to a prompt in the terminal ("press Enter").
   */
  waitForUser?: (message: string) => Promise<void>;
  /** Progress / warning sink, defaults to console. */
  log?: (message: string) => void;
}

/** Stop scrolling after this many consecutive rounds without any new review. */
const MAX_IDLE_ROUNDS = 6;

/** Default `waitForUser`: block until the user presses Enter in the terminal. */
async function waitForEnter(message: string): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(message);
  rl.close();
}

/**
 * Scroll the reviews pane until no new review appears for MAX_IDLE_ROUNDS rounds.
 * @returns the number of reviews loaded in the DOM
 */
async function scrollAllReviews(page: Page, S: Selectors, log: (m: string) => void): Promise<number> {
  let previous = 0;
  let idle = 0;
  while (idle < MAX_IDLE_ROUNDS) {
    await page.evaluate((sel) => {
      const pane = document.querySelector(sel);
      if (pane) pane.scrollTo(0, pane.scrollHeight);
    }, S.scrollPane);
    await page.waitForTimeout(1200);
    const count = await page.locator(S.review).count();
    idle = count === previous ? idle + 1 : 0;
    previous = count;
    process.stdout.write(`\r${count} reviews loaded...`);
  }
  process.stdout.write("\n");
  log(`Scrolling finished: ${previous} reviews in the DOM`);
  return previous;
}

/**
 * Read every review currently in the DOM. Runs inside the browser, so it must not
 * reference anything from the Node scope: the selectors are passed as an argument.
 */
async function extractRawReviews(page: Page, S: Selectors) {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel.review)).map((el) => ({
      id: el.getAttribute("data-review-id") ?? "",
      author: el.querySelector(sel.author)?.textContent?.trim() ?? "",
      authorPhoto: el.querySelector<HTMLImageElement>(sel.avatar)?.src ?? "",
      // Only the thumbnails displayed in the card are visible: a "+N" overlay on the 4th one hides the others
      photoUrls: Array.from(el.querySelectorAll<HTMLElement>(sel.photo))
        .map((b) => /url\("?([^")]+)"?\)/.exec(getComputedStyle(b).backgroundImage)?.[1] ?? "")
        .filter(Boolean),
      stars: el.querySelector(sel.stars)?.getAttribute("aria-label") ?? "",
      date: el.querySelector(sel.date)?.textContent?.trim() ?? "",
      text: el.querySelector(sel.text)?.textContent?.trim() ?? "",
      ownerReply: el.querySelector(sel.ownerReply)?.textContent?.trim() ?? "",
    }));
  }, S);
}

/**
 * Open Chrome, let the user get to the reviews list, then scroll and read it.
 *
 * Images are NOT downloaded here: the returned reviews still carry Google URLs; pass the
 * result to `archiveImages` to download them and obtain the final document.
 *
 * @throws if `confirmOwnership` is not exactly `true` (guards untyped JS callers too)
 * @returns the harvested reviews, newest first
 */
export async function harvestReviews(options: HarvestOptions): Promise<SeedData> {
  if (options.confirmOwnership !== true) {
    throw new Error("confirmOwnership: true is required: this tool is only for listings you manage.");
  }
  if (!/^[A-Za-z0-9_-]{10,}$/.test(options.placeId)) {
    throw new Error(`"${options.placeId}" does not look like a Google place id (expected something like ChIJ...)`);
  }
  const S: Selectors = { ...DEFAULT_SELECTORS, ...options.selectors };
  const language = options.language ?? "fr";
  const log = options.log ?? ((m: string) => console.log(m));
  const waitForUser = options.waitForUser ?? waitForEnter;
  const profileDir = options.profileDir ?? path.join(os.homedir(), ".cache", "sctg-google-review-profile");

  // `channel: "chrome"` drives the Chrome installed on the machine: no browser download needed.
  // headless is hard-coded to false: a human must be able to see and answer Google's checks.
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: "chrome",
    headless: false,
    locale: language === "fr" ? "fr-FR" : "en-GB",
    viewport: { width: 1280, height: 900 },
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`https://www.google.com/maps/place/?q=place_id:${options.placeId}&hl=${language}`);

    const tab = language === "fr" ? "'Avis'" : "'Reviews'";
    const newest = language === "fr" ? "'Les plus récents'" : "'Newest'";
    await waitForUser(
      `\nIn Chrome: accept the cookies / solve any CAPTCHA, open the ${tab} tab and sort by ${newest}.\n` +
        "Press Enter here when the list of reviews is visible... "
    );

    await scrollAllReviews(page, S, log);
    log("Expanding truncated texts...");
    // Errors are ignored because a card may re-render while it is being clicked
    for (const button of await page.locator(S.more).all()) {
      await button.click({ timeout: 1000 }).catch(() => undefined);
    }

    const raw = await extractRawReviews(page, S);
    const now = new Date();
    const reviews: SeedReview[] = raw
      .filter((r) => r.id)
      .map((r) => ({
        id: r.id,
        author: r.author,
        authorPhoto: r.authorPhoto || undefined,
        photoUrls: r.photoUrls.length ? r.photoUrls : undefined,
        rating: parseInt(r.stars, 10) || 0,
        text: r.text,
        // An unparsable label falls back to "now"; it is flagged approximate so nobody trusts it
        publishedAt: (parseRelativeDate(r.date, now) ?? now).toISOString(),
        approximateDate: true,
        ownerReply: r.ownerReply || undefined,
        source: "scrape" as const,
      }))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

    // Health checks: a silent selector breakage must not produce a plausible-looking empty file
    if (reviews.length === 0) log("WARNING: 0 reviews found: the selectors probably changed (see the `selectors` option of harvestReviews).");
    const unparsed = raw.filter((r) => r.id && !parseRelativeDate(r.date, now));
    if (unparsed.length) log(`WARNING: ${unparsed.length} review(s) with an unreadable date, e.g. "${unparsed[0].date}"`);
    const noRating = reviews.filter((r) => !r.rating).length;
    if (noRating) log(`WARNING: ${noRating} review(s) without a readable rating: check the "stars" selector`);

    const overall = await page
      .evaluate((sel) => {
        const rating = document.querySelector(sel.overallRating)?.textContent ?? "";
        const counts = Array.from(document.querySelectorAll(sel.overallCount)).map((e) => e.textContent ?? "");
        return { rating, count: counts.find((t) => /avis|reviews/i.test(t)) ?? "" };
      }, S)
      .catch(() => ({ rating: "", count: "" }));

    return {
      placeId: options.placeId,
      rating: parseFloat(overall.rating.replace(",", ".")) || null,
      userRatingCount: parseInt(overall.count.replace(/\D/g, ""), 10) || null,
      updatedAt: now.toISOString(),
      reviews,
    };
  } finally {
    await context.close();
  }
}
