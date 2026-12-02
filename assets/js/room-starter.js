// A pupil's starter in a live room: …/exec?page=starter&room=CODE on the Google copy (Code.gs puts
// the room's question ids in as SLOSS_QUERY.q). Joins the room with a made-up name, then sends each
// question's progress to the teacher's screen as starter.js marks it ("starter:mark" events): the
// latest answer, whether it is right, and how many wrong tries. See docs/rooms.md.
//
// Without a room in the address, or away from the Google copy, it does nothing and the starter
// works as normal. If the room can't be reached, the pupil can still do the starter.
(function () {
  'use strict';

  const query = window.SLOSS_QUERY || Object.fromEntries(new URLSearchParams(location.search));
  const code = String(query.room || '').toUpperCase().replace(/[^A-Z]/g, '');
  const main = document.querySelector('[data-bank-starter]');
  if (!code || !main) return;
  // No questions: the room has gone, and bank-starter.js has already said so
  if (!String(query.q || '').trim()) return;
  const online = !!(window.google && google.script && google.script.run);

  // The line under the title that says who the pupil is
  const bar = document.createElement('p');
  bar.className = 'room-bar';
  bar.setAttribute('aria-live', 'polite');
  main.querySelector('h1').after(bar);
  function status(html, kind) {
    bar.innerHTML = html;
    bar.classList.toggle('is-bad', kind === 'bad');
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  if (!online) {
    status('Live rooms only work on the Google copy, so your answers stay on this device.', 'bad');
    return;
  }

  // Pupils share links that point at the room, not at questions
  const share = main.querySelector('[data-bs-share]');
  if (share) share.hidden = true;

  function call(fn, ...args) {
    return new Promise((resolve, reject) => {
      google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler((e) => reject(new Error((e && e.message) || String(e))))[fn](...args);
    });
  }

  // The browser remembers this pupil's id for the room, so a reload keeps their name
  const key = 'sloss-room-pupil-' + code;
  let pupilId = null;
  try { pupilId = JSON.parse(localStorage.getItem(key)); } catch (e) { /* not kept */ }
  if (!pupilId) {
    const bytes = new Uint8Array(14);
    crypto.getRandomValues(bytes);
    pupilId = Array.from(bytes, (b) => (b % 36).toString(36)).join('');
    try { localStorage.setItem(key, JSON.stringify(pupilId)); } catch (e) { /* not kept */ }
  }

  // Each question's place on the starter (its slot) is its place in the room's list of ids
  const ids = String(query.q || '').toLowerCase().split(/[.,]/).filter(Boolean);
  const progress = new Map();   // slot -> { right, wrongs, answer, at }

  // Sending: one call at a time, oldest first. A slot waiting to go is replaced by its newer
  // state, so a burst of wrong drags in a match question becomes one call.
  const waiting = new Map();    // slot -> state to send
  let joined = false;
  let busy = false;
  let closed = false;
  let failures = 0;

  async function pump() {
    if (busy || !joined || closed || !waiting.size) return;
    busy = true;
    const [slot, state] = waiting.entries().next().value;
    waiting.delete(slot);
    try {
      await call('roomAnswer', code, pupilId, slot, state.answer, state.right, state.at, state.wrongs);
      failures = 0;
      status(named + ' Answers sent: ' + sentCount() + '.');
    } catch (e) {
      if (/no room|closed/i.test(e.message)) {
        closed = true;
        status('The room has closed, so your answers now stay on this device.', 'bad');
      } else {
        // Try again shortly, unless something newer for this slot is already waiting
        if (!waiting.has(slot)) waiting.set(slot, state);
        failures++;
        status('Could not reach your teacher (' + esc(e.message) + '). Trying again…', 'bad');
        busy = false;
        setTimeout(pump, Math.min(15000, 2000 * failures));
        return;
      }
    }
    busy = false;
    pump();
  }

  const sentSlots = new Set();
  const sentCount = () => sentSlots.size;

  document.addEventListener('starter:mark', (e) => {
    const q = e.target.closest('.q');
    const slot = q ? ids.indexOf(q.dataset.qid) : -1;
    if (slot < 0) return;
    const p = progress.get(slot) || { right: false, wrongs: 0, answer: '' };
    if (p.right) return;   // already solved; Reset on the page doesn't take that back
    if (e.detail.right) p.right = true; else p.wrongs++;
    p.answer = String(e.detail.answer || '').slice(0, 60);
    p.at = Date.now();
    progress.set(slot, p);
    sentSlots.add(slot);
    waiting.set(slot, Object.assign({}, p));
    pump();
  });

  // Rejoining (the page reloaded): the room still has this pupil's progress, so put it back on the
  // page and carry on counting from it. Anything answered since the reload, before joining
  // finished, is added on top and sent.
  function restore(saved) {
    Object.keys(saved).forEach((key) => {
      const slot = Number(key);
      const s = saved[key];
      const q = main.querySelector('.q[data-qid="' + ids[slot] + '"]');
      if (!q || !s) return;
      const now = progress.get(slot);
      const p = { right: !!s.ok, wrongs: s.w || 0, answer: s.a || '' };
      if (now) {
        p.wrongs += now.wrongs;
        p.right = p.right || now.right;
        if (now.answer) p.answer = now.answer;
        p.at = now.at;
        waiting.set(slot, Object.assign({}, p));
      }
      progress.set(slot, p);
      sentSlots.add(slot);
      if (window.SlossStarter) SlossStarter.restore(q, p);
    });
  }

  let named = '';
  status('Joining room ' + esc(code) + '…');
  (async function join(tries) {
    try {
      const r = await call('roomJoin', code, pupilId, false);
      named = 'You are <strong>' + esc(r.name) + '</strong>: your answers go to your teacher.';
      restore(r.answers || {});
      joined = true;
      status(named + (sentCount() ? ' Answers sent: ' + sentCount() + '.' : ''));
      pump();
    } catch (e) {
      if (/no room|4 letters/i.test(e.message)) {
        closed = true;
        status(esc(e.message) + ' You can still do the starter: your answers stay on this device.', 'bad');
      } else if (tries < 5) {
        status('Joining room ' + esc(code) + '… (trying again)', 'bad');
        setTimeout(() => join(tries + 1), 2000 * (tries + 1));
      } else {
        status('Could not join room ' + esc(code) + ' (' + esc(e.message) + '). Reload the page to try again.', 'bad');
      }
    }
  })(0);
})();
