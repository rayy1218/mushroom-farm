// How the electricity of a figure was counted, said the same on every page (audit 2026-11-23, L1: History said "metered",
// Overview "estimated", Costs "no electricity is counted"; owner: "One wording for electricity on all pages, and a basis line on
// the Profit tile"). Pure; kWh and time only, never RM, so a worker sees the same words (workers see no money).
// Used by the room's and the farm's Energy and water tiles (web/usage-math.js, so History and Overview), the Costs page's Profit
// tile (web/costs-math.js) and, for the one-line month note, server/costs-math.js.

import { DOT } from './text-math.js'; // only read inside functions: text-math reaches this file through usage-math

const NB = '\u00a0';

// A time not seen: "6 h", "6 h 55 min", "2 days 3 h", "40 min" (to the 5 minutes, as Costs' note and the Energy card; under 5 minutes
// ''). A day or more leaves the minutes out. (Harvest's cost basis says it too, web/harvest-math.js.)
export function unseenText(ms) {
  const mins = finite(ms) ? Math.round(ms / 300_000) * 5 : 0;
  const [d, h, m] = [Math.floor(mins / 1440), Math.floor((mins % 1440) / 60), mins % 60];
  return [d ? `${d}${NB}${d === 1 ? 'day' : 'days'}` : '', h ? `${h}${NB}h` : '', m && !d ? `${m}${NB}min` : ''].filter(Boolean).join(' ');
}

// The one clause for time not seen, said the same on every page: "6 h not seen", and over several rooms "100 days 1 h of room
// time not seen (4 rooms)". null under 5 minutes.
export function unseenClause(ms, rooms = 1) {
  const unseen = unseenText(ms);
  if (!unseen) return null;
  return rooms > 1 ? `${unseen} of room time not seen (${rooms} rooms)` : `${unseen} not seen`;
}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const positive = (x) => finite(x) && x > 0;

// Over half of the counted electricity estimated: the Profit tile says so ("mostly estimated").
export const MOSTLY_ESTIMATED = 0.5;

// { measuredKWh, estimatedKWh, unseenMs, days, meteredDays, rooms } → { text, short, missing, estimatedPct }.
//   text: "metered" | "estimated" | "5 of 30 days metered, the rest estimated" (no days known: "part metered, the rest
//     estimated"), then "21 days 12 h not seen: not counted" when time was not seen (over several rooms, rooms > 1:
//     "21 days 12 h of room time not seen (4 rooms): not counted"). '' when nothing was counted or unseen.
//   short: "metered" | "estimated" | "part estimated" ('' when nothing was counted), for a label with no room for more.
//   missing: the unseen part alone ("21 days 12 h not seen"), or null.
//   estimatedPct: the estimated share of the counted kWh, whole percent (null when nothing was counted).
export function energyBasisText({ measuredKWh = 0, estimatedKWh = 0, unseenMs = 0, days = 0, meteredDays = null, rooms = 1 } = {}) {
  const measured = positive(measuredKWh);
  const estimated = positive(estimatedKWh);
  const missing = unseenClause(unseenMs, rooms);
  let base = '';
  let short = '';
  if (measured && !estimated) {
    base = 'metered';
    short = 'metered';
  } else if (estimated && !measured) {
    base = 'estimated';
    short = 'estimated';
  } else if (measured && estimated) {
    base = positive(days) && finite(meteredDays) && meteredDays >= 0 && meteredDays < days ? `${meteredDays} of ${days} days metered, the rest estimated` : 'part metered, the rest estimated';
    short = 'part estimated';
  }
  const text = [base, missing ? `${missing}: not counted` : null].filter(Boolean).join(DOT);
  const counted = (measured ? measuredKWh : 0) + (estimated ? estimatedKWh : 0);
  return { text, short, missing, estimatedPct: counted > 0 ? Math.round(((estimated ? estimatedKWh : 0) / counted) * 100) : null };
}

// The line under the Profit tile (Costs): none when the electricity is whole, else what is missing and which way the profit
// is wrong. Time not seen is electricity not counted, so the costs are too low and the real profit is lower: "Electricity
// missing 21 days 12 h: profit is at most this". Estimated over half: "Electricity 66 % estimated". null when neither.
export function profitBasisText(figures) {
  const { estimatedPct } = energyBasisText(figures);
  const time = unseenText(figures?.unseenMs);
  const rooms = figures?.rooms ?? 1;
  const parts = [];
  if (time) parts.push(`Electricity missing ${time}${rooms > 1 ? ` of room time (${rooms} rooms)` : ''}: profit is at most this`);
  if (estimatedPct !== null && estimatedPct > MOSTLY_ESTIMATED * 100) parts.push(`Electricity ${estimatedPct}\u00a0% estimated`);
  return parts.length ? parts.join(DOT) : null;
}

// The same from a month's figures as Costs computes them ({ notes, kWh }): time not seen counts only while its note is there
// (an electricity bill covering the days takes the note away), estimates only while "estimated-high" is. Costs' Profit tile,
// the Summary's month tile and last month's use it. null when there is nothing to say (or an older reply without notes).
export function monthBasisText(figures) {
  const notes = Array.isArray(figures?.notes) ? figures.notes : [];
  const unseen = notes.find((n) => n.kind === 'unseen');
  const high = notes.some((n) => n.kind === 'estimated-high');
  return profitBasisText({
    measuredKWh: figures?.kWh?.measured ?? 0, estimatedKWh: high ? (figures?.kWh?.estimated ?? 0) : 0, unseenMs: unseen?.unseenMs ?? 0, rooms: unseen?.rooms ?? 1,
  });
}
