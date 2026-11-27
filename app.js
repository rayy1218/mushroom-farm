// The shell: hash router, and mounting pages into <main id="view">.
// A page is { mount(container, params) → unmount() }.

import { parseRoute, isCanonical, canonicalHash, businessTabOf, businessStrip, workerHash, OWNER_ONLY_NOTE } from './route.js';
import { businessTabs } from './business-tabs.js'; // ---- Business ----
import * as detail from './room-detail.js';
import * as simulation from './simulation-page.js';
import * as suggest from './suggest-page.js';
import * as settings from './settings-page.js';
import * as overview from './overview.js';
import * as today from './today-page.js';
import * as calendar from './calendar-page.js';
import * as harvest from './harvest-page.js';
import * as sales from './sales-page.js';
import * as costs from './costs-page.js'; // ---- Costs ----
import * as runs from './runs-page.js'; // ---- Runs ----
import * as summary from './business-page.js'; // ---- Summary ----
import * as economics from './economics-page.js'; // ---- Economics ----
import * as changes from './changes-page.js'; // ---- Data integrity ----
import * as taskSheet from './task-sheet.js';
import * as batches from './batches-page.js';
import * as batchSheet from './batches-sheet.js';
import * as inventory from './inventory-page.js'; // ---- Inventory ----
import * as inventoryItem from './inventory-item.js';
import * as inventoryCount from './inventory-count.js';
import * as inventorySheet from './inventory-sheet.js';
import { loadBadgeState } from './overview-data.js';
import { withTitlePrefix } from './overview-math.js';
import { live } from './live.js';
import { fallbackMs, liveMark } from './live-math.js';
import { request } from './api.js';
import { me, isOwner } from './session.js'; // ---- Login ----
import { firstName, initialOf, signOutLabel, signOutFailText } from './login-math.js';
import { todayCount, todayLinkLabel, countText } from './tasks-math.js';
import './theme.js';

const view = document.getElementById('view');
const BASE_TITLE = 'Mushroom farm';
const menuLinks = {
  today: document.querySelectorAll('[data-nav="today"]'),
  calendar: document.querySelectorAll('[data-nav="calendar"]'),
  harvest: document.querySelectorAll('[data-nav="harvest"]'),
  business: document.querySelectorAll('[data-nav="business"]'),
  overview: document.querySelectorAll('[data-nav="overview"]'),
  settings: document.querySelectorAll('[data-nav="settings"]'),
};

let unmount = null;
let mounted = null; // the route on show
let shown = false;

