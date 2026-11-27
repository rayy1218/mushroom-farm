// The days an electricity or water bill covers when nobody says (data-integrity spec 16, question 13: a bill counts for the
// month it covers). Pure, no imports: server/costs.js and the Costs dialog (web/costs-math.js) both use it.
// A bill dated the 1st to the 15th covers the whole month before; dated the 16th on, its own month.
// → { from, to } 'YYYY-MM-DD', or null for a date not whole.
export function billPeriod(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const first = d <= 15 ? Date.UTC(y, m - 2, 1) : Date.UTC(y, m - 1, 1); // the month's first day
  const start = new Date(first);
  const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  return { from: start.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}
