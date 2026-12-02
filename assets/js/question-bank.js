// question-bank.html: the list of every question in the bank. Tick questions (or a whole starter),
// then Try them opens them as one starter (starter.html), and QR code gives the link for pupils.
(function () {
  'use strict';

  const main = document.querySelector('[data-qb-list]');
  const levelBox = main.querySelector('[data-qb-levels]');
  const units = main.querySelector('[data-qb-units]');
  const count = main.querySelector('[data-qb-count]');
  const tryLink = main.querySelector('[data-qb-try]');
  const shareBtn = main.querySelector('[data-qb-share]');
  const ticked = new Set();
  const NAMES = { bge: 'BGE', n4: 'N4', n5: 'N5', higher: 'Higher', ah: 'AH' };
  const TYPES = { mcq: 'Multiple choice', match: 'Match or sort', input: 'Calculation', truth: 'Table' };
  const T = SlossShare.target;

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // The ticked questions in the bank's order (starter by starter), not the order they were ticked
  function inOrder() {
    const order = [];
    SlossBank.levels().forEach((b) => b.pages.forEach((p) => p.questions.forEach((q) => {
      if (ticked.has(q.id)) order.push(q.id);
    })));
    return order;
  }

  function update() {
    count.textContent = ticked.size ? ticked.size + ' ticked' : 'None ticked';
    const order = inOrder();
    if (order.length) {
      tryLink.href = SlossShare.starterHref(order);
      tryLink.removeAttribute('aria-disabled');
    } else {
      tryLink.removeAttribute('href');
      tryLink.setAttribute('aria-disabled', 'true');
    }
    shareBtn.disabled = !order.length;
    // A starter's "Tick all" box is ticked when all its questions are, and half-ticked for some
    units.querySelectorAll('[data-qb-all]').forEach((all) => {
      const boxes = [...all.closest('.qb-page').querySelectorAll('.qb-questions input:not(:disabled)')];
      const n = boxes.filter((c) => c.checked).length;
      all.checked = n > 0 && n === boxes.length;
      all.indeterminate = n > 0 && n < boxes.length;
    });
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
        pages.map((p) => {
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
              '<span class="qb-meta">' + TYPES[q.type] + (q.challenge ? ' · Challenge' : '') + (q.section ? ' · ' + esc(q.section) : '') +
              (q.pageOnly ? ' · Only works on its own starter'
                : ' · <a href="' + esc(SlossShare.starterHref([q.id])) + '"' + T + '>' + q.id + '</a>') +
              '</span></label></li>').join('') +
            '</ol></section>';
        }).join('') +
        '</details>';
    }).join('');
    update();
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

  const levels = SlossBank.levels();
  if (levels.length) showLevel((levels.find((b) => b.level === 'n5') || levels[0]).level);
  update();
})();
