// The demo's page layer (demo/README.md): the farm app's own pages on a static site, with no farm app behind them.
// A classic script, loaded before boot.js. window.DEMO comes from demo-config.js:
//   { mode: 'replay', now }  the built site: every GET /api/… is answered from the recording (snap/), the clock stands at `now`
//   { mode: 'record', now }  demo/serve.js: a GET goes to the real farm app (and is recorded there), the clock stands at `now`
// In both a write (POST, PUT, DELETE) never leaves the page: it gets a 403 with READ_ONLY, which each form shows as its error.
(() => {
  const config = window.DEMO ?? { mode: 'replay', now: Date.now() };
  const base = new URL('.', document.currentScript.src); // the site's folder: the pages may live under /mushroom-farm/
  const READ_ONLY = 'This is a demo: nothing is saved';
  const NOT_RECORDED = 'Not in this demo';
  const SOURCE = 'https://github.com/rayy1218/mushroom-farm';

  // ---- The clock: the moment of the recording, so "2 min ago", today's tasks and the charts' right edge stay true.
  const Real = Date;
  class DemoDate extends Real {
    constructor(...args) {
      if (args.length === 0) super(config.now);
      else super(...args);
    }
    static now() {
      return config.now;
    }
  }
  window.Date = DemoDate;

  // ---- The requests
  const realFetch = window.fetch.bind(window);
  let inFlight = 0;
  let lastDone = performance.now();
  const misses = new Set();
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

  let indexPromise = null;
  const index = () => (indexPromise ??= realFetch(new URL('snap/index.json', base)).then((r) => r.json()));
  // The recorded answer's entry for path?query: that one; else the same path with the most query values alike (a period or
  // a date the recording's crawl did not ask for); else null.
  function pick(entries, pathname, search) {
    const exact = entries[pathname + search];
    if (exact) return exact;
    const asked = new URLSearchParams(search);
    let best = null;
    let bestScore = -1;
    for (const key of Object.keys(entries)) {
      const q = key.indexOf('?');
      if ((q < 0 ? key : key.slice(0, q)) !== pathname) continue;
      const had = new URLSearchParams(q < 0 ? '' : key.slice(q));
      let score = 0;
      for (const [name, value] of asked) if (had.get(name) === value) score += 1;
      if (score > bestScore) { best = entries[key]; bestScore = score; }
    }
    return best;
  }
  async function replay(url) {
    const { entries } = await index();
    const entry = pick(entries, url.pathname, url.search);
    if (!entry) {
      misses.add(url.pathname + url.search);
      return json(404, { error: NOT_RECORDED });
    }
    const body = await realFetch(new URL(`snap/${entry.file}`, base));
    return new Response(await body.arrayBuffer(), { status: entry.status, headers: { 'content-type': entry.type } });
  }

  const isApi = (url) => url.origin === location.origin && url.pathname.startsWith('/api/');
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    if (!isApi(url)) return realFetch(input, init);
    const method = (init.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return json(403, { error: READ_ONLY });
    inFlight += 1;
    try {
      // record: the same address under the site's folder, which demo/serve.js passes to the farm app
      if (config.mode === 'record') return await realFetch(new URL(`.${url.pathname}${url.search}`, base), { method: 'GET', signal: init.signal });
      return await replay(url);
    } finally {
      inFlight -= 1;
      lastDone = performance.now();
    }
  };

  // ---- The live stream: up, and silent (the recording does not move).
  class DemoEvents extends EventTarget {
    constructor() {
      super();
      this.readyState = 1;
      this.onopen = null;
      this.onerror = null;
      setTimeout(() => {
        if (this.readyState !== 1) return;
        this.onopen?.();
        this.dispatchEvent(new MessageEvent('hello', { data: '{}' }));
      }, 0);
    }
    close() {
      this.readyState = 2;
    }
  }
  window.EventSource = DemoEvents;

  // ---- A link to a file of the farm app (Export CSV): the recorded file, saved from the page.
  document.addEventListener('click', async (event) => {
    const link = event.target.closest?.('a[href^="/api/"]');
    if (!link) return;
    event.preventDefault();
    const res = await window.fetch(link.getAttribute('href'));
    if (!res.ok) return say(NOT_RECORDED);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = new URL(link.href).pathname.split('/').pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }, true);

  // ---- The strip above the app: what this is, in the app's own colours.
  let strip = null;
  function say(text) {
    const note = strip?.querySelector('[data-demo-note]');
    if (!note) return;
    note.textContent = text;
    setTimeout(() => { if (note.textContent === text) note.textContent = ''; }, 4000);
  }
  function addStrip() {
    const day = new Real(config.now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    strip = document.createElement('aside');
    strip.className = 'demo-strip';
    strip.setAttribute('aria-label', 'About this demo');
    const part = (tag, text, className) => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (className) el.className = className;
      return el;
    };
    const note = part('span', '', 'demo-note');
    note.setAttribute('role', 'status');
    note.dataset.demoNote = '';
    const source = part('a', 'Source on GitHub');
    source.href = SOURCE;
    source.target = '_blank';
    source.rel = 'noopener';
    strip.append(part('strong', 'Demo'), part('span', `A recording of a simulated farm on ${day}. Look at every page; nothing is saved.`, 'demo-long'),
      part('span', `Recorded ${day} · nothing is saved`, 'demo-short'), note, source);
    document.body.prepend(strip);
  }
  if (document.body) addStrip();
  else document.addEventListener('DOMContentLoaded', addStrip);

  // For demo/crawl.js and a look in the console: what is under way, and what the recording lacked.
  window.demo = {
    mode: config.mode,
    idleFor: () => (inFlight > 0 ? 0 : performance.now() - lastDone),
    misses: () => [...misses],
  };
})();