// before: the address shown until now (a hashchange's oldURL; a page's replaceState is in it), for a page's Back.
function show(before = '') {
  if (!isCanonical(location.hash)) {
    const route = parseRoute(location.hash);
    // Tidy an empty or unknown hash without adding a history entry.
    history.replaceState(null, '', canonicalHash(route));
  }
  // ---- Login ---- a worker on a page that is not theirs: the page they may see, without a history entry
  if (!isOwner()) {
    const instead = workerHash(parseRoute(location.hash));
    if (instead) {
      history.replaceState(null, '', instead);
      showOwnerNote(true); // told once, where they land (an address typed or kept is no click they could have seen refused)
    } else showOwnerNote(false);
  }
  const route = parseRoute(location.hash);
  // Another tab of the same room: the page stays (its data, scroll and focus); only the panel changes.
  if (mounted?.name === 'detail' && route.name === 'detail' && mounted.id === route.id) {
    unmount.setTab?.(route.tab);
    if (route.tab === 'tasks') unmount.setWeek?.(route.week ?? null);
    mounted = route;
    return;
  }
  mounted = route;
  // A page that fails to clean up must not keep the next one from showing (it would stay on screen under a new address).
  try {
    unmount?.();
  } catch (err) {
    console.error('Leaving the page failed:', err);
  }
  view.replaceChildren();
  document.title = BASE_TITLE; // the page sets its own as it mounts (or once its data is read): none shows the last page's
  // ---- Business ---- the six pages under the strip of their tabs: the page mounts into its own box below it (#/business is
  // the Summary tab itself: no memory of the last tab, spec 2026-11-06-business-summary-design.md 2)
  const tab = businessTabOf(route);
  // the look the four modules share (styles.css's .bz- block: card titles, head buttons) on every business page but a sheet
  view.classList.toggle('bz-view', Boolean(tab) && !/Sheet$/.test(route.name));
  let page = view;
  if (businessStrip(route) && isOwner()) { // ---- Login ---- a worker's Inventory has no Business tabs
    page = document.createElement('div');
    page.className = 'bz-page';
    view.append(businessTabs(businessStrip(route)), page);
  }
  // ---- end Business ----
  unmount = route.name === 'simulation' ? simulation.mount(view, { id: route.id, runId: route.runId })
    : route.name === 'suggest' ? suggest.mount(view, { id: route.id })
    : route.name === 'detail' ? detail.mount(view, { id: route.id, tab: route.tab, week: route.week ?? null })
    : route.name === 'settings' ? settings.mount(view, {})
    : route.name === 'today' ? today.mount(view, {})
    : route.name === 'calendar' ? calendar.mount(view, { room: route.room, day: route.day })
    : route.name === 'harvest' ? harvest.mount(view, { days: route.days })
    : route.name === 'sheet' ? harvest.mountSheet(view, { days: route.days })
    : route.name === 'sales' ? sales.mount(page, { days: route.days })
    : route.name === 'costs' ? costs.mount(page, { month: route.month })
    : route.name === 'runs' ? runs.mount(page, { crop: route.crop }) // ---- Runs ----
    : route.name === 'run' ? runs.mountRun(view, { id: route.id })
    : route.name === 'summary' ? summary.mount(page, {}) // ---- Summary ----
    : route.name === 'economics' ? economics.mount(page, { room: route.room, crop: route.crop }) // ---- Economics ----
    : route.name === 'changes' ? changes.mount(view, { days: route.days, kind: route.kind, by: route.by, id: route.id }) // ---- Data integrity ----
    : route.name === 'taskSheet' ? taskSheet.mountSheet(view, { roomId: route.id, month: route.month, from: parseRoute(before) })
    : route.name === 'batches' ? batches.mount(page, { run: route.run })
    : route.name === 'batch' ? batches.mountBatch(view, { id: route.id })
    : route.name === 'batchSheet' ? batchSheet.mountSheet(view, { from: route.from, to: route.to })
    : route.name === 'inventory' ? inventory.mount(page, {})
    : route.name === 'inventoryItem' ? inventoryItem.mount(view, { id: route.id })
    : route.name === 'inventoryCount' ? inventoryCount.mount(view, {})
    : route.name === 'inventorySheet' ? inventorySheet.mount(view, { days: route.days })
    : overview.mount(view, {});
  // The Rooms entry stays current on a room's page and its tasks sheet; Harvest on its myGAP sheet; Business on every business page,
  // as "true" (the section it is in; the strip's tab is the page itself, "page").
  const section = route.name === 'sheet' ? 'harvest' : ['settings', 'overview', 'today', 'calendar', 'harvest'].includes(route.name) ? route.name : null;
  const current = tab ? 'business' : section; // ---- Business ----
  for (const [name, links] of Object.entries(menuLinks)) {
    for (const a of links) {
      if (name === current) a.setAttribute('aria-current', name === 'business' ? 'true' : 'page');
      else a.removeAttribute('aria-current');
    }
  }
  // After a navigation (not the first paint) move focus to the new page's heading.
  if (shown) view.querySelector('h1')?.focus({ preventScroll: true });
  else shown = true;
  window.scrollTo(0, 0);
}

// The theme button: web/theme.js (boot.js wires it as the page starts, the sign-in view's too).

// "Skip to content" must not change the hash (the router would redirect to the list).
document.querySelector('[data-skip]').addEventListener('click', (e) => {
  e.preventDefault();
  view.focus();
});

// The alarm badge on the Overview entry and "(2) " in front of the page title: the number of active, unacknowledged
// alarms, asked every 30 s (every minute while the live stream is up, which also pushes the number) and again when the page
// changes, so an Acknowledge shows at once.
const BADGE_MS = 30_000;
const titleNode = document.querySelector('title');
let badge = 0;
let badgeTier = null; // the worst level among those alarms: the alarm button's colour (amber for Warning only, red from Serious)

function showBadge() {
  for (const el of document.querySelectorAll('[data-badge]')) el.textContent = String(badge);
  for (const el of document.querySelectorAll('[data-alarm-button]')) {
    el.hidden = badge === 0; // only while there are alarms to see
    if (badge > 0 && badgeTier) el.dataset.level = badgeTier; else delete el.dataset.level;
    el.setAttribute('aria-label', `${badge} ${badge === 1 ? 'alarm' : 'alarms'}: open the Overview`);
  }
  const next = withTitlePrefix(document.title, badge);
  if (next !== document.title) document.title = next; // pages set their own title: the observer below puts the prefix back
}

let badgeSeq = 0;

async function refreshBadge() {
  const mine = ++badgeSeq;
  const state = await loadBadgeState();
  if (mine !== badgeSeq) return; // a newer request was sent meanwhile: its answer wins
  if (state === null) return; // the server did not answer: keep the last number
  badge = state.count;
  badgeTier = state.level;
  showBadge();
}

new MutationObserver(showBadge).observe(titleNode, { childList: true });

function scheduleBadge() {
  setTimeout(() => {
    refreshBadge();
    refreshToday();
    scheduleBadge();
  }, fallbackMs(BADGE_MS, live.connected()));
}
scheduleBadge();
live.on('alarms', (data) => {
  badgeSeq++; // a read still on its way is older than this
  badge = Number.isInteger(data.count) ? data.count : badge;
  showBadge();
  refreshBadge(); // the push tells the number only; the level comes from the list
});

