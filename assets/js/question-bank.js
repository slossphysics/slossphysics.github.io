// question-bank.html: the teacher's view of the bank, two ways to make a starter.
//   By topic (the default): tick topics (each starter is a topic) and choose how many questions;
//     pick() takes a mix from them, shown under "Your starter" with Pick again.
//   By question: tick each question in the full list.
// Either way Try them opens the questions as one starter (starter.html) and QR code gives pupils
// the link. The link lists the picked question ids, so everyone who opens it gets the same starter.
(function () {
  'use strict';

  const main = document.querySelector('[data-qb-list]');
  const levelBox = main.querySelector('[data-qb-levels]');
  const NAMES = { bge: 'BGE', n4: 'N4', n5: 'N5', higher: 'Higher', ah: 'AH' };
  const TYPES = { mcq: 'Multiple choice', match: 'Match or sort', input: 'Calculation', truth: 'Table' };
  const T = SlossShare.target;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  let level = null;
  let mode = 'topics';

  // Every starter in bank order, with a key ("n5/radiation-dose-rate") and its place in the bank
  const allPages = [];
  SlossBank.levels().forEach((b) => b.pages.forEach((p) => allPages.push({ key: b.level + '/' + p.slug, level: b.level, page: p })));
  const bankOrder = new Map();
  allPages.forEach((t) => t.page.questions.forEach((q) => bankOrder.set(q.id, bankOrder.size)));

  // The bank's starters for one level, grouped by unit (BGE: by organiser) in the order they appear
  function unitsOf(lvl) {
    const groups = new Map();
    allPages.filter((t) => t.level === lvl).forEach((t) => {
      const key = t.page.unit || 'Other';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    return groups;
  }

  // Keep open units open when the list is drawn again
  function openUnits(box) {
    return new Set([...box.querySelectorAll('details[open]')].map((d) => d.dataset.unit));
  }

  // Try them (the starter) or Live room (the teacher's room page on the Google copy)
  function setLink(a, ids) {
    const room = 'roomLink' in a.dataset;
    if (room) a.target = SlossShare.roomTarget;
    if (ids.length) {
      a.href = room ? SlossShare.roomHref(ids) : SlossShare.starterHref(ids);
      a.removeAttribute('aria-disabled');
    } else {
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    }
  }

  /* ---------- By topic ---------- */

  const topicBox = main.querySelector('[data-qb-topics]');
  const picked = main.querySelector('[data-qb-picked]');
  const pickedList = main.querySelector('[data-qb-picked-list]');
  const topicCount = main.querySelector('[data-qb-topic-count]');
  const howMany = main.querySelector('[data-qb-how-many]');
  const topicTry = main.querySelector('[data-qb-topic-try]');
  const topicShare = main.querySelector('[data-qb-topic-share]');
  const topicRoom = main.querySelector('[data-qb-topic-room]');
  const topics = new Set();   // ticked starter keys
  let pick = [];              // the picked question ids, in starter order

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // n questions from the ticked topics: spread evenly across them, at most one Challenge (last),
  // each topic's questions kept together in their order on the starter (usually easy to hard)
  function pickQuestions(n) {
    const chosen = allPages.filter((t) => topics.has(t.key));
    if (!chosen.length) return [];
    // Not page-only questions, and not revision extras from another unit (a half-life question at
    // the end of a speed starter): ticking a topic gives that topic's questions only
    const usable = (t) => t.page.questions.filter((q) => !q.pageOnly && !q.otherUnit);
    const challenges = shuffle(chosen.flatMap((t) => usable(t).filter((q) => q.challenge).map((q) => ({ q, t }))));
    const pools = chosen.map((t) => ({ t, qs: shuffle(usable(t).filter((q) => !q.challenge)) }));
    const total = pools.reduce((s, p) => s + p.qs.length, 0);
    // A Challenge only when there are at least 3 questions, so it isn't most of the starter
    const challenge = n >= 3 && challenges.length ? challenges[0] : null;
    const want = Math.min(n - (challenge ? 1 : 0), total);
    const take = new Map(pools.map((p) => [p.t.key, []]));
    // Round robin, starting from a random topic so a short starter doesn't always favour the first
    let i = Math.floor(Math.random() * pools.length);
    for (let got = 0; got < want; i++) {
      const p = pools[i % pools.length];
      if (p.qs.length) { take.get(p.t.key).push(p.qs.pop()); got++; }
    }
    // The Challenge's topic goes last, so the Challenge ends the starter
    const order = chosen.slice();
    if (challenge) {
      order.splice(order.indexOf(challenge.t), 1);
      order.push(challenge.t);
      take.get(challenge.t.key).push(challenge.q);
    }
    return order.flatMap((t) => take.get(t.key)
      .sort((a, b) => (!!a.challenge - !!b.challenge) || (bankOrder.get(a.id) - bankOrder.get(b.id)))
      .map((q) => q.id));
  }

  function repick() {
    pick = pickQuestions(Number(howMany.value));
    // New numbers too, for questions whose numbers change
    SlossShare.newSeed();
    drawPick();
  }

  function drawPick() {
    topicCount.textContent = topics.size ? plural(topics.size, 'topic', 'topics') + ' ticked' : 'No topics ticked';
    picked.hidden = !pick.length;
    pickedList.innerHTML = pick.map((id) => {
      const f = SlossBank.get(id);
      return '<li><span class="qb-prompt">' + esc(f.q.prompt) + '</span>' +
        '<span class="qb-meta">' + esc(f.page.title) + ' · ' + TYPES[f.q.type] + (f.q.challenge ? ' · Challenge' : '') + (f.q.vary ? ' · Numbers change' : '') + '</span></li>';
    }).join('');
    setLink(topicTry, pick);
    setLink(topicRoom, pick);
    topicShare.disabled = !pick.length;
  }

  function drawTopics() {
    const open = openUnits(topicBox);
    topicBox.innerHTML = [...unitsOf(level)].map(([unit, list]) => {
      const n = list.filter((t) => topics.has(t.key)).length;
      return '<details class="unit" data-unit="' + esc(unit) + '"' + (open.has(unit) ? ' open' : '') + '>' +
        '<summary class="unit-summary"><span class="unit-head"><h2>' + esc(unit) + '</h2></span>' +
        '<span class="unit-count">' + plural(list.length, 'topic', 'topics') + (n ? ', ' + n + ' ticked' : '') + '</span></summary>' +
        '<ul class="qb-topics">' + list.map((t) => {
          const qs = t.page.questions.filter((q) => !q.pageOnly && !q.otherUnit).length;
          return '<li><label class="qb-topic"><input type="checkbox" value="' + esc(t.key) + '"' + (topics.has(t.key) ? ' checked' : '') + '>' +
            '<span class="qb-topic-name">' + esc(t.page.title) + '</span>' +
            '<span class="qb-meta">' + esc(t.page.spec) + ' · ' + plural(qs, 'question', 'questions') + '</span></label></li>';
        }).join('') + '</ul></details>';
    }).join('');
  }

  topicBox.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    if (e.target.checked) topics.add(e.target.value); else topics.delete(e.target.value);
    const det = e.target.closest('details');
    const list = unitsOf(level).get(det.dataset.unit);
    const n = list.filter((t) => topics.has(t.key)).length;
    det.querySelector('.unit-count').textContent = plural(list.length, 'topic', 'topics') + (n ? ', ' + n + ' ticked' : '');
    repick();
  });
  howMany.addEventListener('change', repick);
  main.querySelector('[data-qb-repick]').addEventListener('click', repick);
  topicShare.addEventListener('click', () => SlossShare.open(pick));

  /* ---------- By question ---------- */

  const units = main.querySelector('[data-qb-units]');
  const count = main.querySelector('[data-qb-count]');
  const tryLink = main.querySelector('[data-qb-try]');
  const shareBtn = main.querySelector('[data-qb-share]');
  const roomLink = main.querySelector('[data-qb-room]');
  const ticked = new Set();

  // The ticked questions in the bank's order (starter by starter), not the order they were ticked
  const inOrder = () => [...ticked].sort((a, b) => bankOrder.get(a) - bankOrder.get(b));

  function update() {
    count.textContent = ticked.size ? ticked.size + ' ticked' : 'None ticked';
    const order = inOrder();
    setLink(tryLink, order);
    setLink(roomLink, order);
    shareBtn.disabled = !order.length;
    // A starter's "Tick all" box is ticked when all its questions are, and half-ticked for some
    units.querySelectorAll('[data-qb-all]').forEach((all) => {
      const boxes = [...all.closest('.qb-page').querySelectorAll('.qb-questions input:not(:disabled)')];
      const n = boxes.filter((c) => c.checked).length;
      all.checked = n > 0 && n === boxes.length;
      all.indeterminate = n > 0 && n < boxes.length;
    });
  }

  function drawQuestions() {
    const open = openUnits(units);
    units.innerHTML = [...unitsOf(level)].map(([unit, list]) => {
      const n = list.reduce((s, t) => s + t.page.questions.length, 0);
      return '<details class="unit" data-unit="' + esc(unit) + '"' + (open.has(unit) ? ' open' : '') + '>' +
        '<summary class="unit-summary"><span class="unit-head"><h2>' + esc(unit) + '</h2></span>' +
        '<span class="unit-count">' + plural(list.length, 'starter', 'starters') + ', ' + n + ' questions</span></summary>' +
        list.map(({ page: p }) => {
          const usable = p.questions.filter((q) => !q.pageOnly).map((q) => q.id);
          // A starter with a page-only question is tried on its own page, where that question works
          const href = usable.length < p.questions.length
            ? SlossShare.pageHref(level + '/starters/' + p.slug + '.html')
            : SlossShare.starterHref(usable);
          return '<section class="qb-page"><div class="qb-page-head"><h3>' + esc(p.title) + '</h3>' +
            '<a class="qb-page-try" href="' + esc(href) + '"' + T + '>Try this starter</a></div>' +
            '<p class="qb-spec">' + esc(p.spec) + '</p>' +
            '<label class="qb-all"><input type="checkbox" data-qb-all> Tick all</label>' +
            '<ol class="qb-questions">' +
            p.questions.map((q) => '<li><label class="qb-q' + (q.pageOnly ? ' is-page-only' : '') + '">' +
              '<input type="checkbox" value="' + q.id + '"' + (ticked.has(q.id) ? ' checked' : '') + (q.pageOnly ? ' disabled' : '') + '>' +
              '<span class="qb-prompt">' + esc(q.prompt) + '</span>' +
              '<span class="qb-meta">' + TYPES[q.type] + (q.challenge ? ' · Challenge' : '') + (q.vary ? ' · Numbers change' : '') + (q.section ? ' · ' + esc(q.section) : '') +
              (q.pageOnly ? ' · Only works on its own starter'
                : ' · <a href="' + esc(SlossShare.starterHref([q.id])) + '"' + T + '>' + q.id + '</a>') +
              '</span></label></li>').join('') +
            '</ol></section>';
        }).join('') +
        '</details>';
    }).join('');
    update();
  }

  units.addEventListener('change', (e) => {
    const box = e.target;
    if (box.type !== 'checkbox') return;
    if (box.hasAttribute('data-qb-all')) {
      box.closest('.qb-page').querySelectorAll('.qb-questions input:not(:disabled)').forEach((c) => {
        c.checked = box.checked;
        if (box.checked) ticked.add(c.value); else ticked.delete(c.value);
      });
    } else if (box.checked) {
      ticked.add(box.value);
    } else {
      ticked.delete(box.value);
    }
    update();
  });
  main.querySelector('[data-qb-clear]').addEventListener('click', () => {
    ticked.clear();
    units.querySelectorAll('input:checked').forEach((c) => { c.checked = false; });
    update();
  });
  shareBtn.addEventListener('click', () => SlossShare.open(inOrder()));

  /* ---------- Level and mode ---------- */

  function draw() {
    main.querySelector('[data-qb-by-topic]').hidden = mode !== 'topics';
    main.querySelector('[data-qb-by-question]').hidden = mode !== 'questions';
    main.querySelectorAll('[data-qb-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.qbMode === mode)));
    levelBox.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
    main.dataset.level = level;
    if (mode === 'topics') drawTopics(); else drawQuestions();
  }

  SlossBank.levels().forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tool';
    btn.dataset.level = b.level;
    btn.innerHTML = NAMES[b.level] + ' <span class="qb-n">' + b.pages.length + '</span>';
    btn.setAttribute('aria-label', NAMES[b.level] + ', ' + b.pages.length + ' topics');
    btn.addEventListener('click', () => { level = b.level; draw(); });
    levelBox.append(btn);
  });
  main.querySelectorAll('[data-qb-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.qbMode; draw(); }));

  const levels = SlossBank.levels();
  if (levels.length) {
    level = (levels.find((b) => b.level === 'n5') || levels[0]).level;
    draw();
    drawPick();
  }
})();
