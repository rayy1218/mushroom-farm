// The Sales page's pure parts (spec 2026-11-05-sales-design.md 3 and 6): the one formatter (RM and kg through Harvest's),
// the tiles, a delivery's row and the tables, the Record dialog's line totals, price pre-fill and body, the Void confirm's
// words, and the myGAP 4-6 sheet's sale rows. The unlikely price and kg are the server's asks now (Data integrity 5).

import { cropShortName } from './crops.js';
import { DOT } from './text-math.js';
import { farmDate, dayMonth, daysFrom } from './tasks-math.js';
import { kgText, rmText, sheetRows, periodWords, whenMs } from './harvest-math.js';
import { voidLine } from './changes-math.js';

const NB = ' ';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// The server's bounds: a line's kg over 0 up to this, RM per kg 0 up to MAX_PRICE. Keep in step with server/sales-math.js.
const MAX_KG = 10_000;
const MAX_PRICE = 1_000;
// A real number, not NaN or a string.
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
// A box's value: 2 places, no thousands comma.
const two = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
// The sheet's figure: 2 places, grouped as Harvest's.
const sheet2 = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// n to 2 places, half away from zero, on its decimal text (1.005 → 1.01, where Math.round(n * 100) / 100 gives 1.00): the
// kg and RM per kg sent, so the dialog's totals are the ones recorded. Keep in step with server/sales-math.js.
export function round2(n) {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return n; // past a sen's precision
  const [m, e = '0'] = String(Math.abs(n)).split('e');
  const r = Math.round(Number(`${m}e${Number(e) + 2}`)) / 100;
  return n < 0 && r !== 0 ? -r : r;
}
// A line's total from kg and RM per kg already to 2 places, in whole sen (the server's total). Keep in step with
// server/sales-math.js.
export const money = (kg, priceKg) => round2((Math.round(kg * 100) * Math.round(priceKg * 100)) / 10_000);
// A box's text as a number: a decimal comma is read ('4,5'), a grouped '1,234' is refused as ambiguous, NaN when it is no number.
export const num = (text) => {
  const s = String(text ?? '').trim();
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return NaN;
  const t = s.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
};

// RM per kg (or any RM figure) as Harvest writes it; a dash when missing.
export const priceText = (v) => rmText(v);

// Whole farm days from a sale to now: "today", "1 day", "12 days".
export function ageText(ms, now) {
  const days = daysFrom(farmDate(ms), farmDate(now));
  return days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}

const shortDay = (ms) => {
  const date = farmDate(ms);
  return `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${dayMonth(date)}`;
};

// One line in words: "Grey oyster 12.00 kg".
const lineWords = (l) => `${cropShortName(l.crop)} ${kgText(l.kg, { exact: true })}`;

// A line each in words, the parts the page keeps whole (no break inside a crop's name): ["Grey oyster 12.00 kg", …].
export const lineParts = (lines) => lines.map(lineWords);

// "Grey oyster 12.00 kg · Pink oyster 4.50 kg"
export const linesShort = (lines) => lineParts(lines).join(DOT);

// The paid mark as text ("Unpaid" or "Paid 9 Nov"), with a flag so the unpaid one is styled by more than colour.
export const paidMark = (d) => (d.paidAt === null || d.paidAt === undefined
  ? { text: 'Unpaid', unpaid: true }
  : { text: `Paid ${dayMonth(farmDate(d.paidAt)).replace(' ', NB)}`, unpaid: false });

// A delivery's row on the page: day, buyer, lines in short, total, paid mark, reference; Data integrity: voided (the row's
// second line, "Voided 10 Nov by Lim: Entered twice", or '') and edited (it was changed after it was recorded).
export const deliveryRow = (d) => ({
  day: shortDay(d.soldAt), buyer: d.buyer, lines: linesShort(d.lines), total: rmText(d.total), paid: paidMark(d), reference: d.invoiceNo ?? '',
  voided: voidLine(d.voided), edited: (d.edits ?? 0) > 0,
});

