// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat
import test from "node:test";
import assert from "node:assert/strict";
import { parseRelativeDate } from "./relative-date.js";

const now = new Date("2026-12-02T00:00:00Z");
const day = (label: string) => parseRelativeDate(label, now)?.toISOString().slice(0, 10);

test("parses French and English relative dates", () => {
  assert.equal(day("il y a 3 mois"), "2026-09-01");
  assert.equal(day("il y a un an"), "2025-12-01");
  assert.equal(day("a month ago"), "2026-11-01");
  assert.equal(day("2 weeks ago"), "2026-11-18");
  assert.equal(day("il y a 2 ans"), "2024-12-01");
});

test("ignores the edited prefix", () => {
  assert.equal(day("Modifié il y a 5 jours"), "2026-11-27");
});

test("returns null for unknown text", () => {
  assert.equal(parseRelativeDate("bidon", now), null);
});
