// The Economics page's Figures card (spec 2026-11-06-economics-design.md 8.1, 8.5, 8.6, 6.3 and 9.2): its folds, each
// figure's tag, where it applies, its note, the simulator's line, the headline's sources line, and a typed figure checked
// before it is sent. Pure: the figures are the server's view (server/economics.js), the words follow the One Format Rule.
//   foldsOf · foldHead · tagText · appliesText · noteParts · simText · sourcesLine · valuesOf · typed · boxText · savedText
//   · partsLine · createDraft · fitsWant · createReplies · keepsBox · simMoved · noteLinkKey · focusAfterRepaint · likely
//   · sourceItems · tierOf · labelOf · meterOf · meterText · limitFigure · limitWeekOf (Economics stage 2) · staleOf · staleLine
//   · convertedNote (the room's load, spec 2026-11-23 5.2, 5.3, 6.1 and 7.2)

import { checkFigure, figureOf, sizeOf, SOURCES, WAY_NAMES, unitParts, MAX_SIM_DAYS, yoursName, figureLabel, EQUIPMENT_KEYS, SALES_DAYS, keepTogether } from './economics-defaults.js';
import { compare } from './economics-model.js';
import { figureText, rangeText, wayName } from './economics-math.js';
import { moneyText, perKgText, amountBox, amountOf } from './costs-math.js';
import { kgText } from './harvest-math.js';
import { grouped } from './overview-math.js';
import { farmDate, farmTime, dayMonth } from './tasks-math.js';
import { cropShortName } from './crops.js';
import { DOT } from './text-math.js';

const NB = '\u00a0';
const SETTINGS_HASH = '#/settings';
const dateText = (ms) => dayMonth(farmDate(ms));
const plural = (n, one, many) => `${grouped(n, 0)}${NB}${n === 1 ? one : many}`;

// The folds (spec 8.1): Shared by every way and Your container open, then one per other shown way, closed.
export function foldsOf(view) {
  const ways = ['shared', ...view.ways];
  return ways.map((way) => ({
    way, title: way === 'shared' ? 'Shared by every way' : way === 'yours' ? yoursName(view.room?.type) : WAY_NAMES[way], open: way === 'shared' || way === 'yours',
    figures: view.figures.filter((f) => f.way === way),
  })).filter((f) => f.figures.length);
}
// A fold's head: "Lowland shed · 13 figures · all research" ("· 2 you set").
export function foldHead(fold) {
  const set = fold.figures.filter((f) => f.source === 'owner').length;
  const tail = set ? `${set} you set` : fold.figures.every((f) => f.source === 'research') ? 'all research' : null;
  return [fold.title, plural(fold.figures.length, 'figure', 'figures'), tail].filter(Boolean).join(DOT);
}

// The source tag: never colour alone (a neutral chip with its words).
export function tagText(f) {
  if (f.source === 'owner') return 'You set';
  if (f.source === 'runs' && f.runs?.from === 'crop') return 'Crop tab'; // the planted blocks: no run gave them (the audit, #24)
  if (f.source === 'runs') return f.runs?.count ? `Your runs${DOT}${plural(f.runs.count, 'run', 'runs')}` : 'Your runs';
  if (f.source === 'simulator' && staleOf(f)) return 'Simulator, out of date'; // the room's load (spec 2026-11-23 5.3, E4)
  // Money truth: the crop's sales of the last SALES_DAYS, Costs' labour items, the equipment register
  return { simulator: 'Simulator', settings: 'Settings', research: 'Research', sales: 'Your sales', costs: 'Your costs', register: 'Your equipment', none: 'No limit' }[f.source]; // none: stage 2's sales limit unset
}

// Where a figure applies (its scope): "Every room and crop", "Every room, Lion's mane", "Container 1, every crop",
// "Container 1, Lion's mane".
export function appliesText(f, room, crop) {
  const name = cropShortName(crop);
  return { farm: 'Every room and crop', crop: `Every room, ${name}`, room: `${room}, every crop`, roomCrop: `${room}, ${name}` }[f.scope];
}

export const STALE_BLOCK_NOTE = 'Out of date: see Electricity for the room';
const SOURCE_WORDS = { runs: 'Your runs', simulator: 'Simulator', settings: 'Settings', sales: 'Your sales', costs: 'Your costs', register: 'Your equipment' };
const PART_SOURCE_WORDS = { research: 'Research', simulator: 'Simulator', owner: 'You set' }; // where the per-block part in use comes from
const PART_NAMES = { harvest: 'Harvest', sales: 'Sales', batches: 'Batches', energy: 'the energy', costs: 'Costs' };
const USING = { research: 'research', simulator: 'the simulator', settings: 'Settings', runs: 'your runs', owner: 'your figure', sales: 'your sales', costs: 'your costs', register: 'your equipment register' };
const span = (runs) => `${dateText(runs.from)} – ${dateText(runs.to)}`;