// A delivery's rooms (joint audit B3), a line's room by name ("Mixed" for none, "a deleted room" for one gone): one entry when
// every line is from one room; else each room once, in the lines' order, with its crops ("Grey oyster, Lion's mane"). roomId
// only for a room that is there (the page links it to its Harvest tab). → [{ text, roomId, crops }]
export function roomsOf(lines) {
  const by = new Map();
  for (const l of lines ?? []) {
    const key = l.roomId ?? 'mixed';
    if (!by.has(key)) {
      const text = l.roomId === null || l.roomId === undefined ? 'Mixed' : l.roomName ?? 'a deleted room';
      by.set(key, { text, roomId: l.roomName ? l.roomId : null, crops: [] });
    }
    by.get(key).crops.push(cropShortName(l.crop));
  }
  const list = [...by.values()];
  return list.map((r) => ({ ...r, crops: list.length > 1 ? r.crops.join(', ') : null }));
}

// Sold (of harvested), Income, Owed (all time: said when the oldest unpaid sale is before the period).
export function pageTiles(sales, now) {
  const { totals, owed } = sales;
  const before = owed.oldestAt !== null && farmDate(owed.oldestAt) < sales.from;
  // nothing owed: "Nothing owed" when the period has no sales either, else "All paid"
  const owedLine = owed.count === 0 ? (totals.count === 0 ? 'Nothing owed' : 'All paid')
    : `${before ? `all time${DOT}` : ''}${owed.count} ${owed.count === 1 ? 'sale' : 'sales'}${DOT}oldest ${ageText(owed.oldestAt, now)}`;
  return [
    // no "of 0.0 kg harvested" when nothing was harvested in the period
    totals.harvestedKg > 0
      ? { label: 'Sold', value: kgText(totals.kg), line: `of ${kgText(totals.harvestedKg)} harvested` }
      : { label: 'Sold', value: kgText(totals.kg) },
    { label: 'Income', value: rmText(totals.total) },
    { label: 'Owed', value: rmText(owed.total), line: owedLine },
  ];
}

export const CROP_COLUMNS = ['Crop', 'Sold', 'Harvested', 'Income', 'Average RM per kg', 'Expected RM per kg'];
export const BUYER_COLUMNS = ['Buyer', 'kg', 'Income', 'Owed'];

// The average price against the expected one, in words (no colour verdict); null when either is missing.
function diffText(avg, expected) {
  if (!finite(avg) || !finite(expected)) return null;
  const d = round2(avg - expected);
  if (Math.abs(d) < 0.005) return 'as expected';
  return `${rmText(Math.abs(d))} ${d < 0 ? 'under' : 'over'} expected`;
}

// The by-crop table's rows: the cells, the average price against the expected one in words, and the sold kg as the
// name's sub-line (a phone, where the Sold column is left out).
export const cropRows = (sales) => (sales.byCrop ?? []).map((c) => ({
  crop: c.crop, name: cropShortName(c.crop),
  cells: [kgText(c.kg), kgText(c.harvestedKg), rmText(c.total), rmText(c.avgPriceKg), rmText(c.expectedPriceKg)],
  diff: diffText(c.avgPriceKg, c.expectedPriceKg),
  sub: `${kgText(c.kg)} sold`,
}));

// The by-buyer table's rows: name, the cells, and the kg as the name's sub-line (a phone, where the kg column is left out).
export const buyerRows = (sales) => (sales.byBuyer ?? []).map((b) => ({
  name: b.buyer, cells: [kgText(b.kg), rmText(b.total), rmText(b.owed)], sub: kgText(b.kg),
}));

// The empty page's words for the period.
export const emptyText = (days) => `No sales in the last ${periodWords(days)}.`;

// A box as the number sent: to 2 places (NaN when it is no number).
const box2 = (text) => round2(num(text));

// A line's total as it will be recorded: kg and RM per kg to 2 places first ('' until both boxes read as numbers).
export function lineTotal(kg, priceKg) {
  const [k, p] = [box2(kg), box2(priceKg)];
  return Number.isNaN(k) || Number.isNaN(p) ? '' : rmText(money(k, p));
}

