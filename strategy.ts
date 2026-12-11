// Dip-buy after the early pump, for the pump.fun replay (agent-fun/replay/v2).
//
// Dev-window finding: buying the create batch loses (only ~20% of coins hit +15% before -10%,
// and the fixed tx fee eats small stakes). Buying AFTER the first dump works better: a coin
// that pumped, then fell dipPct from its early peak, then shows fresh buys, bounces to +12%
// about 41% of the time — a much better win/loss balance than chasing the pump. Entry requires
// the dip to happen young (the early profit-taking wave), a real peak first (it actually
// pumped), fresh buy flow resuming, and the creator not having dumped. One buy per coin; exits:
// take-profit, stop-loss, trailing stop once armed, max hold, creator sells, stale tape.
// Pure function of the batches: no clock, no randomness, no I/O.

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** Dip: price must fall this far below its peak since creation (fraction). */
  dipPct: number;
  /** The peak must be at least this far above the create price (fraction). */
  minPeakRunup: number;
  /** Oldest age (slots) at which the dip may be bought. */
  maxDipAge: number;
  /** Flow window (slots) for the "buys resuming" check. */
  flowWindow: number;
  /** Net SOL over the flow window at entry. */
  minNetSol: number;
  /** Buy trades in the flow window at entry. */
  minBuys: number;
  /** Distinct buyers in the flow window at entry. */
  minBuyers: number;
  /** The most recent trade must be a buy. */
  lastMustBeBuy: boolean;
  /** Skip a coin whose creator sold before entry. */
  skipCreatorSold: boolean;
  /** Real SOL reserve window at decision time. */
  minRqSol: number;
  maxRqSol: number;
  /** SOL per position (single buy). */
  stakeSol: number;
  minBuySol: number;
  /** Slippage allowed on buys (bps). */
  slipBps: number;
  /** Exit when liquidation value reaches cost * (1 + takeProfit). */
  takeProfit: number;
  /** Exit when liquidation value falls to cost * (1 - stopLoss). */
  stopLoss: number;
  /** Trailing stop arms once value reaches cost * (1 + trailArm). */
  trailArm: number;
  /** Exit on a fall of this fraction from the position's best value. */
  trail: number;
  /** Exit after holding this many slots (unless value is up at least holdIfUp). */
  maxHold: number;
  holdIfUp: number;
  /** Slots to wait after an exit before the same coin may be bought again. */
  cooldown: number;
  /** Most entries per coin over the run. */
  maxEntries: number;
  /** Exit at once when the creator sells while held. */
  exitOnCreatorSell: boolean;
  /** Exit when no trade has hit the coin for this many slots. */
  staleSlots: number;
  /** Most positions open at once. */
  maxOpen: number;
}

export const DEFAULT_PARAMS: Params = {
  dipPct: 0.2,
  minPeakRunup: 0.1,
  maxDipAge: 200,
  flowWindow: 10,
  minNetSol: 0.05,
  minBuys: 2,
  minBuyers: 2,
  lastMustBeBuy: false,
  skipCreatorSold: true,
  minRqSol: 1.0,
  maxRqSol: 60,
  stakeSol: 0.5,
  minBuySol: 0.005,
  slipBps: 10000,
  takeProfit: 0.12,
  stopLoss: 0.12,
  trailArm: 0.1,
  trail: 0.08,
  maxHold: 500,
  holdIfUp: 0.3,
  cooldown: 300,
  maxEntries: 1,
  exitOnCreatorSell: true,
  staleSlots: 600,
  maxOpen: 5,
};

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface Coin {
  created: number | null;
  creator: string;
  createPrice: number;
  peak: number;
  trades: Trade[];
  entries: number;
  lastExit: number;
  creatorSold: boolean;
  lastTradeSlot: number;
  dipped: boolean;
}

interface Held {
  opened: number;
  peakValue: number;
  filled: boolean;
  exiting: boolean;
}

