import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketLabel, bucketOf, REISSUES, TRACKS } from "../src/logic/buckets.ts";

test("los límites son superiores exclusivos", () => {
  assert.equal(bucketOf(6, TRACKS), 0);
  assert.equal(bucketOf(7, TRACKS), 1);
  assert.equal(bucketOf(9, TRACKS), 1);
  assert.equal(bucketOf(10, TRACKS), 2);
  assert.equal(bucketOf(21, TRACKS), 5);
  assert.equal(bucketOf(99, TRACKS), 5);
});

test("reediciones: ninguna, 1, pocas, muchas", () => {
  assert.equal(bucketLabel(0, REISSUES), "ninguna");
  assert.equal(bucketLabel(1, REISSUES), "1");
  assert.equal(bucketLabel(2, REISSUES), "pocas (2–9)");
  assert.equal(bucketLabel(9, REISSUES), "pocas (2–9)");
  assert.equal(bucketLabel(10, REISSUES), "muchas (10 +)");
});