// The Today link's count (spec 2026-10-30-tasks-design.md 7.2): the stage and upkeep tasks due today in every room, asked
// with the alarm badge and pushed by the live stream's tasks event; hidden at 0, and on a farm app without tasks (404).
let todayDue = 0;
let todaySeq = 0;

function showToday() {
  for (const el of document.querySelectorAll('[data-today-count]')) {
    el.textContent = countText(todayDue);
    el.hidden = todayDue === 0;
  }
  for (const a of menuLinks.today) a.setAttribute('aria-label', todayLinkLabel(todayDue));
}

async function refreshToday() {
  const mine = ++todaySeq;
  let count;
  try {
    count = todayCount(await request('GET', '/api/tasks/today'));
  } catch (err) {
    count = err.status === 404 ? 0 : null;
  }
  if (mine !== todaySeq || count === null) return; // a newer answer wins; no answer keeps the last number
  todayDue = count;
  showToday();
}

live.on('tasks', (data) => {
  todaySeq++; // a read still on its way is older than this
  if (Number.isInteger(data.due)) todayDue = data.due;
  showToday();
});
// The Today page's own read tells its count (the top bar skips its own read when the route changes to Today; its timer
// and the stream coming back still ask).
window.addEventListener('farm:today-count', (event) => {
  todaySeq++;
  if (Number.isInteger(event.detail)) todayDue = event.detail;
  showToday();
});

// The Live mark in the top bar: words, with a dot that is only a help.
const liveMarks = document.querySelectorAll('[data-live]');
function showLive(connected) {
  const { text, title, live: on } = liveMark(connected);
  for (const el of liveMarks) {
    const word = el.querySelector('[data-live-text]');
    if (word.textContent !== text) word.textContent = text; // the mark is a live region: write only a change, so it is said once
    el.title = title;
    el.dataset.live = on ? 'on' : 'off';
  }
}
showLive(live.connected());
live.onStatus((up) => {
  showLive(up);
  if (up) { refreshBadge(); refreshToday(); } // events were missed while it was down
});
window.addEventListener('farm:alarms-changed', refreshBadge); // after an Acknowledge

// On the Today page the page asks for its own data; the tasks event keeps the count current.
// (a hashchange made by a script may have no oldURL)
window.addEventListener('hashchange', (e) => { show(e.oldURL ? new URL(e.oldURL).hash : ''); refreshBadge(); if (mounted?.name !== 'today') refreshToday(); });
// ---- Login ---- the name signed in and Sign out; a worker's Business link is their Inventory, with a box for its icon
// (spec 2026-11-06-login-design.md 5, 6)
for (const el of document.querySelectorAll('[data-me-name]')) el.textContent = me()?.name ?? '';
for (const el of document.querySelectorAll('[data-me-first]')) el.textContent = firstName(me()?.name);
for (const el of document.querySelectorAll('[data-me-initial]')) el.textContent = initialOf(me()?.name);
const INVENTORY_ICON = '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>';
if (!isOwner()) {
  for (const a of menuLinks.business) {
    a.href = '#/business/inventory';
    a.setAttribute('aria-label', 'Inventory');
    a.querySelector('span').textContent = 'Inventory';
    a.querySelector('svg').innerHTML = INVENTORY_ICON;
  }
}
// Signed out: the page starts again at the sign-in view. A 401 (the session had ended already) reloads in request() itself;
// any other failure leaves the person signed in, so a line under the top bar says it (read out: its box is a live region)
// until the next try or a minute on.
const signOutNote = document.querySelector('[data-signout-note]');
const NOTE_MS = 60_000;
let noteTimer = null;
// The worker's "That page is for the owner." goes through the same line (a polite live region); it goes at the next page, and
// only that note: a sign-out failure's line stays its minute.
let ownerNoteOn = false;
function showOwnerNote(on) {
  if (on) showSignOutNote(OWNER_ONLY_NOTE);
  else if (ownerNoteOn) showSignOutNote(null);
  ownerNoteOn = on;
}
function showSignOutNote(text) {
  clearTimeout(noteTimer);
  if (!text) return signOutNote.replaceChildren();
  const line = document.createElement('p');
  line.className = 'banner top-note-line';
  line.textContent = text;
  signOutNote.replaceChildren(line);
  noteTimer = setTimeout(() => signOutNote.replaceChildren(), NOTE_MS);
}
async function signOut() {
  showSignOutNote(null);
  try {
    await request('POST', '/api/logout');
  } catch (err) {
    showSignOutNote(signOutFailText(err.status, err.message));
    return;
  }
  history.replaceState(null, '', '#/');
  location.reload();
}
for (const b of document.querySelectorAll('[data-signout]')) {
  b.setAttribute('aria-label', signOutLabel(me()?.name));
  b.addEventListener('click', signOut);
}
show();
refreshBadge();
refreshToday();
delete document.documentElement.dataset.booting; // ---- Login ---- the top bar's links show, the role's own (index.html hides them till now)
window.farmReady = true; // the page loaded: index.html's "Couldn't load" never shows
