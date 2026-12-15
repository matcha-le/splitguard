// SplitGuard — policy-guarded payment splitter for Stellar.
// An AI agent (or any automation) proposes a split; SplitGuard checks it
// against a human-set policy before a transaction is ever built.

export const STROOPS_PER_XLM = 10_000_000n;

export function xlmToStroops(xlm) {
  const [whole, frac = ""] = String(xlm).split(".");
  if (!/^\d+$/.test(whole) || !/^\d{0,7}$/.test(frac)) {
    throw new Error(`invalid XLM amount: ${xlm}`);
  }
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0") || "0");
}

export function stroopsToXlm(stroops) {
  const s = BigInt(stroops);
  const whole = s / STROOPS_PER_XLM;
  const frac = (s % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/**
 * Allocate `totalStroops` across recipients by basis points.
 * Remainder stroops go to the largest shareholder so the sum is exact.
 */
export function allocate(totalStroops, recipients) {
  const total = BigInt(totalStroops);
  const bpsSum = recipients.reduce((a, r) => a + r.shareBps, 0);
  if (bpsSum !== 10_000) throw new Error(`shares must sum to 10000 bps, got ${bpsSum}`);
  const parts = recipients.map((r) => ({
    address: r.address,
    shareBps: r.shareBps,
    stroops: (total * BigInt(r.shareBps)) / 10_000n,
  }));
  const allocated = parts.reduce((a, p) => a + p.stroops, 0n);
  const remainder = total - allocated;
  if (remainder > 0n) {
    const largest = parts.reduce((a, p) => (p.shareBps > a.shareBps ? p : a), parts[0]);
    largest.stroops += remainder;
  }
  return parts;
}

/**
 * Policy guard. Returns { ok, violations[] } — never throws on policy
 * breaches so an agent can read the reasons and fix its proposal.
 *
 * policy = {
 *   maxTotalXlm: "100",          // hard cap per split
 *   allowlist: ["G..."],         // optional; empty = any address
 *   maxShareBps: 8000,           // no single recipient above this share
 *   minRecipients: 2,
 * }
 */
export function checkPolicy(totalXlm, recipients, policy = {}) {
  const violations = [];
  const total = xlmToStroops(totalXlm);
  if (total <= 0n) violations.push("total must be positive");
  if (policy.maxTotalXlm && total > xlmToStroops(policy.maxTotalXlm)) {
    violations.push(`total ${totalXlm} XLM exceeds cap ${policy.maxTotalXlm} XLM`);
  }
  if (recipients.length < (policy.minRecipients ?? 1)) {
    violations.push(`need at least ${policy.minRecipients} recipients`);
  }
  const seen = new Set();
  for (const r of recipients) {
    if (!/^G[A-Z2-7]{55}$/.test(r.address)) violations.push(`invalid address: ${r.address}`);
    if (seen.has(r.address)) violations.push(`duplicate recipient: ${r.address}`);
    seen.add(r.address);
    if (policy.allowlist?.length && !policy.allowlist.includes(r.address)) {
      violations.push(`recipient not in allowlist: ${r.address}`);
    }
    if (policy.maxShareBps && r.shareBps > policy.maxShareBps) {
      violations.push(`share ${r.shareBps}bps exceeds max ${policy.maxShareBps}bps for ${r.address}`);
    }
    if (r.shareBps <= 0) violations.push(`share must be positive for ${r.address}`);
  }
  const bpsSum = recipients.reduce((a, r) => a + r.shareBps, 0);
  if (bpsSum !== 10_000) violations.push(`shares sum to ${bpsSum}bps, must be 10000bps`);
  return { ok: violations.length === 0, violations };
}

/** Build (but do not sign/submit) a Stellar payment-split transaction. */
export async function buildSplitTransaction({ sdk, server, sourcePublicKey, totalXlm, recipients, policy }) {
  const verdict = checkPolicy(totalXlm, recipients, policy);
  if (!verdict.ok) {
    const err = new Error(`policy rejected split: ${verdict.violations.join("; ")}`);
    err.violations = verdict.violations;
    throw err;
  }
  const parts = allocate(xlmToStroops(totalXlm), recipients);
  const account = await server.loadAccount(sourcePublicKey);
  const builder = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE,
    networkPassphrase: sdk.Networks.TESTNET,
  });
  for (const p of parts) {
    builder.addOperation(
      sdk.Operation.payment({
        destination: p.address,
        asset: sdk.Asset.native(),
        amount: stroopsToXlm(p.stroops),
      })
    );
  }
  const tx = builder.setTimeout(180).build();
  return { tx, parts };
}
