// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat

/**
 * One Google review of the business listing.
 * The shape is source-agnostic so that reviews coming from different sources
 * (this tool, an official API...) can be merged into a single list.
 */
export interface GoogleReview {
  /**
   * Stable identifier of the review: the `data-review-id` attribute of the Google Maps DOM.
   * It is the deduplication key when merging several harvests.
   */
  id: string;
  /** Display name of the author (personal data, see the README). */
  author: string;
  /** Id (key of `GoogleReviewsData.images`) of the archived avatar of the author, if any. */
  authorImage?: string;
  /** Ids (keys of `GoogleReviewsData.images`) of the photos attached to the review, if any. */
  photos?: string[];
  /** Rating from 1 to 5 (0 when it could not be read: check the selectors). */
  rating: number;
  /** Review text in the language it was written in (empty for rating-only reviews). */
  text: string;
  /** ISO 8601 publication date. See `approximateDate` for its reliability. */
  publishedAt: string;
  /**
   * true when `publishedAt` was computed from a relative date such as "3 months ago"
   * (the only thing Google Maps displays), so it is only precise to about one month.
   */
  approximateDate: boolean;
  /** Reply of the business owner, if any. */
  ownerReply?: string;
  /** Where the review came from. Always "scrape" for this package; "api" is reserved for merges with official APIs. */
  source: "scrape" | "api";
}

/**
 * Metadata of one archived image. The picture itself lives in its own WebP file named
 * after `id`, never inside the JSON (it would bloat a document that is read often).
 */
export interface GoogleReviewImage {
  /**
   * Unique id = first 16 hex chars of the SHA-256 of the source URL WITHOUT its size
   * parameters. Stable between runs: re-running never downloads or stores the same
   * picture twice, and two reviews sharing a picture share one file.
   */
  id: string;
  /** "avatar" (square crop of the author) or "photo" (picture attached to the review). */
  kind: "avatar" | "photo";
  /** Width of the stored WebP in pixels. */
  width: number;
  /** Height of the stored WebP in pixels. */
  height: number;
  /** Size of the stored WebP in bytes. */
  bytes: number;
  /** Original Google URL (without size parameters), kept for traceability only: it may expire. */
  sourceUrl: string;
}

/** Final document written by the tool for one place. */
export interface GoogleReviewsData {
  placeId: string;
  /** Overall rating displayed on the listing (e.g. 4.9), null if it could not be read. */
  rating: number | null;
  /** Total number of ratings displayed on the listing, null if it could not be read. */
  userRatingCount: number | null;
  /** ISO 8601 date of the harvest. */
  updatedAt: string;
  /** Archive of every image referenced by the reviews, indexed by image id. */
  images: Record<string, GoogleReviewImage>;
  /** Reviews, newest first. */
  reviews: GoogleReview[];
}

/**
 * A review as produced by the harvest step, BEFORE the images are archived: the images
 * are still plain Google URLs. `archiveImages` replaces them with ids.
 */
export type SeedReview = Omit<GoogleReview, "authorImage" | "photos"> &
  Partial<Pick<GoogleReview, "authorImage" | "photos">> & {
    /** URL of the avatar as displayed by Google Maps (36 px thumbnail). */
    authorPhoto?: string;
    /** URLs of the photos attached to the review. */
    photoUrls?: string[];
  };

/** Same as `GoogleReviewsData` but with not-yet-archived reviews. */
export type SeedData = Omit<GoogleReviewsData, "reviews" | "images"> & {
  reviews: SeedReview[];
  images?: GoogleReviewsData["images"];
};
