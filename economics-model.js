// The Economics model (spec 2026-11-06-economics-design.md 5): the port of research/lions-mane-economics.html's model(), a
// month of one way to grow (Your container, Lowland shed, Highland grower, Warm strain) or to buy in and resell. Pure: no
// DOM, no fetch, no clock. The page works the money out with it on every change; stage 2 reuses it.
//   blockLife(x) · grow(x) · trade(x, kgSold) · housesOf(blocks) · inputsOf(values, way, ctx) · compare(values, ways, ctx)
//   · kwhOfOld(old) · blocksWorkerOfOld(old)
// Money truth (spec 2026-11-12-money-truth-design.md 6.3 and 9): Your container's labour as people (its share of the farm's
// workers) and its write-off from the equipment register when its equipment is the register's. The room's load (spec
// 2026-11-23-economics-room-load-design.md 4): Your container's electricity is the room's kWh a day and a part for each
// block, whatever the block life; every way's labour is workers at the one worker's month.

export const DAYS_A_MONTH = 30.4;
export const HOUSE_BLOCKS = 2000; // a shed, a highland house or a warm-strain shed holds up to this many blocks
export const WORKER_HOURS = 208; // a worker's hours a month: 26 days of 8 h (Money truth, decision 13)

const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

// The days a block holds its place: to its first harvest, between its flushes, then its rest and turnaround; or x.life when
// given (Economics stage 2: a run's own days in the room and its turnaround).
export const blockLife = (x) => (typeof x.life === 'number' ? x.life : x.first + x.interval * Math.max(0, x.flushes - 1) + x.turn);

// A growing way's month. x: { blocks, yieldG, flushes, loss, first, interval, turn, shrink, price, blockPrice, uphill,
// kwhMonth, tariff, fixedTnb, labourMonth, pack, transport, rent, equipment, lifeMonths }, and for Your container kwhDay and
// labourPeople, for a house way workersNeeded and blocksWorker (all passed through), writeOffMonth (the register's), and
// sellCap (Economics stage 2: what you can sell a month; kgGrown what would sell without it). Without labourMonth the labour is
// the hours of labourMin a block × wage (stage 1's goldens feed x so). be: RM a kg (null with no kg sold); a payback that
// never comes is Infinity.
export function grow(x) {
  const life = blockLife(x);
  const blocksM = (x.blocks * DAYS_A_MONTH) / life;
  const kgGrown = ((blocksM * (1 - x.loss / 100) * x.yieldG) / 1000) * (1 - x.shrink / 100); // what would sell, all of it
  // Economics stage 2 (the owner, 2026-11-12): what you can sell a month caps what sells; the blocks are still grown
  const kgSold = typeof x.sellCap === 'number' && Number.isFinite(x.sellCap) ? Math.min(kgGrown, x.sellCap) : kgGrown;
  const income = kgSold * x.price;
  const writeOff = x.writeOffMonth ?? x.equipment / x.lifeMonths;
  const hours = (blocksM * x.labourMin) / 60; // the blocks' handling a month
  const cost = {
    blocks: blocksM * (x.blockPrice + x.uphill),
    electricity: x.kwhMonth * x.tariff + x.fixedTnb,
    labour: x.labourMonth ?? hours * x.wage,
    packing: kgSold * x.pack,
    transport: kgSold * x.transport,
    rent: x.rent,
    writeOff,
  };
  const costs = sum(cost);
  const profit = income - costs;
  const op = profit + writeOff; // before the write-off: what pays the equipment back
  const fill = x.blocks * (x.blockPrice + x.uphill);
  const rampM = x.first / DAYS_A_MONTH;
  const rampCost = (cost.electricity + cost.labour + cost.rent) * rampM;
  const within = (months) => (op > 0 && months <= x.lifeMonths ? months : Infinity);
  return {
    kind: 'grow', life, blocksM, kgSold, kgGrown, capped: kgSold < kgGrown, income, cost, costs, profit, op, be: kgSold > 0 ? costs / kgSold : null,
    equipment: x.equipment, fill, rampM, rampCost, kwhMonth: x.kwhMonth, kwhDay: x.kwhDay ?? null,
    labourPeople: x.labourPeople ?? null, workersNeeded: x.workersNeeded ?? null, blocksWorker: x.blocksWorker ?? null,
    payback: within(x.equipment / op), paybackAll: within(rampM + (x.equipment + fill + rampCost) / op),
  };
}

