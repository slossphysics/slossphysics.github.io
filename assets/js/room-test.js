// The live rooms proof test (room-test.html; see docs/rooms.md). Runs only on the Google copy,
// where google.script.run reaches the functions in tools/apps-script/Rooms.gs.
//
// Teacher: Open a room gives a 4-letter code and a QR code, then the page asks Google for the
// room every 3 seconds and shows who has joined and what they answered.
// Pupil: …/exec?page=room-test&room=CODE (or type the code) joins with a made-up name; each answer
// is sent as soon as it is given. The browser remembers the pupil's id for that room, so reloading
// the page keeps their name and answers.
(function () {
  'use strict';

  const root = document.querySelector('[data-room-test]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.from(root.querySelectorAll(s));
  const query = window.SLOSS_QUERY || Object.fromEntries(new URLSearchParams(location.search));

  // The right answers, by question place (slot)
  const RIGHT = ['42', 'm/s'];
  const POLL_MS = 3000;

  function show(view) {
    $$('[data-rt-view]').forEach((v) => { v.hidden = v.dataset.rtView !== view; });
  }
  // A problem, or (calm) just news, such as the room closing
  function message(text, calm) {
    const m = $('[data-rt-msg]');
    m.classList.toggle('rt-calm', !!calm);
    m.textContent = text || '';
    m.hidden = !text;
  }
  const secs = (ms) => (ms / 1000).toFixed(1) + ' s';

  if (!(window.google && google.script && google.script.run)) {
    $('[data-rt-google]').href = SlossShare.google + '?page=room-test';
    show('off');
    return;
  }

  // Calls a function in Rooms.gs; resolves to { r: what it returned, ms: how long it took }
  function call(fn, ...args) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      google.script.run
        .withSuccessHandler((r) => resolve({ r, ms: Math.round(performance.now() - t0) }))
        .withFailureHandler((e) => reject(new Error((e && e.message) || String(e))))[fn](...args);
    });
  }

  // The browser's storage, if Google's frame allows it (the test reports whether it does)
  const store = {
    ok: (() => { try { localStorage.setItem('sloss-test', '1'); localStorage.removeItem('sloss-test'); return true; } catch (e) { return false; } })(),
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not kept */ } },
    remove(k) { try { localStorage.removeItem(k); } catch (e) { /* nothing kept */ } },
  };

  function newId() {
    const bytes = new Uint8Array(14);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
  }
  const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

  // ---------- Teacher ----------

  const TEACHER_KEY = 'sloss-room-teacher';
  let room = null;      // { code, secret, opened, seconds }
  let pollTimer = 0;

  function joinLink(code) { return SlossShare.google + '?page=room-test&room=' + code; }

  function host(r) {
    room = r;
    store.set(TEACHER_KEY, r);
    $('[data-rt-code]').textContent = r.code;
    $('[data-rt-qr]').innerHTML = SlossQR.svg(joinLink(r.code));
    $('[data-rt-link]').value = joinLink(r.code);
    $('[data-rt-rows]').textContent = '';
    show('teacher');
    poll();
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (!room) return;
    const status = $('[data-rt-status]');
    const asked = room;
    try {
      const { r, ms } = await call('roomRead', room.code, room.secret);
      if (room !== asked) return;   // closed (or another room opened) while it was asking
      drawResults(r);
      const ends = new Date(r.opened + r.seconds * 1000);
      status.textContent = 'Checked at ' + new Date().toLocaleTimeString('en-GB') + ' (took ' + secs(ms) +
        '). The room is deleted by ' + ends.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '.';
    } catch (e) {
      if (room !== asked) return;
      if (/no room/i.test(e.message)) { roomGone('The room has closed (rooms last up to 6 hours).'); return; }
      status.textContent = 'Could not check the room: ' + e.message + ' Trying again…';
    }
    if (room) pollTimer = setTimeout(poll, POLL_MS);
  }

  function cell(answer) {
    const td = document.createElement('td');
    if (!answer) { td.className = 'rt-none'; td.textContent = '–'; return td; }
    td.className = answer.ok ? 'rt-right' : 'rt-wrong';
    td.append(answer.a || '(blank)');
    const word = document.createElement('span');
    word.className = 'rt-word';
    word.textContent = answer.ok ? 'right' : 'wrong';
    td.append(' ', word);
    return td;
  }

  function drawResults(r) {
    const pupils = r.pupils.slice().sort((a, b) => a.joined - b.joined);
    const rows = $('[data-rt-rows]');
    rows.textContent = '';
    pupils.forEach((p) => {
      const tr = document.createElement('tr');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = p.name + (p.test ? ' (test)' : '');
      tr.append(name, cell(p.answers[0]), cell(p.answers[1]));
      const seen = document.createElement('td');
      seen.className = 'rt-seen';
      seen.textContent = Math.max(0, Math.round((r.now - p.seen) / 1000)) + ' s ago';
      tr.append(seen);
      rows.append(tr);
    });
    const answered = (slot) => pupils.filter((p) => p.answers[slot]).length;
    $('[data-rt-count]').textContent = pupils.length
      ? pupils.length + (pupils.length === 1 ? ' pupil' : ' pupils') + ' joined · Q1 ' + answered(0) + ' · Q2 ' + answered(1)
      : 'Nobody has joined yet';
  }

  function roomGone(text, calm) {
    clearTimeout(pollTimer);
    room = null;
    store.remove(TEACHER_KEY);
    message(text, calm);
    start();
  }

  $('[data-rt-open]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    message('');
    try { host((await call('roomOpen')).r); } catch (err) { message('Could not open a room: ' + err.message); }
    b.disabled = false;
  });

  $('[data-rt-back]').addEventListener('click', () => {
    const saved = store.get(TEACHER_KEY);
    if (saved) host(saved);
  });

  // Two taps, not confirm(): Google's frame may not allow pop-up boxes
  $('[data-rt-close]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!room) return;
    if (!b.dataset.sure) {
      b.dataset.sure = '1';
      b.textContent = 'Tap again to delete the answers';
      setTimeout(() => { delete b.dataset.sure; b.textContent = 'Close room'; }, 4000);
      return;
    }
    delete b.dataset.sure;
    b.textContent = 'Close room';
    try { await call('roomClose', room.code, room.secret); } catch (e) { /* it has gone already */ }
    roomGone('Room closed. Its answers are deleted.', true);
  });

  $('[data-rt-copy]').addEventListener('click', (e) => {
    const b = e.currentTarget;
    const input = $('[data-rt-link]');
    const done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 2000); };
    const fallback = () => { input.select(); document.execCommand('copy'); done(); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, fallback); else fallback();
  });

  // Made-up pupils, all at once: each joins, then answers Q1
  $('[data-rt-burst]').addEventListener('click', async (e) => {
    if (!room) return;
    const b = e.currentTarget;
    const n = Number($('[data-rt-burst-n]').value);
    const out = $('[data-rt-burst-out]');
    b.disabled = true;
    out.textContent = 'Sending ' + n + ' made-up pupils…';
    const t0 = performance.now();
    const results = await Promise.allSettled(Array.from({ length: n }, async (_, i) => {
      const id = 'zz' + newId();
      const join = await call('roomJoin', room.code, id, true);
      const answer = String(40 + (i % 5));
      const sent = await call('roomAnswer', room.code, id, 0, answer, answer === RIGHT[0], Date.now());
      return join.ms + sent.ms;
    }));
    const ok = results.filter((x) => x.status === 'fulfilled').map((x) => x.value).sort((x, y) => x - y);
    const failed = results.filter((x) => x.status === 'rejected');
    let text = ok.length + ' of ' + n + ' joined and answered in ' + secs(performance.now() - t0) + '.';
    if (ok.length) text += ' Each took ' + secs(ok[0]) + ' to ' + secs(ok[ok.length - 1]) + ' (middle ' + secs(ok[Math.floor(ok.length / 2)]) + ').';
    if (failed.length) text += ' ' + failed.length + ' failed: ' + failed[0].reason.message;
    out.textContent = text;
    b.disabled = false;
    poll();
  });

  // ---------- Pupil ----------

  let code = '';
  let pupilId = '';

  async function join(c) {
    code = cleanCode(c);
    if (code.length !== 4) { message('Room codes are 4 letters.'); start(); return; }
    const key = 'sloss-room-pupil-' + code;
    pupilId = store.get(key) || newId();
    store.set(key, pupilId);
    message('');
    $('[data-rt-wait]').textContent = 'Joining room ' + code + '…';
    show('wait');
    try {
      const { r, ms } = await call('roomJoin', code, pupilId, false);
      $('[data-rt-name]').textContent = r.name;
      $('[data-rt-room]').textContent = code;
      // Rejoining: show the answers already sent
      if (r.answers[0]) { $('[data-rt-q="0"] [data-rt-answer]').value = r.answers[0].a; sent(0, null); }
      if (r.answers[1]) { pick(r.answers[1].a); sent(1, null); }
      $('[data-rt-device]').textContent = 'Joined in ' + secs(ms) + '. ' +
        (store.ok ? 'This device remembers you if the page reloads.' : 'This device can\'t remember you: if the page reloads you join again with a new name.');
      show('pupil');
    } catch (e) {
      message(e.message);
      start();
    }
  }

  function sent(slot, ms, error) {
    const p = $('[data-rt-q="' + slot + '"] [data-rt-sent]');
    p.classList.toggle('rt-error', !!error);
    p.textContent = error ? 'Not sent: ' + error + ' Try again.' : ms == null ? 'Sent.' : 'Sent (took ' + secs(ms) + ').';
  }

  // One call at a time, in the order the pupil answered, so a quick change of mind can't arrive
  // before the answer it replaces (Rooms.gs relies on this)
  let queue = Promise.resolve();
  function send(slot, answer) {
    const p = $('[data-rt-q="' + slot + '"] [data-rt-sent]');
    p.classList.remove('rt-error');
    p.textContent = 'Sending…';
    const at = Date.now();
    const right = answer.trim().replace(/\s+/g, '').toLowerCase() === RIGHT[slot].toLowerCase();
    queue = queue.then(async () => {
      try {
        const { ms } = await call('roomAnswer', code, pupilId, slot, answer.trim(), right, at);
        sent(slot, ms);
      } catch (e) {
        sent(slot, null, e.message);
      }
    });
  }

  function pick(text) {
    $$('[data-rt-option]').forEach((o) => o.setAttribute('aria-pressed', String(o.textContent === text)));
  }

  $('[data-rt-send]').addEventListener('click', () => {
    const input = $('[data-rt-q="0"] [data-rt-answer]');
    if (input.value.trim()) send(0, input.value);
  });
  $('[data-rt-q="0"] [data-rt-answer]').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('[data-rt-send]').click();
  });
  $$('[data-rt-option]').forEach((o) => o.addEventListener('click', () => {
    pick(o.textContent);
    send(1, o.textContent);
  }));

  $('[data-rt-join-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    join($('[data-rt-code-input]').value);
  });
  $('[data-rt-code-input]').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });

  // ---------- Start ----------

  function start() {
    const saved = store.get(TEACHER_KEY);
    const back = $('[data-rt-back]');
    back.hidden = !(saved && Date.now() - saved.opened < saved.seconds * 1000);
    if (!back.hidden) back.textContent = 'Back to room ' + saved.code;
    show('start');
  }

  if (query.room) join(query.room); else start();
})();
