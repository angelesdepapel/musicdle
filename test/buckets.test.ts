import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketLabel, bucketOf, REISSUES, TRACKS } from "../src/logic/buckets.ts";

test("los límites son superiores exclusivos", () => {
  assert.equal(bucketOf(7, TRACKS), 0);
  assert.equal(bucketOf(8, TRACKS), 1);
  assert.equal(bucketOf(9, TRACKS), 1);
  assert.equal(bucketOf(10, TRACKS), 2);
  assert.equal(bucketOf(16, TRACKS), 5);
  assert.equal(bucketOf(99, TRACKS), 5);
});

test("reediciones: ninguna, 1, 2–4, 5 +", () => {
  assert.equal(bucketLabel(0, REISSUES), "ninguna");
  assert.equal(bucketLabel(1, REISSUES), "1");
  assert.equal(bucketLabel(2, REISSUES), "2–4");
  assert.equal(bucketLabel(4, REISSUES), "2–4");
  assert.equal(bucketLabel(5, REISSUES), "5 +");
});
