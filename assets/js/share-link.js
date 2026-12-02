// The link and QR code for a starter made from bank questions. Used by question-bank.html and
// starter.html: SlossShare.open(ids) shows them in a box big enough to put on the board, and
// SlossShare.link(ids, where) gives the address. starterHref, pageHref and target make links that
// work on both the website and the Google copy.
//
// Pupils' iPads can't reach slossphysics.com through the school filter, so the QR code goes to the
// Google copy (the Apps Script web app) unless the teacher picks the website. The link holds only
// question ids: nothing about the class or the pupils, and nothing is recorded when it is opened.
//
// Questions whose numbers change (vary.js) get a seed in the link too (&s=k3x9), so everyone who
// opens it gets the same numbers. The page makes a new seed each time it loads (the question bank
// also on Pick again: SlossShare.newSeed()); starter.html keeps the one in its own address
// (SlossShare.setSeed). A link with no varied questions has no seed.
(function () {
  'use strict';

  // Keep this the same as tools/apps-script/web-app-url.txt (make-google-sites.ps1 checks it)
  const GOOGLE = 'https://script.google.com/macros/s/AKfycbwmgAvyF6vBLUFrRgt3YmiEM3CDM-BEF-VmZv7lf4U1NwIe1RQkXtPucezHAXQKgzg4/exec';
  const WEBSITE = 'https://slossphysics.com/starter.html';

  let seed = '';
  function newSeed() {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    seed = Array.from(bytes, (b) => (b % 36).toString(36)).join('');
    return seed;
  }
  newSeed();
  function setSeed(s) { seed = String(s || '').replace(/[^a-z0-9]/gi, '').slice(0, 12); }
  // The seed part of a link, only if one of the questions has numbers that change
  function seedPart(ids) {
    const bank = window.SlossBank;
    const varies = bank && ids.some((id) => { const f = bank.get(id); return f && f.q.vary; });
    return varies && seed ? '&s=' + seed : '';
  }

  function link(ids, where) {
    const q = ids.join('.') + seedPart(ids);
    return where === 'website' ? WEBSITE + '?q=' + q : GOOGLE + '?page=starter&q=' + q;
  }

  // On the Google copy (Code.gs sets SLOSS_GOOGLE) a link to another page must be its web app
  // address, opening in the whole tab rather than inside Google's frame
  const onGoogle = !!window.SLOSS_GOOGLE;
  const target = onGoogle ? ' target="_top"' : '';
  // starter.html for these questions, from this copy of the site
  function starterHref(ids) {
    return onGoogle ? link(ids, 'google') : 'starter.html?q=' + ids.join('.') + seedPart(ids);
  }
  // The teacher's live room page for these questions. Rooms only work on the Google copy, so
  // from the website it opens there, in a new tab. A room needs no seed: its code is the seed.
  function roomHref(ids) { return GOOGLE + '?page=room&q=' + ids.join('.'); }
  const roomTarget = onGoogle ? '_top' : '_blank';
  // Another page of the site, by its path from the top: "n5/starters/radiation-dose-rate.html"
  function pageHref(path) {
    return onGoogle ? GOOGLE + '?page=' + path.replace(/\.html$/, '').replace(/\//g, '-') : path;
  }

  let dialog = null;
  let current = [];

  function make() {
    dialog = document.createElement('dialog');
    dialog.className = 'share';
    dialog.setAttribute('aria-labelledby', 'share-title');
    dialog.innerHTML =
      '<div class="share-head"><h2 id="share-title">Scan to open the starter</h2>' +
      '<button type="button" class="tool" data-share-close>Close</button></div>' +
      '<div class="share-qr" data-share-qr></div>' +
      '<p class="share-count" data-share-count></p>' +
      '<fieldset class="share-where"><legend>The link opens</legend>' +
      '<label><input type="radio" name="share-where" value="google" checked> The Google copy (gets through the school filter)</label>' +
      '<label><input type="radio" name="share-where" value="website"> slossphysics.com</label></fieldset>' +
      '<div class="share-link"><input type="text" readonly aria-label="Link" data-share-url>' +
      '<button type="button" class="tool" data-share-copy>Copy link</button></div>' +
      '<p class="share-note">The link only lists the questions. Nothing is tracked or saved.</p>';
    document.body.append(dialog);
    dialog.querySelector('[data-share-close]').addEventListener('click', () => dialog.close());
    // Tapping outside the box closes it
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.querySelectorAll('[name="share-where"]').forEach((r) => r.addEventListener('change', draw));
    const copy = dialog.querySelector('[data-share-copy]');
    copy.addEventListener('click', () => {
      const input = dialog.querySelector('[data-share-url]');
      const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy link'; }, 2000); };
      const fallback = () => { input.select(); document.execCommand('copy'); done(); };
      if (navigator.clipboard) navigator.clipboard.writeText(input.value).then(done, fallback); else fallback();
    });
  }

  function draw() {
    const where = dialog.querySelector('[name="share-where"]:checked').value;
    const url = link(current, where);
    dialog.querySelector('[data-share-qr]').innerHTML = SlossQR.svg(url);
    dialog.querySelector('[data-share-url]').value = url;
    dialog.querySelector('[data-share-count]').textContent =
      current.length + (current.length === 1 ? ' question' : ' questions');
  }

  function open(ids) {
    if (!ids.length) return;
    if (!dialog) make();
    current = ids.slice();
    draw();
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
  }

  window.SlossShare = { open, link, newSeed, setSeed, seed: () => seed, starterHref, pageHref, roomHref, roomTarget, target, google: GOOGLE };
})();
