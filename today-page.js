// The farm's Today page, #/today (spec 2026-10-30-tasks-design.md 7.2): who is doing the rounds (a name from Settings, kept
// in this browser), every room in the Overview's order with its open stage tasks by slot and its overdue upkeep, Done and
// Skip in place, the closed ones folded under "6 done", and a line per room with open long-term tasks to its Tasks tab. The
// page asks for its data on the tasks events, when the stream comes back, and on a timer (30 s; 60 s while the stream is
// up: the day turns over at midnight without an event).

import { request, OFFLINE, OUTDATED, routeMissing } from './api.js';
import { roomHash } from './route.js';
import { live } from './live.js';
import { fallbackMs, createThrottle } from './live-math.js';
import { slotGroups, upkeepRows, nowDue, dayTitle, tasksDueWords, longtermWords, todayCount, undoSubject, todayDailyRows } from './tasks-math.js';
import { createTaskActions, errorText } from './task-dialogs.js';
import { createUndoLine } from './task-grid-math.js';
import { el, button, taskRow, slotPart, keepFocus } from './task-list.js';
import { DOT } from './text-math.js';
import { cropLine } from './room-card-math.js';
import { picture, emptyPicture } from './pictures.js';
// ---- Batches ---- (contract 2026-11-05): the Blocks waiting card
import { todayWaiting } from './batches-page.js';
import { isOwner } from './session.js'; // ---- Login ----
// ---- end Batches ----

const REFRESH_MS = 30_000;
const COMMAND_TIMEOUT = 15000;

const TEMPLATE = `
  <div class="page-head">
    <div class="page-titles">
      <h1 class="page-title" tabindex="-1">Today</h1>
      <p class="page-sub" data-sub>Loading…</p>
    </div>
  </div>
  <div class="banner" role="alert" hidden>
    <span data-banner-text></span>
    <button type="button" data-retry>Retry</button>
  </div>
  <p class="meta warn tk-error" data-error role="alert" hidden></p>
  <p class="muted tg-done-line td-done-line" role="status" aria-live="polite" data-done-line></p>
  <div class="td-rooms" data-rooms></div>
  <section class="card td-long" data-long hidden>
    <h2>Long-term</h2>
    <ul class="td-long-list" data-long-list></ul>
  </section>`;

let mountSeq = 0; // every mount gets a token; an answer that finds the token changed is dropped