// What Your runs say of a figure (spec 8.6).
function runsNote(f, { room, crop }) {
  const r = f.runs;
  // a partial run counted from its block-in day (Money truth 8.2) says so
  const partial = r.partial ? ` (${r.partial === 1 ? 'one' : grouped(r.partial, 0)} counted from ${r.partial === 1 ? 'its' : 'their'} block-in day)` : '';
  switch (f.key) {
    case 'yours.yieldG':
      // the loss measured from Batches' checks (Money truth 8.3): the yield is per good block
      return r.measured
        ? `Your runs: ${plural(r.count, 'finished run', 'finished runs')} of ${cropShortName(crop)} in ${room}${partial}, ${span(r)}: ${kgText(r.kg)} from `
          + `${plural(r.good, 'good block', 'good blocks')} of ${grouped(r.blocks, 0)} put in (${figureText('yours.yieldG', f.value)} a${NB}good block).`
        : `Your runs: ${plural(r.count, 'finished run', 'finished runs')} of ${cropShortName(crop)} in ${room}${partial}, ${span(r)}: ${kgText(r.kg)} from `
          + `${plural(r.blocks, 'block', 'blocks')} put in (${figureText('yours.yieldG', f.value)} a${NB}block, lost blocks counted).`;
    case 'yours.loss':
      return `Your runs: ${grouped(r.lost, 0)} of ${plural(r.put, 'block', 'blocks')} lost (Batches’ checks).`;
    case 'price':
      return `Your runs: ${kgText(r.kg)} sold for ${moneyText(r.total)}.`;
    case 'shrink': // ---- Data integrity ---- (spec 2026-11-12-data-integrity-design.md 6.3)
      return `Your runs: ${grouped(r.notSold, 1)} of ${kgText(r.picked)} not sold (${grouped(f.value, 1)}${NB}%), ${plural(r.count, 'run', 'runs')}${partial}.`;
    case 'blockPrice':
      return `Your runs: ${plural(r.blocks, 'block', 'blocks')} in ${plural(r.batches, 'batch', 'batches')}.`
        + (r.batchesLeftOut ? `${DOT}${plural(r.batchesLeftOut, 'batch', 'batches')} without a price left out.` : '');
    case 'yours.kwhRoomDay': {
      // the room's load (spec 2026-11-23 7.2, E3): the measured kWh a day over every seen day of the span, less the per-block
      // part in use at the mean blocks; r: { kwhDay, days, leftOut, meanBlocks, estimatedPct, whBlockDay, partSource, from, to }
      const out = r.leftOut ? ` (${plural(r.leftOut, 'day', 'days')} not fully seen left out)` : '';
      const est = r.estimatedPct ? `, of which ${r.estimatedPct}${NB}% estimated` : '';
      const blocks = grouped(Math.round(r.meanBlocks), 0);
      return `Your runs: ${figureText('yours.kwhRoomDay', r.kwhDay)} over ${plural(r.days, 'day', 'days')}${out}${est}, ${dateText(r.from)} to ${dateText(r.to)}, `
        + `turnaround days included, at ${blocks}${NB}blocks on average; less ${blocks}${NB}×${NB}${grouped(r.whBlockDay, 2)}${NB}Wh for the blocks `
        + `(${PART_SOURCE_WORDS[r.partSource] ?? 'Research'}): ${figureText('yours.kwhRoomDay', f.value)} for the room.`;
    }
    case 'yours.blocks':
      return r.from === 'crop' ? `${room}'s blocks now (its Crop tab).` : `${room}'s last run, ${dateText(r.at)}.`;
    default:
      return null;
  }
}

