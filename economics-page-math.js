// The Economics page's small decisions that need no DOM (the room's load, spec 2026-11-23 5.2, 7.3, 7.4 and 8): the lines under
// the table, Work it out's identity and state, and the refusals that need a banner. Pure, so tests/web-economics-page.test.js
// runs them for real.
//   tableLines · SIM_KEY · simBusy · simEnded · simId · needsReload

import { electricityLine, labourLine, houseLabourLines } from './economics-math.js';
import { RELOAD_TEXT } from './economics-defaults.js';

// The figure that carries Work it out's line: the room's kWh a day (the Wh a block a day row shows the out-of-date tag only).
export const SIM_KEY = 'yours.kwhRoomDay';

// Work it out's state as the view has it: queued or running (the live progress is read again), or ended.
export const simBusy = (sim) => sim?.status === 'working' || sim?.status === 'waiting';
export const simEnded = (sim) => sim?.status === 'done' || sim?.status === 'failed';
// One Work it out, told from another: its two runs start together (the view carries no run's id).
export const simId = (sim) => (sim ? sim.startedAt ?? null : null);

// The lines under the table, in the order the spec's 7.3 and 7.4 give: the electricity sum, Your container's labour, then
// one line for each house way shown. results: compare's (Your container first); values: the figures as typed; room: its name;
// source: where the electricity figures come from (economics-figures.js electricitySource), or null.
// → [{ text, warn, key }]: warn is the part of text for the warning text tone (F11: the labour line's check alone, over 5,000
// blocks a worker), else null; the sum has no line for a result with no kWh a day.
export function tableLines(results, values, room, source = null) {
  const yours = results[0];
  const out = [];
  const electricity = electricityLine(yours, values, source);
  if (electricity) out.push({ key: 'electricity', text: electricity, warn: null });
  const labour = labourLine(yours, room);
  if (labour) out.push({ key: 'labour', text: labour.text, warn: labour.tone === 'warn' ? labour.check : null });
  for (const l of houseLabourLines(results, { blocks: values['yours.blocks'] })) out.push({ key: `labour-${l.way}`, text: l.text, warn: null });
  return out;
}

// A refusal of an old page's key ("Economics has changed: reload the page."): a banner too, since a box cannot mend it.
export const needsReload = (err) => err?.message === RELOAD_TEXT;