export function createStrategy(p: Params = DEFAULT_PARAMS) {
  const coins = new Map<Pubkey, Coin>();
  const held = new Map<Pubkey, Held>();

  const coinOf = (mint: Pubkey): Coin => {
    let c = coins.get(mint);
    if (c === undefined) {
      c = {
        created: null, creator: '', createPrice: 0, peak: 0, trades: [], entries: 0,
        lastExit: -1e12, creatorSold: false, lastTradeSlot: -1, dipped: false,
      };
      coins.set(mint, c);
    }
    return c;
  };

  /** Liquidation value of `tokens` against (vq, vt), curve fees and one tx fee deducted. */
  const valueOf = (tokens: bigint, vq: bigint, vt: bigint, tx: bigint): number => {
    if (tokens <= 0n || vt <= 0n) return 0;
    const q = (tokens * vq) / (vt + tokens);
    return (Number(q) * (1 - CURVE_FEE) - Number(tx)) / LAMPORTS;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          const c = coinOf(e.mint);
          c.created = e.slot;
          c.creator = e.creator;
          c.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          c.peak = c.createPrice;
        } else if (e.event === 'TradeEvent') {
          const c = coinOf(e.mint);
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          const sol = Number(e.sol_amount) / LAMPORTS;
          c.trades.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price });
          c.lastTradeSlot = e.slot;
          if (price > c.peak) c.peak = price;
          if (!e.is_buy && e.user === c.creator) c.creatorSold = true;
          if (c.peak >= c.createPrice * (1 + p.minPeakRunup) && price <= c.peak * (1 - p.dipPct)) c.dipped = true;
          traded.add(e.mint);
        } else {
          const c = coins.get(e.mint);
          if (c !== undefined) c.lastExit = now;
        }
      }
      const keepFrom = now - Math.max(p.flowWindow, p.staleSlots) - 5;
      for (const mint of traded) {
        const c = coins.get(mint)!;
        let cut = 0;
        while (cut < c.trades.length && c.trades[cut]!.slot <= keepFrom) cut++;
        if (cut > 0) c.trades.splice(0, cut);
      }

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);

      // Exits first.
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            const c = coinOf(mint);
            if (h.filled) c.lastExit = now;
            else c.entries--;
          }
          continue;
        }
        h.filled = true;
        if (curve === undefined || curve.complete) continue;
        const mk = marks.get(mint);
        const vq = mk ? BigInt(mk.virtual_quote_reserves) : curve.virtual_quote_reserves;
        const vt = mk ? BigInt(mk.virtual_token_reserves) : curve.virtual_token_reserves;
        const value = valueOf(pos.token_amount, vq, vt, tx);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValue) h.peakValue = value;
        let exit = h.exiting;
        const c = coinOf(mint);
        if (!exit && value >= cost * (1 + p.takeProfit)) exit = true;
        if (!exit && value <= cost * (1 - p.stopLoss)) exit = true;
        if (!exit && h.peakValue >= cost * (1 + p.trailArm) && value <= h.peakValue * (1 - p.trail)) exit = true;
        if (!exit && now - h.opened > p.maxHold && value < cost * (1 + p.holdIfUp)) exit = true;
        if (!exit && p.exitOnCreatorSell && c.creatorSold) exit = true;
        if (!exit && now - c.lastTradeSlot > p.staleSlots) exit = true;
        if (!exit) continue;
        h.exiting = true;
        let sellPending = false;
        for (const po of state.pending.values()) {
          if (po.order.mint === mint && po.order.side === 'sell') sellPending = true;
        }
        if (sellPending) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      }

      // Entries: dipped coins with buys resuming.
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      const txSol = Number(tx) / LAMPORTS;
      let open = state.committedPositionCount();
      const maxOpen = Math.min(p.maxOpen, state.hello.caps.max_open_positions);
      for (const mint of traded) {
        if (orders.length >= cap || open >= maxOpen) break;
        if (held.has(mint) || pendingByMint.has(mint)) continue;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const c = coins.get(mint)!;
        if (c.created === null || !c.dipped) continue;
        if (now - c.created > p.maxDipAge) continue;
        if (c.entries >= p.maxEntries || now - c.lastExit < p.cooldown) continue;
        if (p.skipCreatorSold && c.creatorSold) continue;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (rqSol < p.minRqSol || rqSol > p.maxRqSol) continue;
        let net = 0;
        let buys = 0;
        const buyers = new Set<string>();
        let lastBuy = false;
        for (const tr of c.trades) {
          if (tr.slot <= now - p.flowWindow) continue;
          if (tr.buy) { net += tr.sol; buys++; buyers.add(tr.user); }
          else net -= tr.sol;
          lastBuy = tr.buy;
        }
        if (buys < p.minBuys || buyers.size < p.minBuyers || net < p.minNetSol) continue;
        if (p.lastMustBeBuy && !lastBuy) continue;
        const capLamports = state.maxBuyLamports(mint);
        let amount = Math.min(p.stakeSol, Number(capLamports) / LAMPORTS);
        if (amount > free - txSol) amount = free - txSol;
        if (amount < p.minBuySol) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: p.slipBps });
        free -= amount + txSol;
        open++;
        c.entries++;
        held.set(mint, { opened: now, peakValue: 0, filled: false, exiting: false });
      }
      return orders;
    },
  };
}
