// Questions whose numbers and words change (docs/question-bank.md, "Varied numbers"). A question
// opts in with a recipe in data-vary, and marks each number or word that depends on it:
//
//   <div class="q q-input" data-qid="57x2h" data-answer="25" data-v-answer="km * 1000 / (min * 60)"
//        data-vary="who = car | bus | lorry; km = 2..6; min = 2..5; keep nice(km * 1000 / (min * 60), 2)">
//     <p class="q-prompt">A <span data-v="who">car</span> travels <span data-v="km">3</span> km in …
//     <p class="mistake" data-value="1.5" data-v-value="km / min">That's 3 ÷ 2: …</p>
//
// The page as written is how the question looks without a seed (on its own starter page, or a link
// with no seed). With a seed (a live room's code, or &s= on a starter link) every pupil with that
// seed gets the same new numbers, so the answer can be gone through on the board.
//
// The recipe: statements separated by ";", worked out in order.
//   n = 2..8                   a whole number from 2 to 8
//   d = 0.50..1.20 by 0.05     in steps of 0.05, shown with the decimal places written (0.65)
//   t = 3 | 4.5 | 6            one of these, shown as written
//   who = car | bus | lorry    a word (or a few words)
//   who, lo, hi = car, 10, 30 | cyclist, 3, 8    a whole row: names and fields separated by commas
//   v = d / t                  worked out from the others (range ends can be worked out too: lo..hi)
//   keep v < 40 && nice(v, 2)  roll again until every keep is true (if 500 tries fail, the question
//                              stays as written)
// Expressions: + - * / ^ % ( ), comparisons, && || ! and a ? b : c, 'words' in quotes, and
// round(x, dp) sf(x, n) nice(x, n) (x has at most n significant figures) floor ceil abs min max sqrt.
//
// In the question:
//   data-v="expr"        the element's text becomes the value. Format with "expr|fmt": 2sf, 3dp,
//                        int, g (no spare zeros: 3, 2.5), cap (capital first letter), a (a car /
//                        an engine), A (A car / An engine).
//                        Without a format: a plain name is shown as its range or list writes it;
//                        anything else keeps the significant figures of the text written in the page
//                        (a whole number there means at least 2 significant figures).
//   data-v-NAME="expr"   sets the attribute data-NAME to the value (data-v-answer, data-v-value).
//   data-vt-NAME="text"  sets the attribute NAME to the text with each {expr|fmt} filled in, for words
//                        in attributes: data-vt-data-feedback="The dose is {D|2sf} mGy" next to
//                        data-feedback="The dose is 2.0 mGy", or data-vt-aria-label on a diagram.
//                        A plain name shows as its range or list writes it; give anything else a format
//                        (without one it shows 2 significant figures).
// A .mistake that comes out the same as the answer is removed, so it can't mark a right answer wrong.
//
// tools/check-vary.js checks every recipe: the page's own numbers must come out of it, and many
// seeds must give answers. Run it after writing or editing one.
//
//   SlossVary.apply(q, key)   gives the .q its numbers for key (a string); false if it has no recipe
//                             or no key. Call it before starter.js sets the question up.
//   SlossVary.key(seed, slot, id)   the key for a question: its place in the starter and its id
(function (root) {
  'use strict';

  // ---------- a seeded random number generator ----------

  function hash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }
  function rng(str) {
    let a = hash(str);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- expressions ----------

  const FUNCS = {
    round: (x, dp) => { const f = Math.pow(10, dp || 0); return Math.round(x * f) / f; },
    sf: (x, n) => sigFig(x, n),
    nice: (x, n) => Math.abs(sigFig(x, n) - x) <= Math.abs(x) * 1e-9,
    floor: Math.floor, ceil: Math.ceil, abs: Math.abs, min: Math.min, max: Math.max, sqrt: Math.sqrt
  };

  function sigFig(x, n) {
    if (!x || !isFinite(x)) return x;
    const p = n - 1 - Math.floor(Math.log10(Math.abs(x)));
    const f = Math.pow(10, Math.abs(p));
    return p >= 0 ? Math.round(x * f) / f : Math.round(x / f) * f;
  }

  const TOKEN = /\s*(?:(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+)|([A-Za-z_]\w*)|'([^']*)'|(&&|\|\||==|!=|<=|>=|[-+*\/^%()<>!?:,]))/y;

  function tokenize(src) {
    const list = [];
    TOKEN.lastIndex = 0;
    let m;
    while (TOKEN.lastIndex < src.length) {
      const at = TOKEN.lastIndex;
      if (/^\s*$/.test(src.slice(at))) break;
      if (!(m = TOKEN.exec(src))) throw new Error('Can\'t read "' + src.slice(at) + '" in "' + src + '"');
      if (m[1] !== undefined) list.push({ num: Number(m[1]) });
      else if (m[2] !== undefined) list.push({ name: m[2] });
      else if (m[3] !== undefined) list.push({ str: m[3] });
      else list.push({ op: m[4] });
    }
    return list;
  }

  // Precedence climbing: returns a function of the values worked out so far
  const BINARY = {
    '||': [1, (a, b) => a || b], '&&': [2, (a, b) => a && b],
    '==': [3, (a, b) => a === b], '!=': [3, (a, b) => a !== b],
    '<': [4, (a, b) => a < b], '<=': [4, (a, b) => a <= b], '>': [4, (a, b) => a > b], '>=': [4, (a, b) => a >= b],
    '+': [5, (a, b) => a + b], '-': [5, (a, b) => a - b],
    '*': [6, (a, b) => a * b], '/': [6, (a, b) => a / b], '%': [6, (a, b) => a % b],
    '^': [8, (a, b) => Math.pow(a, b)]
  };

  function compile(src) {
    const toks = tokenize(src);
    let i = 0;
    const peek = () => toks[i];
    const isOp = (op) => toks[i] && toks[i].op === op;
    const expect = (op) => {
      if (!isOp(op)) throw new Error('Expected "' + op + '" in "' + src + '"');
      i++;
    };

    function primary() {
      const t = toks[i++];
      if (!t) throw new Error('"' + src + '" ends too soon');
      if (t.num !== undefined) return () => t.num;
      if (t.str !== undefined) return () => t.str;
      if (t.op === '(') { const e = ternary(); expect(')'); return e; }
      if (t.op === '-') { const e = unary(7); return (v) => -e(v); }
      if (t.op === '!') { const e = unary(7); return (v) => !e(v); }
      if (t.name) {
        if (isOp('(')) {
          i++;
          const fn = FUNCS[t.name];
          if (!fn) throw new Error('No function called ' + t.name + ' in "' + src + '"');
          const args = [];
          if (!isOp(')')) {
            args.push(ternary());
            while (isOp(',')) { i++; args.push(ternary()); }
          }
          expect(')');
          return (v) => fn.apply(null, args.map((a) => a(v)));
        }
        return (v) => {
          if (!(t.name in v)) throw new Error(t.name + ' is used before it is set');
          return v[t.name];
        };
      }
      throw new Error('Unexpected "' + (t.op || '') + '" in "' + src + '"');
    }
    function unary(min) {
      let left = primary();
      for (;;) {
        const t = peek();
        const b = t && t.op && BINARY[t.op];
        if (!b || b[0] < min) return left;
        i++;
        // ^ groups to the right, the rest to the left
        const right = unary(t.op === '^' ? b[0] : b[0] + 1);
        const f = b[1];
        const l = left;
        left = (v) => f(l(v), right(v));
      }
    }
    function ternary() {
      const cond = unary(1);
      if (!isOp('?')) return cond;
      i++;
      const yes = ternary();
      expect(':');
      const no = ternary();
      return (v) => (cond(v) ? yes(v) : no(v));
    }
    const e = ternary();
    if (i < toks.length) throw new Error('Unexpected "' + (toks[i].op || toks[i].name || toks[i].num) + '" in "' + src + '"');
    return e;
  }

  // ---------- recipes ----------

  const decimals = (text) => { const m = /\.(\d+)/.exec(text); return m ? m[1].length : 0; };
  const isNum = (s) => /^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s);

  // A recipe becomes a list of steps: { names, rows } to pick, { name, lo, hi, by } a range,
  // { name, expr } worked out, { keep } a condition
  function parse(spec) {
    return spec.split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
      const keep = /^keep\s+([\s\S]+)$/.exec(s);
      if (keep) return { keep: compile(keep[1]), src: s };
      const m = /^([A-Za-z_][\w\s,]*?)\s*=\s*([\s\S]+)$/.exec(s);
      if (!m) throw new Error('Can\'t read "' + s + '"');
      const names = m[1].split(',').map((n) => n.trim());
      const rhs = m[2].trim();
      const range = /^([\s\S]+?)\s*\.\.\s*([\s\S]+?)(?:\s+by\s+([\s\S]+))?$/.exec(rhs);
      if (range && names.length === 1) {
        const by = range[3] || '1';
        return {
          name: names[0], lo: compile(range[1]), hi: compile(range[2]), by: compile(by),
          dp: Math.max(decimals(range[1]), decimals(range[2]), decimals(by)), src: s
        };
      }
      // A list of choices: anything with "|" (not "||"), or a row of several names
      if (/(^|[^|])\|(?!\|)/.test(rhs) || names.length > 1) {
        const rows = rhs.split('|').map((r) => r.split(',').map((f) => f.trim()));
        rows.forEach((r) => {
          if (r.length !== names.length) throw new Error('Each choice needs ' + names.length + ' fields in "' + s + '"');
        });
        return { names, rows, src: s };
      }
      return { name: names[0], expr: compile(rhs), src: s };
    });
  }
  const field = (f) => (isNum(f) ? Number(f) : f);

  // One set of values. pick(n, step) gives a whole number from 0 to n - 1 (tools/check-vary.js
  // picks the page's own values through the step). Returns { values, shown }:
  // shown holds how each picked value is written (its text in the list, or its range's decimals).
  function run(steps, pick) {
    const values = {};
    const shown = {};
    for (const st of steps) {
      if (st.keep) {
        if (!st.keep(values)) return null;
      } else if (st.rows) {
        const row = st.rows[pick(st.rows.length, st)];
        st.names.forEach((n, j) => { values[n] = field(row[j]); shown[n] = row[j]; });
      } else if (st.expr) {
        values[st.name] = st.expr(values);
      } else {
        const lo = st.lo(values);
        const hi = st.hi(values);
        const by = st.by(values);
        const count = Math.floor((hi - lo) / by + 1e-9) + 1;
        if (!(count >= 1)) throw new Error('Empty range in "' + st.src + '"');
        values[st.name] = Number((lo + by * pick(count, st, lo, by)).toFixed(st.dp + 6));
        shown[st.name] = { dp: st.dp };
      }
    }
    return { values, shown };
  }

  // Values for a key: tries again until every keep is true
  function roll(steps, key) {
    const r = rng(key);
    const pick = (n) => Math.floor(r() * n);
    for (let t = 0; t < 500; t++) {
      const got = run(steps, pick);
      if (got) return got;
    }
    return null;
  }

  // ---------- showing values ----------

  // Significant figures in a number as written: 0.80 has 2, 120 has 2, 25 has 2, 3 has 1
  function writtenSf(text) {
    const digits = text.replace(/^[^\d.]*/, '').replace(/[^\d.].*$/, '');
    const plain = digits.replace('.', '').replace(/^0+/, '');
    if (!digits.includes('.')) return Math.max(plain.replace(/0+$/, '').length, 2);
    return Math.max(plain.length, 1);
  }

  function fixed(x, dp) {
    const s = Math.abs(x) < 1e-12 ? (0).toFixed(Math.max(dp, 0)) : x.toFixed(Math.max(dp, 0));
    return s.replace(/^-/, '−');
  }

  function showSf(x, n) {
    if (!x) return fixed(0, n - 1);
    const y = sigFig(x, n);
    const dp = n - 1 - Math.floor(Math.log10(Math.abs(y)));
    return fixed(y, Math.max(dp, 0));
  }

  function article(word) {
    return (/^(?:[aeio]|u(?!ni|se|su|ra|re))/i.test(word) ? 'an ' : 'a ') + word;
  }

  // The text for "expr|fmt" given the values, with the page's own text as a guide
  function show(src, got, written) {
    const split = /^([\s\S]*[^|])\|\s*(\w+)\s*$/.exec(src);
    const fmt = split ? split[2] : '';
    const expr = (split ? split[1] : src).trim();
    const x = compile(expr)(got.values);
    if (typeof x === 'string') {
      if (fmt === 'cap') return x.charAt(0).toUpperCase() + x.slice(1);
      if (fmt === 'a') return article(x);
      if (fmt === 'A') { const a = article(x); return a.charAt(0).toUpperCase() + a.slice(1); }
      return x;
    }
    if (typeof x !== 'number' || !isFinite(x)) throw new Error('"' + expr + '" is not a number');
    if (fmt === 'a' || fmt === 'A') {
      // "an 800 N force", "an 11 kg bag", "a 1500 kg car": by how the number is said
      const s = typeof got.shown[expr] === 'string' ? got.shown[expr] : String(Number(x.toPrecision(10)));
      const digits = s.replace(/\D.*$/, '');
      const an = /^8/.test(digits) || (/^1[18]/.test(digits) && digits.length % 3 === 2);
      return (fmt === 'A' ? (an ? 'An ' : 'A ') : (an ? 'an ' : 'a ')) + s;
    }
    let m;
    if ((m = /^(\d+)sf$/.exec(fmt))) return showSf(x, Number(m[1]));
    if ((m = /^(\d+)dp$/.exec(fmt))) return fixed(x, Number(m[1]));
    if (fmt === 'int') return fixed(Math.round(x), 0);
    if (fmt === 'g') return String(Number(x.toPrecision(10))).replace(/^-/, '−');
    if (fmt) throw new Error('Unknown format "' + fmt + '"');
    const s = got.shown[expr];
    if (typeof s === 'string') return s.replace(/^-/, '−');
    if (s) return fixed(x, s.dp);
    return showSf(x, writtenSf(written || ''));
  }

  // Text with {expr|fmt} in it, for data-vt-* (a plain name shows as written; give others a format)
  function template(text, got) {
    return text.replace(/\{([^{}]+)\}/g, (m, e) => show(e, got, ''));
  }

  // A value for an attribute: plain digits, so starter.js can read it
  function raw(x) {
    return typeof x === 'number' ? String(Number(x.toPrecision(12))) : String(x);
  }

  // ---------- on the page ----------

  function key(seed, slot, id) {
    return seed ? String(seed) + ':' + slot + ':' + id : '';
  }

  function apply(q, k) {
    const spec = q.getAttribute('data-vary');
    if (!spec || !k) return false;
    let got;
    try {
      got = roll(parse(spec), k);
    } catch (e) {
      if (root.console) console.warn('data-vary on ' + q.getAttribute('data-qid') + ': ' + e.message);
      return false;
    }
    if (!got) return false;
    q.querySelectorAll('[data-v]').forEach((el) => {
      el.textContent = show(el.getAttribute('data-v'), got, el.textContent);
    });
    [q, ...q.querySelectorAll('*')].forEach((el) => {
      [...el.attributes].forEach((a) => {
        if (a.name.indexOf('data-v-') === 0) {
          el.setAttribute('data-' + a.name.slice(7), raw(compile(a.value)(got.values)));
        } else if (a.name.indexOf('data-vt-') === 0) {
          el.setAttribute(a.name.slice(8), template(a.value, got));
        }
      });
    });
    // A mistake that now gives the answer would mark a right answer as wrong
    const answer = Number(q.getAttribute('data-answer'));
    const tol = Number(q.getAttribute('data-tol') || 0.02);
    q.querySelectorAll('.mistake').forEach((p) => {
      if (Math.abs(Number(p.getAttribute('data-value')) - answer) <= Math.abs(answer) * tol + 1e-9) p.remove();
    });
    q.setAttribute('data-varied', '');
    return true;
  }

  const api = { apply, key, parse, roll, run, show, raw, compile, writtenSf, template };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SlossVary = api;
})(typeof window !== 'undefined' ? window : globalThis);
