// question-bank.html: the list of every question in the bank, or (with ?q=id.id.id) a starter made
// from those questions. Loaded after bank.js and before starter.js, so a starter's questions are on
// the page before starter.js sets them up.
(function () {
  'use strict';

  const ids = SlossBank.parseIds(new URLSearchParams(location.search).get('q'));
  if (ids.length) showStarter(ids); else showList();

  function showStarter(ids) {
    const main = document.querySelector('[data-qb-starter]');
    main.hidden = false;
    const first = SlossBank.get(ids[0]);
    if (first) main.dataset.level = first.level;

    // Questions from more than one starter get a heading each, and a check-up at the end
    const pages = new Set(ids.map((id) => SlossBank.get(id)).filter(Boolean).map((f) => f.page));
    const box = main.querySelector('[data-qb-questions]');
    const missing = SlossBank.render(box, ids, { sections: pages.size > 1 });
    if (pages.size === 1) {
      const page = [...pages][0];
      main.querySelector('h1').textContent = page.title;
      document.title = page.title + ' · Sloss Physics';
    } else if (pages.size > 1) {
      box.insertAdjacentHTML('beforeend',
        '<section class="topic-check" data-topic-check aria-live="polite"><h2>Your topic check-up</h2>' +
        '<p>This fills in as you answer.</p><ul class="topic-list"></ul></section>');
    }
    if (missing.length) {
      const note = main.querySelector('[data-qb-missing]');
      note.hidden = false;
      note.textContent = (missing.length === 1 ? '1 question' : missing.length + ' questions') +
        ' in this link could not be found or only work on their own starter, so ' + (missing.length === 1 ? 'it is' : 'they are') + ' left out.';
    }
  }

  function showList() {
    const main = document.querySelector('[data-qb-list]');
    main.hidden = false;
    const levelBox = main.querySelector('[data-qb-levels]');
    const units = main.querySelector('[data-qb-units]');
    const count = main.querySelector('[data-qb-count]');
    const tryLink = main.querySelector('[data-qb-try]');
    const ticked = new Set();
    const NAMES = { bge: 'BGE', n4: 'N4', n5: 'N5', higher: 'Higher', ah: 'AH' };
    const TYPES = { mcq: 'Multiple choice', match: 'Match or sort', input: 'Calculation', truth: 'Table' };

    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function update() {
      count.textContent = ticked.size ? ticked.size + ' ticked' : 'None ticked';
      // Keep the bank's order (starter by starter) rather than the order they were ticked
      const order = [];
      SlossBank.levels().forEach((b) => b.pages.forEach((p) => p.questions.forEach((q) => {
        if (ticked.has(q.id)) order.push(q.id);
      })));
      if (order.length) {
        tryLink.href = '?q=' + order.join('.');
        tryLink.removeAttribute('aria-disabled');
      } else {
        tryLink.removeAttribute('href');
        tryLink.setAttribute('aria-disabled', 'true');
      }
    }

    function showLevel(level) {
      levelBox.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
      main.dataset.level = level;
      const bank = SlossBank.levels().find((b) => b.level === level);
      // Group the starters by unit (BGE: by organiser), in the order they first appear
      const groups = new Map();
      bank.pages.forEach((p) => {
        const key = p.unit || 'Other';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(p);
      });
      units.innerHTML = [...groups].map(([unit, pages]) => {
        const n = pages.reduce((s, p) => s + p.questions.length, 0);
        return '<details class="unit"><summary class="unit-summary"><span class="unit-head"><h2>' + esc(unit) + '</h2></span>' +
          '<span class="unit-count">' + pages.length + (pages.length === 1 ? ' starter, ' : ' starters, ') + n + ' questions</span></summary>' +
          pages.map((p) => '<section class="qb-page"><div class="qb-page-head"><h3>' + esc(p.title) + '</h3>' +
            '<a class="qb-page-try" href="' + (p.questions.some((q) => q.pageOnly) ? level + '/starters/' + p.slug + '.html' : '?q=' + p.questions.map((q) => q.id).join('.')) + '">Try this starter</a></div>' +
            '<p class="qb-spec">' + esc(p.spec) + '</p><ol class="qb-questions">' +
            p.questions.map((q) => '<li><label class="qb-q' + (q.pageOnly ? ' is-page-only' : '') + '">' +
              '<input type="checkbox" value="' + q.id + '"' + (ticked.has(q.id) ? ' checked' : '') + (q.pageOnly ? ' disabled' : '') + '>' +
              '<span class="qb-prompt">' + esc(q.prompt) + '</span>' +
              '<span class="qb-meta">' + TYPES[q.type] + (q.challenge ? ' · Challenge' : '') + (q.section ? ' · ' + esc(q.section) : '') +
              (q.pageOnly ? ' · Only works on its own starter' : ' · <a href="?q=' + q.id + '">' + q.id + '</a>') + '</span></label></li>').join('') +
            '</ol></section>').join('') +
          '</details>';
      }).join('');
    }

    SlossBank.levels().forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool';
      btn.dataset.level = b.level;
      const n = b.pages.reduce((s, p) => s + p.questions.length, 0);
      btn.innerHTML = NAMES[b.level] + ' <span class="qb-n">' + n + '</span>';
      btn.addEventListener('click', () => showLevel(b.level));
      levelBox.append(btn);
    });

    units.addEventListener('change', (e) => {
      if (e.target.type !== 'checkbox') return;
      if (e.target.checked) ticked.add(e.target.value); else ticked.delete(e.target.value);
      update();
    });
    main.querySelector('[data-qb-clear]').addEventListener('click', () => {
      ticked.clear();
      units.querySelectorAll('input:checked').forEach((c) => { c.checked = false; });
      update();
    });

    const levels = SlossBank.levels();
    if (levels.length) showLevel((levels.find((b) => b.level === 'n5') || levels[0]).level);
    update();
  }
})();
