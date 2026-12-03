// SPDX-License-Identifier: MIT
// Copyright (c) 2026 SCTG Development - Ronan Le Meillat
import test from "node:test";
import assert from "node:assert/strict";
import { baseImageUrl, imageId } from "./images.js";

test("baseImageUrl strips the Google size suffix only", () => {
  assert.equal(baseImageUrl("https://lh3.googleusercontent.com/a/ABC=w36-h36-p-rp-mo-br100"), "https://lh3.googleusercontent.com/a/ABC");
  // the "=" of a query string is not a size parameter
  assert.equal(baseImageUrl("https://example.com/x?id=1/2"), "https://example.com/x?id=1/2");
  assert.equal(baseImageUrl("https://example.com/plain"), "https://example.com/plain");
});

test("imageId is stable whatever the requested size", () => {
  const a = imageId("https://lh3.googleusercontent.com/a/ABC=w36-h36");
  const b = imageId("https://lh3.googleusercontent.com/a/ABC=s192-c");
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.notEqual(a, imageId("https://lh3.googleusercontent.com/a/OTHER=s192-c"));
});
