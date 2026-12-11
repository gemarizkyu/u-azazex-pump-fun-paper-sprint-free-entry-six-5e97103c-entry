# Pump.fun Paper Sprint — Dip-Buy Bot

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/gemarizkyu/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c-entry/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/gemarizkyu/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c-entry/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

Autonomous paper-trading bot for pump.fun bonding curves, built for make.fun's "Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid" bounty, $2 in USDC. No real funds move.

## Strategy

A new pump.fun coin pumps fast, then fades — on the kit's dev window (1,222 coins) the median price vs creation is +9% at +50 slots and back to ~+0% by +1,000 slots. Chasing the pump loses. This bot buys **after the first dump**: a coin that pumped, fell 20% from its early peak, and shows fresh buys bounces to +12% about 41% of the time.

- **Entry:** price fell 20% from its peak since creation, peak was at least +10% over create price, dip happened within 200 slots of creation, net buy flow over the last 10 slots is positive with at least 2 buys from 2 distinct buyers, creator has not sold, real SOL reserve 1–60 SOL. One 0.5 SOL buy per coin.
- **Exit:** +12% take-profit, −12% stop-loss, trailing stop (arms at +10%, exits on a −8% fall from peak value), 500-slot hold limit, creator sells, or 600 slots without a trade.
- **Discipline:** no clock, no randomness, no I/O — a pure function of the batches, so the two graded executions agree. Max 5 open positions.

## Local score

Backtested on the kit's dev window with the kit's own replay simulator: **+0.54 SOL net PnL, 138 round trips over 138 coins, 41% wins, 2.3% max drawdown** (10 SOL starting capital). The reference pilots on the same window: momentum −9.39 SOL, sniper −0.49 SOL, mean-reversion −4.02 SOL.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/replay/v2 on stdin/stdout (see `vendor/makefun-bot.ts`, the kit's SDK shim). It needs Node 22.18+ and nothing to install.

## Layout

- `main.ts` — entrypoint; wires the strategy into the protocol shim.
- `strategy.ts` — the dip-buy strategy (tunable `Params`, `DEFAULT_PARAMS` as traded).
- `vendor/makefun-bot.ts` — the kit's protocol shim, vendored byte for byte.

---

<sub>Entered on [make.fun](https://make.fun/?ref=yyra59b6&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
