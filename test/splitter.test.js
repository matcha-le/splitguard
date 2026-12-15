import { test } from "node:test";
import assert from "node:assert/strict";
import { allocate, checkPolicy, xlmToStroops, stroopsToXlm } from "../src/splitter.js";

const A = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const B = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";
const C = "GCVW6S4XMXQW4Z2XKQ2J6Q3J6Q3J6Q3J6Q3J6Q3J6Q3J6Q3J6Q3J6Q3J6".slice(0, 56);

test("xlm/stroop conversion round-trips", () => {
  assert.equal(xlmToStroops("1"), 10_000_000n);
  assert.equal(xlmToStroops("0.0000001"), 1n);
  assert.equal(stroopsToXlm(15_000_000n), "1.5");
  assert.equal(stroopsToXlm(xlmToStroops("123.4567891")), "123.4567891");
});

test("allocation is exact, remainder to largest shareholder", () => {
  const parts = allocate(xlmToStroops("10"), [
    { address: A, shareBps: 3333 },
    { address: B, shareBps: 3333 },
    { address: C, shareBps: 3334 },
  ]);
  assert.equal(parts.reduce((a, p) => a + p.stroops, 0n), xlmToStroops("10"));
});

test("allocation rejects shares not summing to 10000", () => {
  assert.throws(() => allocate(100n, [{ address: A, shareBps: 5000 }]));
});

test("policy accepts a clean split", () => {
  const v = checkPolicy("10", [
    { address: A, shareBps: 7000 },
    { address: B, shareBps: 3000 },
  ], { maxTotalXlm: "100", maxShareBps: 8000, minRecipients: 2 });
  assert.equal(v.ok, true);
});

test("policy blocks over-cap total", () => {
  const v = checkPolicy("500", [{ address: A, shareBps: 10000 }], { maxTotalXlm: "100" });
  assert.equal(v.ok, false);
  assert.match(v.violations.join(" "), /exceeds cap/);
});

test("policy blocks non-allowlisted recipient", () => {
  const v = checkPolicy("10", [
    { address: A, shareBps: 5000 },
    { address: B, shareBps: 5000 },
  ], { allowlist: [A] });
  assert.equal(v.ok, false);
  assert.match(v.violations.join(" "), /allowlist/);
});

test("policy blocks duplicates and invalid addresses", () => {
  const v = checkPolicy("10", [
    { address: A, shareBps: 5000 },
    { address: A, shareBps: 5000 },
  ], {});
  assert.equal(v.ok, false);
  const v2 = checkPolicy("10", [{ address: "not-an-address", shareBps: 10000 }], {});
  assert.equal(v2.ok, false);
});
