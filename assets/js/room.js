// The teacher's live room (room.html; see docs/rooms.md). Runs only on the Google copy, where
// google.script.run reaches tools/apps-script/Rooms.gs.
//
// room.html?q=id.id.id (Live room on the question bank) lists the questions; Open the room gives
// a 4-letter code and a QR code to …/exec?page=starter&room=CODE, where each pupil gets the starter
// (room-starter.js sends their progress). The page asks Google for the room every 3 seconds and
// fills in a grid: a row per pupil, a column per question. The browser remembers the open room,
// so after a reload Back to room returns to it.
(function () {
  'use strict';

  const root = document.querySelector('[data-live-room]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.from(root.querySelectorAll(s));
  const query = window.SLOSS_QUERY || Object.fromEntries(new URLSearchParams(location.search));
  const POLL_MS = 3000;
  const SAVED = 'sloss-live-room';

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  function show(view) { $$('[data-lr-view]').forEach((v) => { v.hidden = v.dataset.lrView !== view; }); }
  function message(text, calm) {
    const m = $('[data-lr-msg]');
    m.textContent = text || '';
    m.hidden = !text;
    m.classList.toggle('is-calm', !!calm);
  }

  const ids = SlossBank.parseIds(query.q).filter((id) => SlossBank.get(id) && !SlossBank.get(id).q.pageOnly);

  // Links back to the bank work on both copies
  $$('[data-lr-bank]').forEach((a) => {
    a.href = SlossShare.pageHref('question-bank.html');
    if (SlossShare.target) a.target = '_top';
  });

  if (!(window.google && google.script && google.script.run)) {
    $('[data-lr-google]').href = ids.length ? SlossShare.roomHref(ids) : SlossShare.google + '?page=room';
    show('off');
    return;
  }

  function call(fn, ...args) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      google.script.run
        .withSuccessHandler((r) => resolve({ r, ms: Math.round(performance.now() - t0) }))
        .withFailureHandler((e) => reject(new Error((e && e.message) || String(e))))[fn](...args);
    });
  }
  const store = {
    get() { try { return JSON.parse(localStorage.getItem(SAVED)); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(SAVED, JSON.stringify(v)); } catch (e) { /* not kept */ } },
    clear() { try { localStorage.removeItem(SAVED); } catch (e) { /* nothing kept */ } },
  };

  // A question as this room's pupils see it. Questions whose numbers change (vary.js) take them
  // from the room code and the question's slot, exactly as room-starter.js's page does.
  function roomQuestion(id, slot, code) {
    const tpl = document.createElement('template');
    tpl.innerHTML = SlossBank.markup([id]).html;
    const q = tpl.content.querySelector('.q');
    if (q && code && window.SlossVary) SlossVary.apply(q, SlossVary.key('room:' + code, slot, id));
    return q;
  }
  function promptOf(q, f) {
    const p = q && q.querySelector('.q-prompt');
    if (!p) return f.q.prompt;
    const c = p.cloneNode(true);
    c.querySelectorAll('.q-num, .q-tag').forEach((x) => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  }

  // A question's line in a list: its prompt, and the starter it comes from. Once the room is open
  // (code given) the prompt has the room's numbers, and a closed Answer box holds the worked answer
  // to go through on the board.
  function questionItem(id, slot, code) {
    const f = SlossBank.get(id);
    if (!f) return '<li>Question ' + esc(id) + ' (not in the bank)</li>';
    const q = code ? roomQuestion(id, slot, code) : null;
    let answer = '';
    if (q) {
      const explain = q.querySelector('.q-explain');
      const unit = q.querySelector('.answer-unit');
      if (explain) answer = explain.innerHTML;
      else if (q.dataset.answer) answer = esc(q.dataset.answer + (unit ? ' ' + unit.textContent : ''));
    }
    return '<li><span class="lr-prompt">' + esc(promptOf(q, f)) + '</span> <span class="lr-small">' +
      esc(f.page.title) + (f.q.challenge ? ' · Challenge' : '') + (f.q.vary ? (code ? ' · Numbers for this room' : ' · Numbers change when the room opens') : '') + '</span>' +
      (answer ? '<details class="lr-answer"><summary>Answer</summary><div>' + answer + '</div></details>' : '') + '</li>';
  }

  // ---------- Before the room opens ----------

  const form = $('[data-lr-join]');
  form.action = SlossShare.google;
  const codeInput = $('[data-lr-code-input]');
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  });

  function start() {
    $('[data-lr-has-questions]').hidden = !ids.length;
    $('[data-lr-no-questions]').hidden = !!ids.length;
    if (ids.length) {
      $('[data-lr-q-count]').textContent = plural(ids.length, 'question', 'questions') + ':';
      $('[data-lr-qlist]').innerHTML = ids.map((id, i) => questionItem(id, i, '')).join('');
    }
    const saved = store.get();
    const back = $('[data-lr-back]');
    back.hidden = !(saved && saved.q && Date.now() - saved.opened < saved.seconds * 1000);
    if (!back.hidden) back.textContent = 'Back to room ' + saved.code;
    show('start');
  }

  $('[data-lr-open]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    message('');
    try {
      const { r } = await call('roomOpen', ids.join('.'));
      host(r);
    } catch (err) {
      message('Could not open a room: ' + err.message);
    }
    b.disabled = false;
  });

  $('[data-lr-back]').addEventListener('click', () => {
    const saved = store.get();
    if (saved) host(saved);
  });

  // ---------- The open room ----------

  let room = null;   // { code, secret, opened, seconds, q }
  let pollTimer = 0;
  let names = true;

  function joinLink(code) { return SlossShare.google + '?page=starter&room=' + code; }

  function host(r) {
    room = r;
    store.set(r);
    message('');
    $('[data-lr-code]').textContent = r.code;
    $('[data-lr-qr]').innerHTML = SlossQR.svg(joinLink(r.code));
    $('[data-lr-link]').value = joinLink(r.code);
    $('[data-lr-qlist-room]').innerHTML = r.q.map((id, i) => questionItem(id, i, r.code)).join('');
    $('[data-lr-thead]').innerHTML = '<tr><th scope="col">Pupil</th>' +
      r.q.map((id, i) => {
        const f = SlossBank.get(id);
        return '<th scope="col" title="' + esc(f ? promptOf(roomQuestion(id, i, r.code), f) : id) + '">Q' + (i + 1) + '</th>';
      }).join('') + '<th scope="col">Right</th></tr>';
    $('[data-lr-rows]').textContent = '';
    $('[data-lr-tfoot]').textContent = '';
    show('room');
    poll();
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (!room) return;
    const asked = room;
    const status = $('[data-lr-status]');
    try {
      const { r } = await call('roomRead', asked.code, asked.secret);
      if (room !== asked) return;
      draw(r);
      const ends = new Date(r.opened + r.seconds * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      status.textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB') + '. Everything is deleted when you close the room, or at ' + ends + '.';
    } catch (e) {
      if (room !== asked) return;
      if (/no room|closed/i.test(e.message)) { gone('The room has closed (rooms last up to 6 hours).'); return; }
      status.textContent = 'Could not reach the room (' + e.message + '). Trying again…';
    }
    if (room === asked) pollTimer = setTimeout(poll, POLL_MS);
  }

  // One pupil's progress on one question, as a cell of the grid
  function cell(a) {
    if (!a) return '<td class="lr-cell is-none">–</td>';
    const said = a.a ? ' Last answer: ' + a.a : '';
    if (a.ok && !a.w) return '<td class="lr-cell is-first" title="Right first time.' + esc(said) + '">Right</td>';
    if (a.ok) return '<td class="lr-cell is-later" title="Right after ' + plural(a.w, 'wrong try', 'wrong tries') + '.' + esc(said) + '">Right <small>' + (a.w + 1) + ' tries</small></td>';
    return '<td class="lr-cell is-wrong" title="' + plural(a.w, 'wrong try', 'wrong tries') + ' so far.' + esc(said) + '">Wrong' + (a.w > 1 ? ' <small>×' + a.w + '</small>' : '') + '</td>';
  }

  function draw(r) {
    const pupils = r.pupils.slice().sort((a, b) => a.joined - b.joined);
    const n = r.q.length;
    $('[data-lr-rows]').innerHTML = pupils.map((p, i) => {
      const answers = Array.from({ length: n }, (_, s) => p.answers[s]);
      const right = answers.filter((a) => a && a.ok).length;
      return '<tr><th scope="row">' + (names ? esc(p.name) + (p.test ? ' (test)' : '') : 'Pupil ' + (i + 1)) + '</th>' +
        answers.map(cell).join('') + '<td class="lr-total">' + right + '/' + n + '</td></tr>';
    }).join('');
    // How the class did on each question
    if (pupils.length) {
      $('[data-lr-tfoot]').innerHTML = '<tr><th scope="row">Right first time</th>' +
        Array.from({ length: n }, (_, s) => {
          const tried = pupils.filter((p) => p.answers[s]).length;
          const first = pupils.filter((p) => p.answers[s] && p.answers[s].ok && !p.answers[s].w).length;
          return '<td>' + (tried ? first + '/' + tried : '–') + '</td>';
        }).join('') + '<td></td></tr>';
    }
    const done = pupils.filter((p) => Array.from({ length: n }, (_, s) => p.answers[s]).every((a) => a && a.ok)).length;
    $('[data-lr-count]').textContent = pupils.length
      ? plural(pupils.length, 'pupil', 'pupils') + ' joined · ' + done + ' finished'
      : 'Nobody has joined yet';
  }

  function gone(text, calm) {
    clearTimeout(pollTimer);
    room = null;
    store.clear();
    message(text, calm);
    start();
  }

  $('[data-lr-names]').addEventListener('click', (e) => {
    names = !names;
    e.currentTarget.setAttribute('aria-pressed', String(names));
    poll();
  });

  $('[data-lr-qr-toggle]').addEventListener('click', (e) => {
    const card = $('[data-lr-join-card]');
    card.classList.toggle('is-small');
    e.currentTarget.setAttribute('aria-pressed', String(!card.classList.contains('is-small')));
  });

  $('[data-lr-copy]').addEventListener('click', (e) => {
    const b = e.currentTarget;
    const input = $('[data-lr-link]');
    const done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 2000); };
    const fallback = () => { input.select(); document.execCommand('copy'); done(); };
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, fallback); else fallback();
  });

  // Two taps, not confirm(): Google's frame may not allow pop-up boxes
  $('[data-lr-close]').addEventListener('click', async (e) => {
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
    const closing = room;
    try { await call('roomClose', closing.code, closing.secret); } catch (err) { /* it has gone already */ }
    gone('Room closed. Its answers are deleted.', true);
  });

  start();
})();
