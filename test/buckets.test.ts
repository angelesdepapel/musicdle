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

test("reediciones: < 15, 15–39, 40–99, 100 +", () => {
  assert.equal(bucketLabel(0, REISSUES), "< 15");
  assert.equal(bucketLabel(14, REISSUES), "< 15");
  assert.equal(bucketLabel(15, REISSUES), "15–39");
  assert.equal(bucketLabel(99, REISSUES), "40–99");
  assert.equal(bucketLabel(100, REISSUES), "100 +");
});