// The dialog's foot: the lines' kg and total as they will be recorded ("16.50 kg · RM 214.50"), the lines that read as
// numbers.
export function footText(lines) {
  const ok = lines.map((l) => [box2(l.kg), box2(l.priceKg)]).filter(([k, p]) => !Number.isNaN(k) && !Number.isNaN(p));
  const kg = round2(ok.reduce((s, [k]) => s + k, 0));
  const total = round2(ok.reduce((s, [k, p]) => s + money(k, p), 0));
  return `${kgText(kg, { exact: true })}${DOT}${rmText(total)}`;
}

// RM per kg for a crop's line: the buyer's usual price, else the expected price (marked), else empty.
export function prefill(crop, buyer, cropYield) {
  const own = buyer?.prices?.[crop];
  if (finite(own)) return { value: two(own), expected: false };
  const expected = cropYield?.[crop]?.priceKg;
  if (finite(expected)) return { value: two(expected), expected: true };
  return { value: '', expected: false };
}

// The one rule for a kg box, in the server's words (server/sales-math.js deliveryBody): a word, a comma or a size outside it.
const KG_WORDS = 'kg must be a number over 0 up to 10,000';

// The POST/PUT body from the dialog's boxes: { date, buyerId, invoiceNo, note, lines: [{ crop, kg, priceKg, roomId }] } (all
// text). An edit passes the sale's soldAt: its time stays while its date does. Today's date is now; another day is 12:00 at
// the farm. kg and RM per kg are sent to 2 places (round2), as the server keeps them. The server's bounds are checked here
// too (kg, RM per kg) so the server's asks are never about a value it would refuse. → the body, or
// { error, field }.
export function saleBody(v, { now, soldAt: was = null }) {
  const noon = whenMs(v.date, '12:00');
  if (Number.isNaN(noon) || farmDate(noon) !== v.date) return { error: 'Give the date', field: 'date' };
  if (!/^[1-9]\d*$/.test(String(v.buyerId ?? ''))) return { error: 'Pick a buyer', field: 'buyerId' };
  const soldAt = was !== null && v.date === farmDate(was) ? was : v.date === farmDate(now) ? now : noon;
  const lines = [];
  for (const [i, l] of (v.lines ?? []).entries()) {
    const kg = box2(l.kg);
    if (Number.isNaN(kg) || !(kg > 0 && kg <= MAX_KG)) return { error: KG_WORDS, field: `lines.${i}.kg` };
    const priceKg = box2(l.priceKg);
    if (Number.isNaN(priceKg)) return { error: 'Give RM per kg as a number', field: `lines.${i}.priceKg` };
    if (priceKg > MAX_PRICE) return { error: 'RM per kg must be 0 to 1,000', field: `lines.${i}.priceKg` };
    lines.push({ crop: l.crop, kg, priceKg, roomId: l.roomId ? Number(l.roomId) : null });
  }
  const text = (s) => (String(s ?? '').trim() || null);
  return { soldAt, buyerId: Number(v.buyerId), invoiceNo: text(v.invoiceNo), note: text(v.note), lines };
}

// The Delete confirm's title (a voided sale's dialog says it of the sale: saleTitle).
export const deleteTitle = (d) => `Delete the sale of ${dayMonth(farmDate(d.soldAt))} to ${d.buyer}?`;
// ---- Data integrity ---- the void's confirm, a voided sale's dialog and Mark unpaid.
export const voidTitle = (d) => `Void the sale of ${dayMonth(farmDate(d.soldAt))} to ${d.buyer}?`;
export const saleTitle = (d) => `The sale of ${dayMonth(farmDate(d.soldAt))} to ${d.buyer}`;
export const paidLockText = (d) => `Paid ${dayMonth(farmDate(d.paidAt))}. To change this sale, mark it unpaid first.`;
export const unpaidLead = (d) => `${shortDay(d.soldAt)}${DOT}${d.buyer}${DOT}${rmText(d.total)}, paid ${dayMonth(farmDate(d.paidAt))}`;
// The Delete confirm's lead: the total and the lines.
export const deleteLead = (d) => `${rmText(d.total)}${DOT}${d.lines.map(lineWords).join(', ')}.`;

