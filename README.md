# SplitGuard — policy-guarded payment splits for AI agents on Stellar

AI agents are starting to move money. The scary part is not the payment —
it's the agent deciding *how much* and *to whom* with no guardrails.

SplitGuard is a small library + demo that sits between an agent's proposal
and a Stellar transaction:

1. The agent proposes a split: total XLM + recipients with basis-point shares.
2. A human-set **policy** checks it first: per-split cap, recipient allowlist,
   maximum single share, minimum recipients, duplicate/invalid addresses.
3. Only a policy-clean proposal becomes a Stellar transaction — one atomic
   transaction with one payment operation per recipient, allocated to the
   exact stroop (remainder goes to the largest shareholder, sum is exact).

If the policy rejects a proposal, the agent gets human-readable violations
back so it can fix its plan instead of failing silently.

## Why Stellar

- Payments settle in seconds for a fraction of a cent, so splitting a payout
  across many recipients in one transaction is practical.
- Multi-operation transactions make the split atomic: everyone gets paid or
  nobody does.
- Testnet + Friendbot make the whole flow demoable with zero real funds.

## Run it

```bash
npm install
npm test      # 7 unit tests: allocation exactness + policy guard
npm run demo  # live testnet: Friendbot-funds 3 fresh accounts, splits
              # 10 XLM 70/30 in one tx, then shows the guard rejecting
              # an over-cap agent proposal
```

Verified testnet transaction from the demo run:
https://stellar.expert/explorer/testnet/tx/6c28aa42e582a963d1c00bca4c353d50e5df29dc42a9d8dd300fee6262540e7f

## Use as a library

```js
import { checkPolicy, allocate, buildSplitTransaction } from "./src/splitter.js";

const policy = {
  maxTotalXlm: "100",        // hard cap per split
  maxShareBps: 8000,         // nobody above 80%
  minRecipients: 2,
  allowlist: ["G...", "G..."],
};

const verdict = checkPolicy("10", [
  { address: "G...", shareBps: 7000 },
  { address: "G...", shareBps: 3000 },
], policy);
// verdict = { ok: true, violations: [] }
```

`buildSplitTransaction` throws with `.violations` attached when the policy
rejects a proposal, so an agent loop can read the reasons and retry with a
compliant plan. Signing stays with the human/agent key holder — SplitGuard
never touches secret keys.

## Roadmap

- Soroban contract version: policy enforced on-chain, not just in the client
- Multi-asset splits (USDC and other Stellar assets)
- Recurring splits (payroll / revenue share schedules)
- Agent framework adapters (tool-call interface with violation feedback)

Built for Stellar Hacks: Full Orbit (Dec 2026). Testnet only; no real funds.
