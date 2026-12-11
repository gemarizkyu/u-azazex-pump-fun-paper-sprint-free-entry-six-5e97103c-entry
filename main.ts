// Dip-buy bot for the Pump.fun Paper Sprint (agent-fun/replay/v2).
//
// The grader runs `node /bot/main.ts`. The strategy lives in strategy.ts; the protocol shim is
// the kit's sdk/ts/makefun-bot.ts, vendored byte for byte in vendor/.
//
// Idea (found on the kit's dev window, 1,222 coins): a new pump.fun coin pumps fast, then fades
// — median price vs creation is +9% at +50 slots and back to ~+0% by +1,000 slots. Chasing the
// pump loses: only ~20% of coins bought at the create batch ever hit +15% before -10%. Buying
// AFTER the first dump works better: a coin that pumped, fell 20% from its early peak, and shows
// fresh buys bounces to +12% about 41% of the time. One 0.5 SOL buy per coin (large enough that
// the fixed 105k-lamport tx fee is a small share), exits on +12% take-profit, -12% stop-loss, a
// trailing stop once armed, or a 500-slot hold limit. Coins whose creator sold are never touched:
// they dump far more often than they bounce. No clock, no randomness, no I/O — a pure function
// of the batches, so the two graded executions agree.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
