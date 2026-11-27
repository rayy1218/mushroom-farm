// Pure helpers for the energy and water cards (no DOM, so they can be tested in Node).
// Spec 2026-10-20-energy-water-outdoor-design.md sections 5 and 7. Every function takes a missing or odd reply
// (an older server) and shows dashes instead of throwing.

import { roomHash } from './route.js';
import { tickCount } from './chart-math.js';
import { energyBasisText } from './energy-basis-math.js';

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DASH = '—';

export const USAGE_DAYS = 30;
export const USAGE_REFRESH_MS = 60_000; // usage changes slowly: asked at most once a minute

// ---------------- numbers as text ----------------

const grouped = (n, digits) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function formatKWh(v) {
  if (!finite(v)) return DASH;
  return `${grouped(v, v >= 100 ? 0 : 1)} kWh`;
}

export function formatRM(v) {
  return finite(v) ? `RM\u00a0${grouped(v, 2)}` : DASH;
}

export function formatLitres(v) {
  if (!finite(v)) return DASH;
  return `${grouped(v, v < 10 ? 1 : 0)} L`;
}

// "2026-10-12" → "12 Oct"; anything else comes back as it is.
export function dateLabel(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
  return m && MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : String(date ?? DASH);
}

// ---------------- the tiles ----------------

// One period of the reply ({ kWh, cost, estimated, waterL, waterCost, metered }) → the texts of a tile.
// waterCost is null without a water price: the line is then left out (null). days: the reply's days of this period (each with
// kWhMeasured, kWhEstimated, unseenMs, metered), rooms: how many rooms the farm's days sum (1 for a room). The basis is then
// the one wording of every page (web/energy-basis-math.js): "metered", "estimated", "5 of 30 days metered, the rest
// estimated", and "21 days 12 h not seen: not counted". Without days (an older reply) the old words: "metered", "part
// estimated" (some of its RM the meter's and some machine run time's: estimated, the RM of the estimated kWh), "estimated".
export function periodTile(label, p, days = null, rooms = 1) {
  const ok = p && typeof p === 'object';
  const whole = ok && Array.isArray(days) && days.length > 0 && days.every((d) => finite(d?.kWhMeasured) && finite(d?.kWhEstimated));
  const basis = !ok ? '' : whole ? energyBasisText({
    measuredKWh: days.reduce((a, d) => a + d.kWhMeasured, 0), estimatedKWh: days.reduce((a, d) => a + d.kWhEstimated, 0),
    unseenMs: days.reduce((a, d) => a + (finite(d.unseenMs) ? d.unseenMs : 0), 0), days: days.length,
    meteredDays: days.filter((d) => d.metered === true).length, rooms,
  }).text : p.metered === true ? 'metered' : finite(p.estimated) && p.estimated > 0 && p.estimated < p.cost ? 'part estimated' : 'estimated';
  return {
    label,
    kWh: formatKWh(ok ? p.kWh : null),
    cost: formatRM(ok ? p.cost : null),
    water: formatLitres(ok ? p.waterL : null),
    waterCost: ok && finite(p.waterCost) ? formatRM(p.waterCost) : null,
    basis,
  };
}

// ---- Data integrity ---- (spec 2026-11-12-data-integrity-design.md 7.1 and 7.2)

