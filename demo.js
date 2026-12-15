// Live Stellar TESTNET demo: fund fresh accounts via Friendbot, then split
// 10 XLM 70/30 through the policy guard in one transaction.
// Testnet only — no real funds. Run: npm run demo
import * as sdk from "@stellar/stellar-sdk";
import { buildSplitTransaction, stroopsToXlm } from "./src/splitter.js";

const server = new sdk.Horizon.Server("https://horizon-testnet.stellar.org");

async function fund(keypair) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${keypair.publicKey()}`);
  if (!res.ok) throw new Error(`friendbot failed: ${res.status}`);
}

async function balance(pub) {
  const acct = await server.loadAccount(pub);
  return acct.balances.find((b) => b.asset_type === "native")?.balance;
}

const source = sdk.Keypair.random();
const alice = sdk.Keypair.random();
const bob = sdk.Keypair.random();

console.log("Funding testnet accounts via Friendbot…");
await Promise.all([fund(source), fund(alice), fund(bob)]);
console.log("source:", source.publicKey(), await balance(source.publicKey()), "XLM");

const policy = {
  maxTotalXlm: "100",
  maxShareBps: 8000,
  minRecipients: 2,
  allowlist: [alice.publicKey(), bob.publicKey()],
};

const { tx, parts } = await buildSplitTransaction({
  sdk,
  server,
  sourcePublicKey: source.publicKey(),
  totalXlm: "10",
  recipients: [
    { address: alice.publicKey(), shareBps: 7000 },
    { address: bob.publicKey(), shareBps: 3000 },
  ],
  policy,
});
for (const p of parts) console.log(`  -> ${p.address}  ${stroopsToXlm(p.stroops)} XLM (${p.shareBps / 100}%)`);

tx.sign(source);
const result = await server.submitTransaction(tx);
console.log("submitted:", result.hash);
console.log("explorer: https://stellar.expert/explorer/testnet/tx/" + result.hash);
console.log("alice balance:", await balance(alice.publicKey()), "XLM (10000 friendbot + 7 split)");
console.log("bob balance:  ", await balance(bob.publicKey()), "XLM (10000 friendbot + 3 split)");

// Show the guard doing its job: an agent proposing an over-cap split.
try {
  await buildSplitTransaction({
    sdk, server,
    sourcePublicKey: source.publicKey(),
    totalXlm: "5000",
    recipients: [{ address: alice.publicKey(), shareBps: 10000 }],
    policy,
  });
  console.log("ERROR: guard let an over-cap split through");
  process.exit(1);
} catch (e) {
  console.log("guard correctly rejected over-cap split:", e.violations.join("; "));
}