// The note under a figure's row (spec 8.6): [{ text, tone?, link?: { text, href }, sources?: [{ title, url, year }] }].
// ctx: { room, crop }.
export function noteParts(f, ctx) {
  if (f.key === LIMIT_KEY) return limitNotes(f, ctx); // ---- Economics stage 2 ---- what you can sell a week
  const out = [];
  for (const n of f.notes) {
    if (n.startsWith('not-read:')) {
      out.push({ text: `Couldn't read ${PART_NAMES[n.slice(9)]} just now; using ${USING[f.source]}.`, tone: 'warn' });
    }
  }
  if (f.notes.includes('pending')) out.push({ text: 'Your runs: working out the energy…' });
  // the room's load (spec 5.3): the per-block row of a stale pair has no line of its own; the room's row says why
  if (f.key === 'yours.whBlockDay' && f.source === 'simulator' && staleOf(f)) out.push({ text: STALE_BLOCK_NOTE, tone: 'warn' });
  // the room's load (spec 7.2): under 7 seen days Your runs give no figure; a part for the blocks over what the room used
  const short = f.notes.find((n) => n.startsWith('runs-short:'));
  if (short) out.push({ text: `Your runs: only ${plural(Number(short.slice(11)), 'day', 'days')} fully seen; using ${USING[f.source]}.` });
  if (f.notes.includes('part-over-room')) {
    out.push({ text: 'Your blocks’ part is more than the room used: set Electricity for each block lower.', tone: 'warn' });
  }
  if (f.source === 'owner') {
    // what it was set against stays beside it: the real figure and the research range (the audit, #5); Back to default
    // goes on this line (back)
    const real = f.real ? `${DOT}${SOURCE_WORDS[f.real.source]}: ${figureText(f.key, f.real.value)}` : '';
    const research = f.research ? `${DOT}Research: ${rangeText(f.key, f.research.low, f.research.high)}` : '';
    out.push({ text: `You set this on ${dateText(f.at)}${real}${research}.`, back: true });
    const was = convertedNote(f);
    if (was) out.push({ text: was });
  } else if (f.source === 'runs' && f.key === 'yours.loss' && !f.runs?.measured) {
    out.push({ text: 'Counted in your yield: your runs\' kg a block is over every block put in.' });
  } else if (f.source === 'runs') {
    const text = runsNote(f, ctx);
    if (text) out.push({ text });
  } else if (f.source === 'sales') { // ---- Money truth ----
    out.push({ text: `Your sales: ${kgText(f.runs.kg)} of ${cropShortName(ctx.crop)} sold for ${moneyText(f.runs.total)} in the last ${SALES_DAYS}${NB}days.` });
  } else if (f.source === 'costs') {
    out.push({ text: costsNote(f) });
  } else if (f.source === 'register') {
    const items = f.runs?.items ?? [];
    out.push({ text: items.length ? `Your equipment register: ${items.map((i) => `${i.name} ${moneyText(i.amount)}`).join(', ')}.` : 'Your equipment register has none of this part.' });
  } else if (f.source === 'settings' && f.key === 'price') {
    out.push({ text: 'Your expected price in Settings → Yield.', link: { text: 'Settings', href: SETTINGS_HASH } });
  } else if (f.source === 'settings') {
    out.push({ text: 'Settings → Electricity price; Costs uses it too.' });
  } else if (f.source === 'research' && f.key === 'shrink' && f.runs?.open) {
    // ---- Data integrity ---- a counted run not closed: what to record to measure the shrink
    const o = f.runs.open;
    out.push({ text: `Your runs: ${kgText(o.kg)} of ${o.room}’s run of ${dateText(o.startedAt)} is neither sold nor recorded as Not sold: record it to measure shrink.` });
  }
  if (f.source === 'research') {
    const r = f.research;
    const sources = r.sources.map((id) => SOURCES[id]).filter(Boolean);
    out.push({
      text: `${rangeText(f.key, r.low, r.high)}.${r.note ? ` ${r.note}.` : ''}`, // the label says Research and its confidence (stage 2, 4.3)
      ...(sources.length ? { sources } : {}),
    });
  }
  if (f.notes.includes('not-in-register')) out.push({ text: `Not in your equipment register: ${USING[f.source]}.` }); // Money truth
  if (f.notes.includes('loss-twice')) out.push({ text: 'Your runs\' yield already counts lost blocks; a loss here counts them twice.', tone: 'warn' });
  // ---- Money truth ---- (10) the building's research follows the room type, set on the room's Setup
  if (f.key === 'yours.container' && f.source === 'research') out.push({ text: 'By the room type on its Setup tab: container, built room or shed.' });
  // (8.1) the realised price beside any other; flagged when the price used is more than 25 % off it
  if (f.key === 'price' && f.realised && f.source !== 'sales') {
    const real = figureText('price', f.realised.value);
    if (f.notes.includes('price-off')) {
      const pct = Math.round((Math.abs(f.value - f.realised.value) / f.realised.value) * 100);
      const way = f.value > f.realised.value ? 'over' : 'under';
      out.push({
        text: f.source === 'settings'
          ? `Settings’ expected price, ${figureText('price', f.value)}, is ${pct}${NB}% ${way} your sales’ ${real} of the last ${SALES_DAYS}${NB}days.`
          : `Your ${figureText('price', f.value)} is ${pct}${NB}% ${way} your sales’ ${real} of the last ${SALES_DAYS}${NB}days.`,
        tone: 'warn',
      });
    } else {
      out.push({ text: `Your sales, last ${SALES_DAYS}${NB}days: ${real}.` });
    }
  }
  return out;
}

// What Costs' monthly labour items give (Money truth 9): their workers, what they come to a month as entered there.
function costsNote(f) {
  const r = f.runs;
  const count = r.names.length + (r.unnamed ?? 0);
  const names = !r.unnamed && r.names.length < 3 ? r.names.map((n) => `${n}’s`).join(' and ') : `${count} workers’`;
  return `Your costs: ${names} base wages, ${moneyText(r.total)} a${NB}month as entered in Costs (enter them with EPF, SOCSO and EIS).`;
}

// ---- the room's load ---- (spec 2026-11-23 5.3, E4) A Simulator figure worked out for other conditions than the room's now:
// f.stale (the view's sim.stale) is { blocks, days, machines, converted } with each null or the value it was worked out for.
// → the same object when any part is set, else null.
export const staleOf = (f) => {
  const s = f?.stale;
  return s && (s.blocks != null || s.days != null || s.machines != null || s.converted != null) ? s : null;
};