// Import and resell: kgSold (your container's) bought in at the landed price. x: { price, shrink, pack, workerMonth, landed,
// buyHours, rent }: the trading hours at a worker's month ÷ 208 (the room's load: one basis; stage 1's golden feeds wage, an
// hour's cost, instead). No equipment: payback null ("No equipment").
export function trade(x, kgSold) {
  const kgBought = kgSold / (1 - x.shrink / 100);
  const income = kgSold * x.price;
  const cost = {
    blocks: kgBought * x.landed, electricity: 0, labour: x.buyHours * DAYS_A_MONTH * (x.workerMonth === undefined ? x.wage : x.workerMonth / WORKER_HOURS),
    packing: kgSold * x.pack,
    transport: 0, rent: x.rent, writeOff: 0,
  };
  const costs = sum(cost);
  return {
    kind: 'trade', kgBought, kgSold, income, cost, costs, profit: income - costs, be: kgSold > 0 ? costs / kgSold : null,
    equipment: 0, payback: null, paybackAll: null,
  };
}

export const housesOf = (blocks) => Math.max(1, Math.ceil(blocks / HOUSE_BLOCKS));

const SHARED = ['price', 'shrink', 'pack', 'blockPrice', 'tariff', 'fixedTnb'];
const GROWING = ['yieldG', 'flushes', 'loss', 'first', 'interval', 'turn', 'transport', 'rent'];
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0); // a missing workers figure counts none, never NaN
const YOUR_EQUIPMENT = ['container', 'cooling', 'humidifier', 'fans', 'racks', 'other'];
const HOUSE_EQUIPMENT = ['house', 'humidifier', 'fans'];

// Whether Your container's equipment figures are the register's: every part the register has at its figure (then its
// write-off is the register's). Economics stage 2's swing scales the register only from such figures (the review).
export function asRegister(values, ctx = {}) {
  const reg = ctx.register;
  return Boolean(reg) && Object.entries(reg.parts ?? {}).every(([k, v]) => Math.round((values[k] ?? 0) * 100) === Math.round(v * 100));
}