// The time the app could not see a room, to 5 minutes as Costs' note says it: "7 h 5 min", "24 h", "40 min"; null under
// 5 minutes (or none).
export function unseenText(ms) {
  if (!finite(ms)) return null;
  const mins = Math.round(ms / 300_000) * 5;
  if (mins <= 0) return null;
  const [h, m] = [Math.floor(mins / 60), mins % 60];
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

// A room with none of the devices that see it (T and RH, CO₂, the meter, the filter's pressure): always seen, its electricity
// all estimated from what the app switched. room: the room's settings (null while not read).
export const NO_SENSOR = 'No sensor: estimated from what the app switched';
export const noSensorLine = (room) => (room && ['trhAddress', 'co2Address', 'meterAddress', 'dpAddress'].every((k) => room[k] === null || room[k] === undefined) ? NO_SENSOR : null);
// ---- end Data integrity ----

// The three tiles of the room card, or the two of the farm card (withWeek false).
export function usageTiles(usage, withWeek = true) {
  const u = usage ?? {};
  const all = Array.isArray(u.days) ? u.days : [];
  const rooms = Array.isArray(u.rooms) ? u.rooms.length : 1; // the farm's reply lists its rooms
  const last = (n) => all.slice(-n);
  const tiles = [periodTile('Today', u.today, last(1), rooms)];
  if (withWeek) tiles.push(periodTile('7 days', u.last7, last(7), rooms));
  tiles.push(periodTile('30 days', u.last30, last(30), rooms));
  return tiles;
}

// ---------------- the bar charts ----------------

// The days of the reply as bars of one value: key 'kWh' or 'waterL'. A day without a number is 0 high but keeps its slot.
export function barSeries(days, key) {
  return (Array.isArray(days) ? days : []).map((d) => ({
    date: d?.date ?? '',
    v: finite(d?.[key]) ? d[key] : null,
    metered: d?.metered === true,
    unseenMs: finite(d?.unseenMs) ? d.unseenMs : 0, // Data integrity: the time the app could not see the room
  }));
}

// A bar chart's y axis from 0 (DESIGN.md: 3 to 6 round values): the finest step of 1, 2, 2.5 or 5 times a power of ten that
// numbers the axis at `most` values or fewer (at least 3), its top the first multiple at or over the peak v (audit 2026-11-04
// #21: 25.3 kg gives 30 with 0, 10, 20, 30, not 50 with half the plot empty). whole: a count, whole steps only.
// → { max, ticks, places }: places, the step's decimals, which every value's label gets (axisLabel), so 1.25 is not "1.3".

export function niceScale(v, most = 6, { whole = false } = {}) {
  most = Math.max(3, most);
  if (!finite(v) || v <= 0) return whole ? { max: 2, ticks: [0, 1, 2], places: 0 } : { max: 1, ticks: [0, 0.5, 1], places: 1 };
  const r = (x) => Number(x.toFixed(10));
  const placesOf = (step) => {
    let d = 0;
    while (d < 10 && !Number.isInteger(r(step * 10 ** d))) d++;
    return d;
  };
  for (let p = 10 ** (Math.floor(Math.log10(v / most)) - 1); ; p *= 10) {
    for (const step of [1, 2, 2.5, 5].map((k) => r(k * p))) {
      if (whole && !Number.isInteger(step)) continue;
      const n = Math.max(2, Math.ceil(r(v / step)));
      if (n + 1 <= most) return { max: r(n * step), ticks: Array.from({ length: n + 1 }, (_, i) => r(i * step)), places: placesOf(step) };
    }
  }
}
export const niceMax = (v, most = 6) => niceScale(v, most).max;

export const BAR_M = { left: 44, right: 8, top: 10, bottom: 24 };

// Where everything goes in a chart of `width` x `height` pixels, drawn 1:1.
// { plot: { x0, x1, y0, y1 }, max, bars: [{ x, y, w, h, date, v, metered }], yTicks: [{ v, y, label }], xTicks: [{ x, label }] }
export function barLayout(series, width, height, m = BAR_M) {
  const x0 = m.left;
  const x1 = width - m.right;
  const y0 = height - m.bottom;
  const y1 = m.top;
  const n = series.length;
  const { max: top, ticks, places } = niceScale(Math.max(0, ...series.map((s) => (finite(s.v) ? s.v : 0))), tickCount(y0 - y1));
  const slot = n > 0 ? (x1 - x0) / n : 0;
  const bw = Math.max(1, Math.min(slot - 2, slot * 0.72));
  const yFor = (v) => y0 - (v / top) * (y0 - y1);
  const bars = series.map((s, i) => {
    const v = finite(s.v) ? s.v : 0;
    const y = yFor(v);
    return { x: x0 + slot * i + (slot - bw) / 2, y, w: bw, h: y0 - y, date: s.date, v: s.v, metered: s.metered };
  });
  // about one date label per 70 px, counted back from today so the last bar is always labelled
  const every = slot > 0 ? Math.max(1, Math.ceil(70 / slot)) : 1;
  const xTicks = [];
  for (let i = n - 1; i >= 0; i -= every) xTicks.unshift({ x: x0 + slot * i + slot / 2, label: dateLabel(series[i].date) });
  // the last label ends at the plot's right edge, so it is not cut off
  const last = xTicks.at(-1);
  if (last) Object.assign(last, { anchor: 'end', x: Math.min(last.x + slot / 2, x1) });
  const yTicks = ticks.map((v) => ({ v, y: yFor(v), label: axisLabel(v, places) }));
  return { plot: { x0, x1, y0, y1 }, max: top, bars, yTicks, xTicks };
}

// The text of an axis value: whole numbers stay whole, others get the decimals they need (0.05 stays 0.05, not 0.1).
// places: the axis's step's (niceScale), trailing zeros trimmed: 0.25, 0.5, 0.75, 1, 1.25.
export function axisLabel(v, places) {
  if (!Number.isInteger(places)) {
    if (Number.isInteger(v)) return grouped(v, 0);
    places = Math.min(3, Math.max(1, -Math.floor(Math.log10(Math.abs(v))) + 1));
  }
  return grouped(Number(v.toFixed(places)), places).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

// Index of the bar nearest to x (a pointer position); -1 for no bars.
export function barAt(layout, x) {
  let best = -1;
  let gap = Infinity;
  layout.bars.forEach((b, i) => {
    const d = Math.abs(b.x + b.w / 2 - x);
    if (d < gap) { gap = d; best = i; }
  });
  return best;
}

// The finding in words, for the chart's aria-label: total, the highest day, today, and how many days are metered.
// kind: 'energy' (kWh), 'water' (L), or 'run-energy' / 'run-water' (the days of a simulation).
export function barsSummary(series, kind) {
  const water = kind === 'water' || kind === 'run-water';
  const fmt = water ? formatLitres : formatKWh;
  const title = water ? 'Water per day' : 'Energy per day';
  const have = series.filter((s) => finite(s.v));
  if (have.length === 0) return `${title}: no data`;
  const total = have.reduce((a, s) => a + s.v, 0);
  const peak = have.reduce((a, s) => (s.v > a.v ? s : a), have[0]);
  const today = series[series.length - 1];
  const run = kind.startsWith('run-'); // a simulation's days: no "last", no today, nothing metered
  const parts = [`${title}, ${run ? '' : 'last '}${series.length} days: total ${fmt(total)}`, `highest ${fmt(peak.v)} on ${dateLabel(peak.date)}`];
  if (!run && finite(today.v)) parts.push(`today ${fmt(today.v)}`);
  if (kind === 'energy') {
    // the one wording (web/energy-basis-math.js): the metered days' kWh are measured, the others' estimated
    const metered = series.filter((s) => s.metered).length;
    const kWhOf = (on) => series.filter((s) => s.metered === on && finite(s.v)).reduce((a, s) => a + s.v, 0);
    parts.push(energyBasisText({ measuredKWh: kWhOf(true), estimatedKWh: kWhOf(false), days: series.length, meteredDays: metered }).text || 'no electricity counted');
    const unseen = series.filter((s) => unseenText(s.unseenMs)).length; // Data integrity
    if (unseen) parts.push(`not seen on ${unseen} ${unseen === 1 ? 'day' : 'days'}`);
  }
  return parts.join(', ');
}

// The tooltip of a bar; an energy day the room was not seen for a while says so (Data integrity): "3 Nov  3.4 kWh (estimated)
// · not seen 7 h 5 min".
export function barTip(bar, kind) {
  const fmt = kind === 'water' || kind === 'run-water' ? formatLitres : formatKWh;
  const basis = kind !== 'energy' ? '' : bar.metered ? ' (metered)' : ' (estimated)';
  const unseen = kind === 'energy' ? unseenText(bar.unseenMs) : null;
  return `${dateLabel(bar.date)}  ${fmt(bar.v)}${basis}${unseen ? ` · not seen ${unseen}` : ''}`;
}

// ---------------- the breakdown table ----------------

// The machines' names as the Machines list says them (critique 2026-10-29: "Intake" here, "Intake fan" there).
export const MACHINE_ROWS = [
  { key: 'intake', label: 'Intake fan' },
  { key: 'exhaust', label: 'Exhaust fan' },
  { key: 'circulation', label: 'Circulation fan' },
  { key: 'humidifier', label: 'Humidifier' },
  { key: 'dehumidifier', label: 'Dehumidifier' },
  { key: 'lights', label: 'Lights' },
  { key: 'ac', label: 'Aircon' },
  { key: 'rest', label: 'Aircon and the rest (not split by machine)' }, // a metered day: the meter less the estimates
];

// The per machine breakdown of the days: [{ key, label, kWh, share (0..1), cost }] and the total.
// Data integrity (9, G17): cost, the server's RM for these days (each room-day priced at its tariff and rounded), gives each
// row its share of it and the total as it is; without it (an older reply) the kWh at electricityPrice.
// The aircon row is left out when the days are all metered (its share is in "rest"); "rest" only when there is some, and
// beside an Aircon row (the estimated days') it says it is the metered days' (critique 2026-10-29c: "Not split by machine
// (mostly the aircon)" at 71 % with no Aircon row).
// The dehumidifier and lights rows show when the room has them (options.dehumidifier, options.lights) or when they used energy.
export function breakdown(days, electricityPrice, { dehumidifier = false, lights = false, cost } = {}) {
  const list = Array.isArray(days) ? days : [];
  const sums = Object.fromEntries(MACHINE_ROWS.map((r) => [r.key, 0]));
  for (const d of list) for (const r of MACHINE_ROWS) if (finite(d?.byMachine?.[r.key])) sums[r.key] += d.byMachine[r.key];
  const rows = MACHINE_ROWS.filter((r) => (r.key === 'rest' ? sums.rest > 0 : r.key === 'ac' ? sums.ac > 0 || sums.rest <= 0
    : r.key === 'dehumidifier' ? dehumidifier || sums.dehumidifier > 0 : r.key === 'lights' ? lights || sums.lights > 0 : true));
  const total = rows.reduce((a, r) => a + sums[r.key], 0);
  const both = rows.some((r) => r.key === 'ac') && rows.some((r) => r.key === 'rest');
  const priced = cost !== undefined;
  const rowCost = (kWh) => (priced ? (finite(cost) ? (total > 0 ? Math.round((kWh / total) * cost * 100) / 100 : 0) : null)
    : finite(electricityPrice) ? kWh * electricityPrice : null);
  return {
    rows: rows.map((r) => ({
      key: r.key,
      label: both && r.key === 'rest' ? 'Aircon and the rest on metered days (not split by machine)' : r.label,
      kWh: sums[r.key],
      share: total > 0 ? sums[r.key] / total : null,
      cost: rowCost(sums[r.key]),
    })),
    total: { kWh: total, cost: priced ? cost : finite(electricityPrice) ? total * electricityPrice : null },
  };
}

// How the 30 days were worked out, one line under the table.
export function breakdownNote(days, { dehumidifier = false, lights = false } = {}) {
  const list = Array.isArray(days) ? days : [];
  const metered = list.filter((d) => d?.metered === true).length;
  if (list.length === 0) return '';
  const parts = ['The fans', 'the humidifier', ...(dehumidifier ? ['the dehumidifier'] : []), ...(lights ? ['the lights'] : [])];
  const estimated = `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  if (metered === list.length) return `Metered: the meter measures the whole room. ${estimated} are estimated from their run time and rating; the aircon and the rest is what is left of the meter.`;
  if (metered === 0) return 'Estimated from run time and rated power. The aircon is counted at its rated input, so this is an upper bound.';
  return `${metered} of ${list.length} days metered, the rest estimated from run time and rated power. On a metered day the meter measures the whole room and the aircon and the rest is what is left of it.`;
}

// ---------------- the farm card ----------------

// One line per room of GET /api/usage: { id, href, name, today, last30 } as texts.
export function roomLines(usage) {
  return (Array.isArray(usage?.rooms) ? usage.rooms : []).map((r) => ({
    id: r.id,
    href: roomHash(r.id, 'history'),
    name: r.name,
    today: `${formatKWh(r.today?.kWh)}\u00a0· ${formatRM(r.today?.cost)}`, // a '·' keeps to the words before it (text-math.js DOT)
    last30: `${formatKWh(r.last30?.kWh)}\u00a0· ${formatRM(r.last30?.cost)}`,
  }));
}