// The words of what changed since the run (5.2), "Worked out for 600 blocks; the room has 800 now. Work it out again.". now:
// { blocks, days } the room's now (days: min(block life, MAX_SIM_DAYS)). One clause as the spec words it; two or more join their parts
// with commas and "and", still one sentence. runDeleted: the run is gone, so its machines can't be checked (said only beside
// another clause).
export function staleLine(stale, now) {
  const clause = [];
  const converted = stale.converted != null;
  if (converted) clause.push([`with ${plural(stale.converted, 'block', 'blocks')} only`, "its part for each block is Research's", ':']);
  if (stale.blocks != null && !converted) clause.push([`for ${plural(stale.blocks, 'block', 'blocks')}`, `the room has ${grouped(now.blocks, 0)}${NB}now`]);
  if (stale.days != null) clause.push([`for a ${stale.days}-day block life`, `it is ${grouped(now.days, 0)}${NB}days now`]);
  if (stale.machines != null) clause.push(["with other machines than Setup's now", null]);
  const deleted = stale.runDeleted && clause.length > 1 ? " (its run was deleted, so its machines can't be checked)" : '';
  if (clause.length === 1) {
    const [what, why, join = ';'] = clause[0];
    return `Worked out ${what}${why ? `${join} ${why}` : ''}.${deleted} Work it out again.`;
  }
  const lead = clause.map(([what, why]) => (why ? `${what}, ${why}` : what));
  return `Worked out ${lead.slice(0, -1).join(', ')}, and ${lead.at(-1)}.${deleted} Work it out again.`;
}

// The room's kWh a day row's simulator line (spec 5.2): { text, warn?, tone?, action (the button's words) or null }; warn the
// second part, in the warning text tone (out of date). sim: the view's { status, progress, at, runs: [{ blocks, days, kwh, value }]
// (1-block first), figures: { kwhRoomDay, whBlockDay } or null, stale, error }; f: the room's figure; ctx: { room, crop, life
// (days), blocks (the room's now), machinesNote }.
export function simText(sim, f, { room, crop, life, blocks, machinesNote }) {
  const wanted = Math.max(1, Math.round(life) || 1);
  const days = Math.min(MAX_SIM_DAYS, wanted);
  const lifeText = wanted > MAX_SIM_DAYS ? `for ${plural(days, 'day', 'days')} (its block life is ${plural(wanted, 'day', 'days')})` : `for one block life (${plural(days, 'day', 'days')})`;
  const crops = cropShortName(crop);
  const intro = blocks === 1
    ? `Work it out runs ${room}'s simulation with ${crops} ${lifeText}: with 1${NB}block, with its machines from Setup.${machinesNote ? ` ${machinesNote}.` : ''} Nothing is switched.`
    : `Work it out runs ${room}'s simulation twice with ${crops} ${lifeText}: with 1${NB}block and with ${grouped(blocks ?? 0, 0)}, `
      + `with its machines from Setup.${machinesNote ? ` ${machinesNote}.` : ''} Nothing is switched.`;
  if (!sim) return { text: intro, action: 'Work it out' };
  // the figure in use stays named while the runs go (the audit, F14)
  const using = ` Using ${usingWords(f, sim)} until it finishes.`;
  if (sim.status === 'waiting') return { text: `Waiting for another simulation…${using}`, action: null };
  if (sim.status === 'working') return { text: `Working it out${DOT}${Math.round((sim.progress ?? 0) * 100)}${NB}%.${using}`, action: null };
  if (sim.status === 'failed') return { text: `Couldn't work it out: ${sim.error}. The figures before it stay.`, tone: 'warn', action: 'Try again' };
  const stale = staleOf(sim);
  const warn = stale ? staleLine(stale, { blocks, days }) : null;
  const more = warn ? { warn } : {};
  const kwh = (v) => figureText('yours.kwhRoomDay', v);
  if (stale?.converted != null) {
    // one run of before the split: its room figure, the per-block part Research's
    const room = sim.figures?.kwhRoomDay ?? f.value;
    return { text: `Simulator, ${dateText(sim.at)}: ${kwh(room)} for the room, from one run with ${plural(stale.converted, 'block', 'blocks')} before Economics split the electricity.`, ...more, action: 'Work it out again' };
  }
  if (f.source !== 'simulator' && sim.figures) {
    return { text: `Simulator, ${dateText(sim.at)}: ${kwh(sim.figures.kwhRoomDay)} for the room, ${figureText('yours.whBlockDay', sim.figures.whBlockDay)}.`, ...more, action: 'Work it out again' };
  }
  const runs = (sim.runs ?? []).map((r) => `${kwh(r.value)} with ${plural(r.blocks, 'block', 'blocks')}`).join(', ');
  const over = sim.runs?.[0] ? `, over ${plural(sim.runs[0].days, 'day', 'days')}` : '';
  const so = soLine(sim);
  return { text: `Simulator, ${dateText(sim.at)} ${farmTime(sim.at)}: ${runs}${over}.${so ? ` ${so}` : ''}`, ...more, action: 'Work it out again' };
}

// Which figure is in use while Work it out runs: "Simulator, 23 Nov 17:03", "Research", "what you set", "Your runs"…
function usingWords(f, sim) {
  if (f.source === 'simulator') return `${sim.at ? `Simulator, ${dateText(sim.at)} ${farmTime(sim.at)}` : 'Simulator'}${staleOf(sim) ? ', out of date' : ''}`;
  if (f.source === 'research') return 'Research';
  if (f.source === 'owner') return 'what you set';
  return SOURCE_WORDS[f.source] ?? 'the figure above';
}