// The myGAP 4-6 sheet's rows: Harvest's rows (sheetRows) and the sale lines together by date, a day's harvest rows first
// then its sale lines by time. A sale row: Date, Crop, Block / location (the room and run as Harvest's, or "Mixed"),
// Harvested blank, Sold, Price / kg, Total, Invoice No., Buyer.
export function sheetWithSales(records, lines) {
  const list = Array.isArray(records) ? records : [];
  const harvest = sheetRows(list).map((cells, i) => ({ date: list[i].date, kind: 0, at: 0, index: i, cells }));
  const sales = (Array.isArray(lines) ? lines : []).map((l, i) => {
    const [base] = sheetRows([{ date: l.date, roomName: l.roomName ?? '', crop: l.crop, runStartedAt: l.runStartedAt, kg: null }]);
    const where = !l.roomName ? 'Mixed' : l.runStartedAt === null || l.runStartedAt === undefined ? l.roomName : base[2];
    const cells = [base[0], base[1], where, '', sheet2(l.kg), sheet2(l.priceKg), sheet2(l.total), l.invoiceNo ?? '', l.buyer];
    return { date: l.date, kind: 1, at: l.soldAt, index: i, cells };
  });
  return [...harvest, ...sales]
    .sort((a, b) => a.date.localeCompare(b.date) || a.kind - b.kind || a.at - b.at || a.index - b.index)
    .map((r) => r.cells);
}

// The sheet's Total row: harvested kg, sold kg and the RM total ('' when the sales could not be read: lines null).
export function sheetTotals(farm, lines) {
  const harvested = finite(farm?.totals?.kg) ? sheet2(farm.totals.kg) : '';
  if (!Array.isArray(lines)) return { harvested, sold: '', total: '' };
  const sold = lines.reduce((s, l) => s + l.kg, 0);
  const total = lines.reduce((s, l) => s + l.total, 0);
  return { harvested, sold: sheet2(round2(sold)), total: sheet2(round2(total)) };
}

// ---- Data integrity ---- (spec 2026-11-12-data-integrity-design.md 6.2 and 11) the Unsold card: a row per crop with kg left,
// "9.0 kg still to sell · about RM 162.00" and "166.0 kg past its keeping days since 6 Nov" (the warning), past: its kg (the
// Record not sold's fill).
export function unsoldRows(sales) {
  return (sales?.unsold?.crops ?? []).map((c) => ({
    crop: c.crop, name: cropShortName(c.crop),
    fresh: c.fresh > 0 ? `${kgText(c.fresh)} still to sell${c.value > 0 ? `${DOT}about ${rmText(c.value)}` : ''}` : '',
    past: c.past > 0 ? `${kgText(c.past)} past its keeping days${c.pastSince ? ` since ${dayMonth(c.pastSince)}` : ''}` : '',
    pastKg: c.past,
  }));
}
// A Not sold record's row: day, "12.00 kg of Grey oyster", why, who; voided and edited as a delivery's.
const REASON_WORDS = { spoiled: 'Spoiled', rejected: 'Rejected by the buyer', sample: 'Sample', staff: 'Eaten by staff', dried: 'Dried', given: 'Given away' };
export const notSoldRow = (r) => ({
  day: shortDay(r.at), what: `${kgText(r.kg, { exact: true })} of ${cropShortName(r.crop)}`,
  why: [REASON_WORDS[r.reason] ?? r.reason, r.buyer ? `by ${r.buyer}` : '', r.roomName ?? ''].filter(Boolean).join(DOT),
  who: r.worker ?? '', voided: voidLine(r.voided), edited: (r.edits ?? 0) > 0,
});
