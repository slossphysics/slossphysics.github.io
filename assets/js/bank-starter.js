// starter.html: a starter made from bank questions, starter.html?q=5k3fa.5x81b… Loaded after bank.js
// and before starter.js, so the questions are on the page before starter.js sets them up.
// The Google copy runs the page inside Google's frame, where location.search is empty, so its
// Code.gs passes the address in as window.SLOSS_QUERY.
(function () {
  'use strict';

  const query = window.SLOSS_QUERY || Object.fromEntries(new URLSearchParams(location.search));
  const ids = SlossBank.parseIds(query.q);
  const main = document.querySelector('[data-bank-starter]');
  const box = main.querySelector('[data-bs-questions]');
  const found = ids.map((id) => SlossBank.get(id)).filter((f) => f && !f.q.pageOnly);
  if (found.length) main.dataset.level = found[0].level;

  // Questions from one starter look like that starter; from more, each gets a heading and
  // there is a check-up at the end
  const pages = [...new Set(found.map((f) => f.page))];
  const missing = SlossBank.render(box, ids, { sections: pages.length > 1 });

  // Questions whose numbers change (vary.js) get them from a seed: a live room's code, or &s= in the
  // link. Each question's numbers come from the seed, its place in the link (its slot, which is
  // how a room keeps results) and its id. No seed: the questions are as written.
  const room = String(query.room || '').toUpperCase().replace(/[^A-Z]/g, '');
  const seed = room ? 'room:' + room : String(query.s || '').replace(/[^a-z0-9]/gi, '');
  if (seed && window.SlossVary) {
    box.querySelectorAll('.q[data-vary]').forEach((q) => {
      SlossVary.apply(q, SlossVary.key(seed, ids.indexOf(q.dataset.qid), q.dataset.qid));
    });
  }
  // Sharing this starter keeps its numbers (no seed: as written), so pupils match the board
  SlossShare.setSeed(room ? '' : query.s);
  if (pages.length === 1) {
    const page = pages[0];
    main.querySelector('h1').textContent = page.title;
    document.title = page.title + ' · Sloss Physics';
    const spec = main.querySelector('[data-bs-spec]');
    spec.textContent = page.spec;
    spec.hidden = false;
    if (page.li) {
      const li = main.querySelector('[data-bs-li]');
      li.querySelector('p').innerHTML = '<strong>LI:</strong> ';
      li.querySelector('p').append(page.li.replace(/^LI:\s*/, ''));
      li.hidden = false;
    }
  } else if (pages.length > 1) {
    box.insertAdjacentHTML('beforeend',
      '<section class="topic-check" data-topic-check aria-live="polite"><h2>Your topic check-up</h2>' +
      '<p>This fills in as you answer.</p><ul class="topic-list"></ul></section>');
  }

  if (missing.length) {
    const note = main.querySelector('[data-bs-missing]');
    note.hidden = false;
    note.textContent = !found.length
      ? 'This link has no questions in it. Check the link or the QR code you used.'
      : (missing.length === 1 ? '1 question' : missing.length + ' questions') +
        ' in this link could not be found or only work on their own starter, so ' +
        (missing.length === 1 ? 'it is' : 'they are') + ' left out.';
  } else if (!ids.length) {
    const note = main.querySelector('[data-bs-missing]');
    note.hidden = false;
    // A live room link has only the room code; Code.gs finds no questions if the room has gone
    note.textContent = query.room
      ? 'There is no room ' + String(query.room).toUpperCase() + ' open. Check the code with your teacher.'
      : 'This link has no questions in it. Check the link or the QR code you used.';
  }

  const share = main.querySelector('[data-bs-share]');
  if (found.length) share.addEventListener('click', () => SlossShare.open(found.map((f) => f.q.id)));
  else share.hidden = true;
})();
