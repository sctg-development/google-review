// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat

/** Length in days of each relative unit (French and English, singular and plural). */
const UNIT_DAYS: Array<[RegExp, number]> = [
  [/^(minute|min)s?$/, 1 / 1440],
  [/^(heure|hour|h)s?$/, 1 / 24],
  [/^(jour|day)s?$/, 1],
  [/^(semaine|week)s?$/, 7],
  [/^(mois|month)s?$/, 30.4],
  [/^(an|année|annee|year)s?$/, 365.25],
];

/**
 * Convert the relative date shown by Google Maps ("il y a 3 mois", "a year ago",
 * "il y a un an", "2 weeks ago"...) into an approximate absolute date.
 *
 * Google never exposes the exact date of a review in the public UI, so the result is only
 * as precise as the unit: "3 months ago" is accurate to roughly a month.
 * Only French and English labels are understood.
 *
 * @param label the text displayed next to the review. A leading "Modifié" / "Edited" is ignored.
 * @param now reference date (injectable for tests), defaults to the current time.
 * @returns the approximate date, or null when the text cannot be understood.
 */
export function parseRelativeDate(label: string, now: Date = new Date()): Date | null {
  const cleaned = label
    .toLowerCase()
    .replace(/^(modifié|edited)\s*/, "")
    .replace(/il y a|ago/g, "")
    .trim();
  // "un"/"une"/"a"/"an" mean 1 ("il y a un an", "a month ago")
  const match = cleaned.match(/^(\d+|une?|an?)\s+(\S+)$/);
  if (!match) return null;
  const amount = /^\d+$/.test(match[1]) ? parseInt(match[1], 10) : 1;
  const unit = UNIT_DAYS.find(([re]) => re.test(match[2]));
  if (!unit) return null;
  return new Date(now.getTime() - amount * unit[1] * 86_400_000);
}
