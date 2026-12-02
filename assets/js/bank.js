// Question bank reader. The bank files (assets/bank/<level>.js, made by tools/build-bank.js from the
// starter pages) each add one level to window.SLOSS_BANK. Load them before this file, and load this
// file before starter.js, all with "defer": scripts with defer run in order, so questions drawn
// here are on the page by the time starter.js looks for them.
//
//   SlossBank.levels()             the levels that are loaded: [{ level, pages }]
//   SlossBank.get(id)              { q, page, level } for a question id such as "5k3fa", or null
//   SlossBank.markup(ids, opts)    starter.js markup for those questions, numbered 1, 2, 3…
//                                  opts.sections: true puts a .q-section heading (the starter's title)
//                                  above each run of questions from the same starter, which a
//                                  [data-topic-check] box then counts.
//                                  Returns { html, missing } (missing: ids not in the loaded bank, and
//                                  page-only questions, which need something else on their own page).
//   SlossBank.render(el, ids, opts)  puts that markup inside el and returns the missing ids.
//   SlossBank.parseIds(text)       "5k3fa.5x81b" or "5k3fa,5x81b" -> ["5k3fa", "5x81b"]
(function () {
  'use strict';

  const byId = new Map();
  (window.SLOSS_BANK || []).forEach((bank) => {
    bank.pages.forEach((page) => {
      page.questions.forEach((q) => byId.set(q.id, { q, page, level: bank.level }));
    });
  });

  // Two questions from different starters can use the same element id (an answer box called
  // "speed", say), so each question's ids get its own question id in front. Links to ids outside
  // the question (the shared circuit symbols, #sym-lamp) are left alone.
  function ownIds(q) {
    const ids = new Set();
    q.html.replace(/\sid="([^"]+)"/g, (m, id) => { ids.add(id); return m; });
    if (!ids.size) return q.html;
    const p = (id) => (ids.has(id) ? q.id + '-' + id : id);
    return q.html
      .replace(/(\s(?:id|for))="([^"]+)"/g, (m, a, id) => a + '="' + p(id) + '"')
      .replace(/(\s(?:aria-labelledby|aria-describedby|aria-controls))="([^"]+)"/g,
        (m, a, list) => a + '="' + list.split(/\s+/).map(p).join(' ') + '"')
      .replace(/(\s(?:href|xlink:href))="#([^"]+)"/g, (m, a, id) => a + '="#' + p(id) + '"')
      .replace(/url\(#([^)]+)\)/g, (m, id) => 'url(#' + p(id) + ')');
  }

  // The number goes at the start of the prompt, after the "Challenge" tag if there is one
  function numbered(html, n) {
    return html.replace(/(<p class="q-prompt"[^>]*>(?:\s*<span class="q-tag">[^<]*<\/span>)?)/,
      '$1<span class="q-num">' + n + '.</span>');
  }

  function escapeText(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function markup(ids, opts) {
    opts = opts || {};
    const parts = [];
    const missing = [];
    let n = 0;
    let lastPage = null;
    ids.forEach((id) => {
      const found = byId.get(id);
      // A page-only question needs something else on its own page, so it is left out too
      if (!found || found.q.pageOnly) { missing.push(id); return; }
      if (opts.sections && found.page !== lastPage) {
        parts.push('<h2 class="q-section">' + escapeText(found.page.title) + '</h2>');
      }
      lastPage = found.page;
      parts.push(numbered(ownIds(found.q), ++n));
    });
    return { html: parts.join('\n'), missing };
  }

  window.SlossBank = {
    levels: () => window.SLOSS_BANK || [],
    get: (id) => byId.get(id) || null,
    markup,
    render(el, ids, opts) {
      const m = markup(ids, opts);
      el.insertAdjacentHTML('beforeend', m.html);
      return m.missing;
    },
    parseIds: (text) => (text || '').split(/[.,\s]+/).filter((s) => /^[a-z0-9]{5}$/.test(s))
  };
})();