export function mount(container) {
  const me = ++mountSeq;
  const alive = () => me === mountSeq;
  container.innerHTML = TEMPLATE;
  const q = (sel) => container.querySelector(sel);
  const els = {
    sub: q('[data-sub]'), banner: q('.banner'), bannerText: q('[data-banner-text]'), error: q('[data-error]'), doneLine: q('[data-done-line]'), rooms: q('[data-rooms]'),
    long: q('[data-long]'), longList: q('[data-long-list]'),
  };
  document.title = 'Today · Mushroom farm';

  let view = null; // GET /api/tasks/today
  let seq = 0;
  let timer = null;
  let outdated = false; // a farm app from before the tasks: no timer
  let painted = ''; // what the rooms show: a refresh with nothing new leaves them (and their focus and clicks) alone
  const openFolds = new Set();

  // A change repaints the rooms even when the next answer reads the same: the row tapped holds its buttons until then. It
  // asks through the same throttle as the tasks events, which the server sends for the same change.
  // After a Done or Skip of a daily task that the server took (it answered with the closed row; a 409's is null): the task grid's
  // Undo line, "Change the footbath at the door in Container 1 done by Sara · Undo", for the server's minute. Upkeep and
  // long-term rows cannot be undone (the server refuses them), so they show none.
  let undoAt = null; // the row the line is about: the focus goes to its Done button once it is open again
  const undoLine = createUndoLine({ onChange: (shown) => showUndo(shown) });
  function showUndo(shown) {
    if (!shown) { els.doneLine.replaceChildren(); return; }
    const b = button('Undo', 'tk-quiet tg-undo');
    b.addEventListener('click', () => undo(shown.id));
    els.doneLine.replaceChildren(shown.text, DOT, b);
  }
  async function undo(id) {
    undoLine.hide();
    undoAt = id;
    try {
      await request('POST', `/api/tasks/${id}/undo`, undefined, COMMAND_TIMEOUT);
      if (alive()) els.error.hidden = true;
    } catch (err) {
      if (!alive()) return;
      els.error.textContent = errorText(err); // too late, or done meanwhile: the page as it is now
      els.error.hidden = false;
    }
    if (alive()) { painted = ''; load(); }
  }
  const actions = createTaskActions({
    onChanged: (row) => {
      if (!alive()) return;
      if (row?.kind === 'daily' && row.id != null) {
        const room = view?.rooms.find((r) => r.id === row.roomId);
        undoLine.expect(row.id, undoSubject(row, room?.name ?? ''));
        undoLine.sent(row.id);
      }
      els.error.hidden = true;
      painted = '';
      reload.call();
    },
    onError: (text) => { if (alive()) { els.error.textContent = text; els.error.hidden = false; } },
  });

  // A room: its name (to its Tasks tab), its open stage tasks by slot (the closed ones folded) and its upkeep due.
  function roomPart(r) {
    const card = el('section', 'card td-room');
    const head = el('div', 'td-room-head');
    const title = el('h2');
    const link = el('a', '', r.name);
    link.href = roomHash(r.id, 'tasks');
    title.append(link);
    const due = r.counts?.due ?? 0;
    // the room's crop and stage under its name, with the crop's picture (spec 2026-11-03-pictures-design.md 3)
    const crop = cropLine(r.crop);
    const named = el('div', 'td-room-title');
    const words = el('div', 'td-room-words');
    words.append(title, el('p', 'td-room-crop', crop.text));
    named.append(crop.crop ? picture('crop', crop.crop, { size: 32 }) : emptyPicture(32), words);
    head.append(named, el('p', 'td-room-count', due > 0 ? `${due} to do` : 'All done'));
    card.append(head);
    const groups = slotGroups(r.today);
    for (const g of groups) card.append(slotPart(g, actions, { openFolds, foldKey: `${r.id}:${g.slot}`, crop: crop.crop, room: r.name }));
    const up = upkeepRows(r.upkeepDue, view.date);
    if (up.length) {
      const part = el('div', 'tk-slot');
      const list = el('ul', 'tk-list');
      list.append(...up.map(({ row, due }) => taskRow(row, actions, { due: nowDue(due), crop: crop.crop, room: r.name })));
      part.append(el('h3', 'tk-slot-title', 'Upkeep'), list);
      card.append(part);
    }
    if (!groups.some((g) => g.open.length) && up.length === 0) card.append(el('p', 'none', groups.length ? 'All done for today.' : 'Nothing due today.'));
    return card;
  }

  function paint() {
    const key = JSON.stringify(view);
    if (key === painted) return;
    painted = key;
    undoLine.rows(todayDailyRows(view)); // the line shows once the reply has the row closed, and goes when it opened again
    keepFocus(container, () => {
      els.sub.textContent = `${dayTitle(view.date)}${DOT}${tasksDueWords(todayCount(view) ?? 0)}`;
      els.rooms.replaceChildren(...(view.rooms.length ? view.rooms.map(roomPart) : [el('p', 'none', 'No rooms yet. Add one on the Overview.')]));
      const long = view.rooms.filter((r) => r.longterm > 0);
      els.long.hidden = long.length === 0;
      els.longList.replaceChildren(...long.map((r) => {
        const li = el('li');
        const a = el('a', '', `${r.name}: ${longtermWords(r.longterm)}`);
        a.href = roomHash(r.id, 'tasks');
        li.append(a);
        return li;
      }));
    });
    if (undoAt !== null) { // an Undo was used: its button is gone, the row's Done button is where the cursor goes
      container.querySelector(`[data-focus-key="done-${undoAt}"]`)?.focus();
      undoAt = null;
    }
  }

  async function load() {
    if (!alive()) return;
    clearTimeout(timer);
    const mine = ++seq;
    try {
      const data = await request('GET', '/api/tasks/today');
      if (!alive() || mine !== seq) return;
      view = data;
      // The top bar's Today count: it leaves the asking to this page while it is shown.
      window.dispatchEvent(new CustomEvent('farm:today-count', { detail: todayCount(view) }));
      els.banner.hidden = true;
      paint();
    } catch (err) {
      if (!alive() || mine !== seq) return;
      els.bannerText.textContent = routeMissing(err) ? OUTDATED : err.status === 0 ? OFFLINE : err.message;
      els.banner.hidden = false;
      if (!view) els.sub.textContent = '';
      if (routeMissing(err)) { outdated = true; return; }
    }
    if (!alive()) return;
    clearTimeout(timer);
    timer = setTimeout(load, fallbackMs(REFRESH_MS, live.connected()));
  }

  q('[data-retry]').addEventListener('click', load);
  // Any room's tasks moved (the server sends the tasks event after every change): ask again, at most once in 2 s. The stream
  // back: ask once (events were missed). The stream gone: the short timer.
  const reload = createThrottle(() => { if (alive()) load(); });
  const offLive = [
    live.on('tasks', () => reload.call()),
    live.onStatus((up) => {
      if (up) reload.call();
      else if (!outdated) { clearTimeout(timer); timer = setTimeout(load, REFRESH_MS); }
    }),
  ];
  load();
  // ---- Batches ---- the waiting batches received 3 or more days ago, each to its batch (web/batches-page.js)
  // ---- Login ---- the batches are the owner's (Business): a worker has no Blocks waiting card
  const stopBatches = isOwner() ? todayWaiting(container) : () => {};
  // ---- end Batches ----

  return function unmount() {
    mountSeq++;
    stopBatches(); // ---- Batches ----
    undoLine.hide();
    clearTimeout(timer);
    reload.cancel();
    for (const off of offLive) off();
    actions.destroy();
    container.replaceChildren();
  };
}