// values: every figure's value by its key (section 4.2: 'price', 'yours.yieldG', 'shed.house', …); ctx (Money truth): {
// otherBlocks (every other room's blocks now: the workers are shared by blocks), register ({ total, writeOffMonth }: the
// room's equipment register, null with none) }. → that way's x.
export function inputsOf(values, way, ctx = {}) {
  if (way === 'import') {
    return {
      price: values.price, shrink: values.shrink, pack: values.pack, workerMonth: values['yours.workerMonth'],
      landed: values['import.landed'], buyHours: values['import.buyHours'], rent: values['import.rent'],
    };
  }
  const own = (k) => values[`${way}.${k}`];
  const x = {
    ...Object.fromEntries(SHARED.map((k) => [k, values[k]])), lifeMonths: values.life, blocks: values['yours.blocks'],
    ...Object.fromEntries(GROWING.map((k) => [k, own(k)])), uphill: way === 'highland' ? own('uphill') : 0,
  };
  if (typeof ctx.sellCap === 'number') x.sellCap = ctx.sellCap; // ---- Economics stage 2 ---- the farm's market, every way
  if (way === 'yours') {
    if (typeof ctx.life === 'number') x.life = ctx.life; // ---- Economics stage 2 ---- a run's own block life (7.7)
    // the room's load (4.1): never the block life, so the turnaround, first harvest, interval and flushes do not move it
    x.kwhDay = own('kwhRoomDay') + (own('whBlockDay') * x.blocks) / 1000;
    x.kwhMonth = x.kwhDay * DAYS_A_MONTH;
    x.equipment = YOUR_EQUIPMENT.reduce((s, k) => s + (own(k) ?? 0), 0);
    // the parts the register has, as it has them: their write-off is the register's (each item over its own months, Costs'
    // figure), the rest's over the months the equipment is written off over
    const reg = ctx.register;
    if (asRegister(values, ctx)) x.writeOffMonth = reg.writeOffMonth + (x.equipment - reg.total) / x.lifeMonths;
    else if (reg?.scale && reg.total > 0) {
      // ---- Economics stage 2 ---- (5.3) a swung register part: the register's month in step with its parts now, so the
      // write-off never jumps to equipment ÷ months the moment a figure leaves the register's total
      const parts = Object.keys(reg.parts ?? {}).reduce((s, k) => s + (own(k.slice(6)) ?? 0), 0);
      x.writeOffMonth = (reg.writeOffMonth * parts) / reg.total + (x.equipment - parts) / x.lifeMonths;
    }
    // labour as people: the room's share of the farm's workers, by its blocks against every room's; and the farm's blocks a
    // worker (null with no workers), for the labour line's check against what sheds report
    const all = x.blocks + (ctx.otherBlocks ?? 0);
    x.labourShare = all > 0 ? x.blocks / all : 1;
    x.workers = num(own('workers'));
    x.workerMonth = num(own('workerMonth'));
    x.labourMonth = x.workers * x.workerMonth * x.labourShare;
    x.labourPeople = { workers: x.workers, each: x.workerMonth, share: x.labourShare, farmBlocksWorker: x.workers > 0 ? all / x.workers : null };
  } else {
    const houses = housesOf(x.blocks);
    x.kwhMonth = own('kwhHouse') * houses;
    x.equipment = HOUSE_EQUIPMENT.reduce((s, k) => s + own(k), 0) * houses;
    // the room's load (4.1): the same blocks grown this way, at its blocks a worker and Your container's worker's month; a
    // part of a worker counts (0.3 of one), as Your container's share does
    x.blocksWorker = own('blocksWorker');
    x.workerMonth = num(values['yours.workerMonth']);
    // a missing blocks-a-worker is NaN, as any other missing figure (the page shows a dash), never RM 0; a figure of 0 is 0 workers (G9)
    x.workersNeeded = !Number.isFinite(x.blocksWorker) ? NaN : x.blocksWorker > 0 ? x.blocks / x.blocksWorker : 0;
    x.labourMonth = x.workersNeeded * x.workerMonth;
  }
  return x;
}

// Every shown way's month, Your container first (always, whether or not ways names it): [{ way, ...grow or trade }]. Import sells Your
// container's kg (the model page's rule: the same volume, bought in). ctx: inputsOf's.
export function compare(values, ways, ctx = {}) {
  const yours = grow(inputsOf(values, 'yours', ctx));
  return ['yours', ...ways.filter((w) => w !== 'yours')].map((way) => ({
    way, ...(way === 'yours' ? yours : way === 'import' ? trade(inputsOf(values, way), yours.kgSold) : grow(inputsOf(values, way, { sellCap: ctx.sellCap }))),
  }));
}

// ---- the room's load ---- (spec 2026-11-23-economics-room-load-design.md 6, 15) Conversions of figures saved with the old keys.
const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

// An old kWh per block over its life, at the blocks and block life it was read with, as the room's kWh a day (4 places: the month
// is then within RM 0.001 of the old one, a 3-place day could be off by RM 0.008) with
// whBlockDay (Wh a block a day) as it is; when that part alone is more than the old day, the room is 0 and the part the old
// day's share of a block (4 places). Exact at those blocks and that life, to the sen. → { kwhRoomDay, whBlockDay }
export function kwhOfOld({ kwhBlock, blocks, life, whBlockDay }) {
  const day = (kwhBlock * blocks) / life; // the old month ÷ 30.4
  const part = (whBlockDay * blocks) / 1000;
  return day >= part ? { kwhRoomDay: round(day - part, 4), whBlockDay } : { kwhRoomDay: 0, whBlockDay: round((day / blocks) * 1000, 4) };
}

// Old minutes a block handled over a block life of life days, as blocks one worker looks after with the same hours a month:
// 208 × 60 × life ÷ (labourMin × 30.4), whole, from 100 to 20,000 (0 minutes: 20,000).
export const blocksWorkerOfOld = ({ labourMin, life }) => (labourMin > 0
  ? Math.min(20_000, Math.max(100, Math.round((WORKER_HOURS * 60 * life) / (labourMin * DAYS_A_MONTH)))) : 20_000);