// From the two runs to the two boxes (F6), as the server works them out (server/economics-sim.js simPair): each block = (the
// N-block run's kWh a day - the 1-block run's) / (N - 1), in Wh; the room = the 1-block run's less one block's part. A slope under
// 0 is stored as 0 and the room's figure is the N-block run's. null with no pair.
export function soLine(sim) {
  const [one, many] = sim.runs ?? [];
  const figs = sim.figures;
  if (!one || !many || !(many.blocks > 1) || !figs || typeof figs.whBlockDay !== 'number' || typeof figs.kwhRoomDay !== 'number') return null;
  const d = (v) => grouped(v, 2);
  const room = `${d(figs.kwhRoomDay)}${NB}kWh a${NB}day for the room`;
  if (figs.whBlockDay === 0 && many.value < one.value) {
    return `So the blocks added nothing measurable (${d(many.value)}${NB}kWh a${NB}day with ${grouped(many.blocks, 0)}${NB}blocks, ${d(one.value)} with 1): ${room} and 0.00${NB}Wh a${NB}block a${NB}day.`;
  }
  return `So ${room} and ${d(figs.whBlockDay)}${NB}Wh a${NB}block a${NB}day (${d(many.value)}${NB}−${NB}${d(one.value)}${NB}kWh over ${grouped(many.blocks - 1, 0)}${NB}blocks).`;
}

// The sentence a save adds when it made the Simulator figure out of date (WCAG 4.1.3: a change of state is said where the owner
// is). before and after: the view's sim; now: { blocks, life }. → staleLine's words, or '' (it was out of date already, or is not).
export function newStaleLine(before, after, { blocks, life }) {
  const stale = staleOf(after);
  if (!stale || staleOf(before)) return '';
  const days = Math.min(MAX_SIM_DAYS, Math.max(1, Math.round(life) || 1));
  return staleLine(stale, { blocks, days });
}

// Where the room's two electricity figures come from, for the line under the table (F1), in the tags' own words:
// "Research, low confidence: a reference 20 ft container", "Simulator, 23 Nov", "Simulator, out of date", "You set". Two
// sources of different words: "room: ...; each block: ...". figs: the room's and each block's figure; ctx: { room (the view's), sim }.
export function electricitySource(figs, { room, sim }) {
  const words = (f) => {
    if (!f) return null;
    if (f.source === 'research') {
      const size = room?.volume > 0 ? sizeOf({ volume: room.volume }) : null;
      return `Research${f.research?.confidence ? `, ${f.research.confidence} confidence` : ''}${size ? `: a reference ${size} container` : ''}`;
    }
    if (f.source === 'simulator') return staleOf(f) ? 'Simulator, out of date' : `Simulator${sim?.at ? `, ${dateText(sim.at)}` : ''}`;
    return tagText(f);
  };
  const [a, b] = figs.map(words);
  if (a === null && b === null) return null;
  return a === b || b === null ? a : a === null ? b : `room: ${a}; each block: ${b}`;
}

// ---- the room's load ---- (spec 6.1) An owner figure converted when the farm app started: the old figure it was set as, and what
// it reads as now. f.converted: { key (the old one), value, at (the day it was set), blocks, life, kwhDay (the old figure's day) }.
// Shown only while the figure is still the converted row (its `at` is the old one's: typing a new figure ends the note).
export function convertedNote(f) {
  const c = f.converted;
  if (!c || (typeof c.at === 'number' && c.at !== f.at)) return null;
  const when = dateText(c.at ?? f.at);
  if (c.key === 'yours.kwhBlock') {
    return `You set ${grouped(c.value, 2)}${NB}kWh a${NB}block over its life on ${when}; read as ${figureText('yours.kwhRoomDay', f.value)} for the room at `
      + `${plural(c.blocks, 'block', 'blocks')} and ${plural(c.life, 'day', 'days')} (${figureText('yours.kwhRoomDay', c.kwhDay)} in all).`;
  }
  if (/\.labourMin$/.test(c.key)) {
    return `You set ${grouped(c.value, 2)}${NB}min a${NB}block on ${when}; read as ${figureText(f.key, f.value)} over its ${plural(c.life, 'day', 'days')}.`;
  }
  return null;
}

// The headline card's sources line (spec 8.1): "From your runs: yield, selling price · Simulator: electricity · You set: 2 ·
// The rest is research." ("All research: set your own figures below." when none is real.)
// The blocks are not counted: a planted room gives them from the first day, which would end "All research" on a new farm.
const SHORT = {
  'yours.yieldG': 'yield', 'yours.loss': 'loss', price: 'selling price', blockPrice: 'block price', 'yours.kwhRoomDay': 'electricity', 'yours.whBlockDay': 'electricity',
  'yours.workers': 'labour', ...Object.fromEntries(EQUIPMENT_KEYS.map((k) => [k, 'equipment'])),
};
export function sourcesLine(figures) {
  const of = (source) => [...new Set(Object.keys(SHORT).filter((key) => figures.some((f) => f.key === key && f.source === source)).map((key) => SHORT[key]))];
  const set = figures.filter((f) => f.source === 'owner').length;
  const parts = [
    of('runs').length ? `From your runs: ${of('runs').join(', ')}` : null,
    of('sales').length ? `Your sales: ${of('sales').join(', ')}` : null, // ---- Money truth ----
    of('costs').length || of('register').length ? `Your costs: ${[...of('costs'), ...of('register')].join(', ')}` : null,
    of('simulator').length ? `Simulator: ${of('simulator').join(', ')}` : null,
    of('settings').length ? `Settings: ${of('settings').join(', ')}` : null,
    set ? `You set: ${set}` : null,
  ].filter(Boolean);
  return parts.length ? `${parts.join(DOT)}${DOT}The rest is research.` : 'All research: set your own figures below.';
}

// The figures' values by key (the model's input), with the typed ones over them.
export const valuesOf = (figures, typedValues = {}) => ({ ...Object.fromEntries(figures.map((f) => [f.key, f.value])), ...typedValues });

// A figure as typed: { value } or { error } (the server's words, spec 4.2). Grouping commas and spaces are dropped, as
// Costs' dialogs read an amount (its box shows them).
export function typed(key, text) {
  const value = amountOf(text);
  const error = checkFigure(key, value);
  return error ? { error } : { value };
}
// The box's text at rest, grouped as Costs' dialogs show an amount (the finish review): RM to 2 places ("38,100.00"),
// the room's electricity to 2 places ("3.88"), any other figure grouped with up to 4 places ("1,482", "0.4018"). typed reads it back.
export function boxText(key, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const { unit } = figureOf(key);
  if (unit === 'kWh a day' || unit === 'Wh a block a day') return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // the One Format Rule: two places; the saved figure keeps its own
  return unitParts(unit).prefix ? amountBox(v) : v.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

// The polite line after a save: "Saved: Selling price, RM 55.00 a kg, every room." With yours (the model's result for Your
// container) the result follows, which is out of view at the box (the audit, #10): "Now RM 649.13 a month, break-even
// RM 48.58 a kg."
export function savedText(key, value, room, crop, yours = null, type = 'container', { way = null, stale = '' } = {}) {
  const f = figureOf(key);
  const where = { farm: 'every room and crop', crop: 'every room', room: `${room}, every crop`, roomCrop: `${room} and ${cropShortName(crop)}` }[f.scope];
  const saved = `Saved: ${figureLabel(key, type)}, ${figureText(key, value)}, ${where}.`;
  const tail = stale ? ` ${stale}` : '';
  if (!yours) return `${saved}${tail}`;
  const loss = Math.round(yours.profit * 100) < 0 ? ' loss' : '';
  const be = Number.isFinite(yours.be) ? `, break‑even ${perKgText(yours.be)} a${NB}kg` : '';
  // a figure of another way (the shed's) changes that way's month, not Your container's: its result is the one said (F12)
  const lead = way ? `${way}: now` : 'Now';
  return `${saved} ${lead} ${moneyText(yours.profit)} a${NB}month${loss}${be}.${tail}`;
}

// The result a save is said with: the way the figure belongs to (a shed's figure: the shed's month); Your way's for its own
// figures and the shared ones. results: compare's, Your way first. → { result, way: the words naming another way, or null }.
export function savedResult(key, results, type = 'container') {
  const way = figureOf(key)?.way;
  const other = way && way !== 'yours' && way !== 'shared' ? results.find((r) => r.way === way) : null;
  return other ? { result: other, way: wayName(other.way, { sentence: true, type }) } : { result: results[0] ?? null, way: null };
}

// A figure the owner typed or set that is allowed but unlikely (the audit, #6; DESIGN's check): outside its research
// range, or under half or over twice the real figure (your runs', the simulator's, Settings'). → the warning's words, or
// null. "Unusual: research gives RM 30.00–70.00 a kg; your runs give RM 48.00 a kg."
const GIVE = { runs: 'your runs give', simulator: 'the simulator gives', settings: 'Settings gives', sales: 'your sales give', costs: 'your costs give', register: 'your equipment register gives' };
export function likely(f, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const real = f.source === 'owner' ? f.real : GIVE[f.source] ? { source: f.source, value: f.value } : null;
  const r = f.research;
  const outside = r ? value < r.low || value > r.high : false;
  const far = real && real.value > 0 ? value < real.value / 2 || value > real.value * 2 : false;
  if (!outside && !far) return null;
  const who = f.key === 'yours.blocks' && f.runs?.from === 'crop' && real?.source === 'runs' ? 'the Crop tab gives' : GIVE[real?.source];
  const parts = [
    r ? `research gives ${rangeText(f.key, r.low, r.high)}` : null,
    real ? `${who} ${figureText(f.key, real.value)}` : null,
  ].filter(Boolean);
  return `Unusual: ${parts.join('; ')}.`;
}

// A note's sources as links (the audit, #15): one link a page (two ids of one address, its #part aside, are one), and two
// pages of one name told apart ("Shroomy 2026", "Shroomy 2026 (2)"). → [{ words, url (null: no link) }].
export function sourceItems(sources) {
  const pages = new Set();
  const named = new Map();
  const out = [];
  for (const s of sources) {
    const page = s.url ? s.url.split('#')[0] : null;
    if (page && pages.has(page)) continue;
    if (page) pages.add(page);
    const words = [s.title, s.year].filter(Boolean).join(NB);
    const n = (named.get(words) ?? 0) + 1;
    named.set(words, n);
    out.push({ words: n > 1 ? `${words}${NB}(${n})` : words, url: s.url ?? null });
  }
  return out;
}

// The warning at the top of Figures when a part was not read (spec 9.2), or null.
export function partsLine(errors) {
  const parts = Object.keys(errors ?? {}).filter((p) => PART_NAMES[p]).map((p) => PART_NAMES[p]);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return parts.length ? `Couldn't read ${list} just now${DOT}trying again every minute` : null;
}

// The figures as the page holds them while the owner types (spec 8.5, 9.1): the last reply's, with each box's last valid
// figure over it until it is saved, put back or refused; a box whose text is not a figure keeps its last valid one in the
// sums and its refusal. A new reply keeps what is typed. → { use(reply), type(key, text), drop(key, value), error(key),
// unsaved(key), values(), results() }.
export function createDraft() {
  let figures = [];
  let ways = ['yours'];
  let context = {}; // Money truth: the other rooms' blocks and the register, for the model
  let room;
  let crop;
  const typedValues = {};
  const errors = {};
  return {
    use(reply) {
      // Another room or crop: what was typed belongs to the one before.
      if (reply.room?.id !== room || reply.crop !== crop) {
        for (const key of Object.keys(typedValues)) delete typedValues[key];
        for (const key of Object.keys(errors)) delete errors[key];
      }
      room = reply.room?.id;
      crop = reply.crop;
      figures = reply.figures;
      ways = reply.ways;
      context = reply.context ?? {};
    },
    type(key, text) {
      const t = typed(key, text);
      if ('value' in t) {
        typedValues[key] = t.value;
        delete errors[key];
      } else {
        errors[key] = t.error;
        delete typedValues[key]; // a refused text gives the sums the saved figure, not an earlier keystroke (the audit, F2)
      }
      return t;
    },
    // With the value that was saved, only that one goes (the owner may have typed another since); without, any (Back to default).
    drop(key, value) {
      if (value !== undefined && typedValues[key] !== value) return;
      delete typedValues[key];
      delete errors[key];
    },
    error: (key) => errors[key] ?? null,
    unsaved: (key) => key in typedValues,
    values: () => valuesOf(figures, typedValues),
    context: () => context, // ---- Economics stage 2 ---- the model's context, for the runs, the map and the swing
    // more: a context for this sum only (stage 2: { sellCap }, what you can sell a month)
    results(more = {}) {
      return figures.length ? compare(valuesOf(figures, typedValues), ways, { ...context, ...more }) : [];
    },
  };
}

// ---- The page's replies and boxes (spec 9.1) ----
// A reply fits the room and crop the page wants (null: the server's choice). want: { room, crop }.
export const fitsWant = (reply, want) => (want.room == null || reply.room?.id === want.room) && (want.crop == null || reply.crop === want.crop);

// Which reply the page paints (spec 9.1, "A stale answer: dropped"): a read asked before the last save, Back to default or
// Work it out is older than that action's reply; an action's reply older than one already painted (actions answered out of
// order) is dropped; so is a reply for a room or crop no longer wanted; the same answer as the last painted paints nothing.
// → { act() → the action's number, asked() (a read notes it when sent), take(reply, want, { asked } or { act })
// → 'drop' | 'same' | 'new' }.
export function createReplies() {
  let acts = 0;
  let paintedAct = 0; // the newest action whose reply was taken
  let painted = '';
  return {
    act() {
      acts += 1;
      return acts;
    },
    asked: () => acts,
    take(reply, want, { asked = null, act = null } = {}) {
      if (asked !== null && asked !== acts) return 'drop';
      if (act !== null && act < paintedAct) return 'drop';
      if (!fitsWant(reply, want)) return 'drop';
      if (act !== null) paintedAct = act;
      const key = JSON.stringify(reply);
      if (key === painted) return 'same';
      painted = key;
      return 'new';
    },
  };
}

// A repaint leaves a box's text alone while the owner is in it and has typed there since it took the cursor (touched: false, a box
// only entered, shows the figure the page has: Back to default), while it holds a figure not yet saved, or while its figure
// is refused (the draft's check or the server's): the box keeps the text its refusal is about.
export const keepsBox = ({ focused, unsaved, refused, touched = true }) => (focused && touched) || unsaved || refused;

// Whether Work it out's run moved on between two replies (it started, ended, failed or was worked out again): a refusal
// of the run before ("Already working it out…", no answer) is then old. Its progress alone is not a move.
export const simMoved = (before, after) => (before?.status ?? null) !== (after?.status ?? null) || (before?.at ?? null) !== (after?.at ?? null);

// A note's link's focus key (business-page.js keepFocus reads data-focus-key): scoped to its row, its line and its place,
// since a source is cited by many rows and its address and words would find another row's.
export const noteLinkKey = (key, line, i) => `note:${key}:${line}:${i}`;
// Where the cursor goes after a repaint took it out of its figure's row (a research note's source link that a save turned
// into "You set"; Work it out's button gone once the run started): null to leave keepFocus's choice (it was not in a row,
// the row was rebuilt, or it is still in it), else 'sim' (Work it out's line, when it was there: never a box, whose
// keyboard would open on a phone), 'back' (the row's Back to default) or 'box'. Never the page's title.
export const focusAfterRepaint = ({ inRow, rowKept, stillInRow, hasBack, inSim = false }) => (
  !inRow || !rowKept || stillInRow ? null : inSim ? 'sim' : hasBack ? 'back' : 'box');

// ---- Economics stage 2 ---- (spec 2026-11-12-economics-stage-2-design.md 4.3) A figure's source in four tiers: yours as
// typed, yours as recorded (your runs, sales, costs, equipment), the app's (the simulator, Settings, the Crop tab), research.
const RECORDED = new Set(['runs', 'sales', 'costs', 'register']);
export function tierOf(f) {
  if (f.source === 'owner') return 'typed';
  if (f.source === 'runs' && f.runs?.from === 'crop') return 'app';
  if (RECORDED.has(f.source)) return 'recorded';
  if (f.source === 'research') return 'research';
  return 'app';
}
const DOTS = { high: 3, medium: 2, low: 1 };
// The label: its words, its tier, research's confidence as dots (0 for the rest) and the words a reader hears.
export function labelOf(f) {
  const tier = tierOf(f);
  const text = tagText(f);
  const confidence = tier === 'research' ? f.research?.confidence : null;
  return { text, tier, dots: confidence ? DOTS[confidence] ?? 0 : 0, reader: confidence ? `${text}, ${confidence} confidence` : text };
}
// The page meter: the figures that make Your container's month (the shared and its own), by tier.
// A stale Simulator figure (worked out for other conditions, spec 2026-11-23 5.3) counts as Research here, though its label stays the app's.
const meterTier = (f) => (f.source === 'simulator' && staleOf(f) ? 'research' : tierOf(f));
export function meterOf(figures) {
  const mine = figures.filter((f) => f.way === 'shared' || f.way === 'yours');
  const count = (tiers) => mine.filter((f) => tiers.includes(meterTier(f))).length;
  return { yours: count(['typed', 'recorded']), of: mine.length, research: count(['research']), app: count(['app']) };
}
// "Your figures 5 of 27 · Research 18 · Settings and app 4"; setYours: none yours (the page adds "set yours in Figures below").
export const meterText = (m) => ({
  // each part whole on a phone: it wraps only at its middots (the UI check)
  text: [`Your figures ${m.yours} of ${m.of}`, `Research ${m.research}`, `Settings and app ${m.app}`].map((t) => t.replaceAll(' ', NB)).join(DOT), setYours: m.yours === 0,
});

// ---- Economics stage 2 ---- (spec 2026-11-12-economics-stage-2-design.md 6.3) What you can sell a week, as a Figures row of
// the map's card: the view's limit as a figure (source 'none' with no limit), and its notes. Only a limit the owner typed caps
// the month (the owner, 2026-11-13); Your sales' week is a suggestion in the note, with Use this.
const LIMIT_KEY = 'market.kgWeek';
// errors: the view's (Sales not read: the note says so, not "you sold none": the review).
export const limitFigure = (limit, errors = {}) => ({
  key: LIMIT_KEY, way: 'market', scope: 'crop', value: limit?.value ?? null, source: limit?.source ?? 'none', at: limit?.at ?? null,
  real: null, research: null, runs: limit?.sales ?? null, notes: errors.sales ? ['not-read:sales'] : [],
});
// What caps the month, kg a week: typed (not yet saved) in the box, else the owner's; null for no limit (never Your sales').
export const limitWeekOf = (limit, typed = null) => (typeof typed === 'number' ? typed : limit?.source === 'owner' && typeof limit.value === 'number' ? limit.value : null);
// Your sales' week to 0.1 kg (the suggestion).
const salesWeek = (s) => Math.round((s.kg / s.days) * 7 * 10) / 10;
function limitNotes(f, ctx) {
  const week = (s) => `You've sold about ${figureText(LIMIT_KEY, salesWeek(s))}`;
  // a market's limit caps this room's month as if it sold alone (the review): "It" under a set limit, "A limit" with none
  const alone = (who) => ({ text: keepTogether(`${who} caps ${ctx.room}'s month as if it alone sold ${cropShortName(ctx.crop)}; the other rooms' ${cropShortName(ctx.crop)} is not taken off it.`) });
  if (f.source === 'owner') return [{ text: `You set this on ${dateText(f.at)}${f.runs ? `${DOT}${week(f.runs)}` : ''}.`, back: true }, alone('It')];
  if (f.notes.includes('not-read:sales')) return [{ text: "Couldn't read Sales just now; no limit used. Set what you can sell a week.", tone: 'warn' }];
  if (f.runs) {
    return [{ text: `No limit set: nothing is capped. ${week(f.runs)} of ${cropShortName(ctx.crop)} (${kgText(f.runs.kg)} over ${plural(f.runs.days, 'day', 'days')}).`, use: salesWeek(f.runs) }, alone('A limit')];
  }
  return [{ text: `No limit: you sold no ${cropShortName(ctx.crop)} in the last ${SALES_DAYS}${NB}days. Set what you can sell a week.` }];
}
