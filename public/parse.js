// Reads the plain-text question files. The format is described in README.md.

export function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return (h >>> 0).toString(36);
}

const TERM = /\{([^{}]+)\}/g;

// "The {hash|digest} is stored" -> text with \u0001..\u0002 around the first form, plus the accepted forms.
function parsePoint(raw) {
  const terms = [];
  const text = raw.replace(TERM, (_, forms) => {
    const list = forms.split('|');
    terms.push(list);
    return `\u0001${list[0]}\u0002`;
  });
  return { text, plain: text.replace(/[\u0001\u0002]/g, ''), terms };
}

export function parseContent(files) {
  const topics = [];
  const errors = [];
  for (const { name, text } of files) {
    let topic = null, q = null;
    text.split(/\r?\n/).forEach((line, i) => {
      const fail = msg => errors.push(`${name}:${i + 1} ${msg}`);
      if (!line.trim()) return;
      const mark = line[0], rest = line.slice(2).trim();
      if (mark === '@') {
        const [id, title, group, week, roles] = rest.split('|').map(s => s.trim());
        if (!id || !title || !group) return fail('topic needs id | title | group');
        topic = { id, title, group, week: week === '-' ? null : Number(week), roles: (roles || '').split(','), notes: [], links: [], pitch: '', cautions: [], questions: [] };
        topics.push(topic);
        q = null;
        return;
      }
      if (!topic) return fail('text before the first topic');
      switch (mark) {
        case '>': topic.notes.push(rest); break;
        case '^': topic.pitch = rest; break;
        case '%': topic.cautions.push({ id: `${topic.id}:${hash(rest)}`, text: rest }); break;
        case '~': { const [label, url] = rest.split('|').map(s => s.trim()); topic.links.push({ label, url }); break; }
        case '?': {
          const m = rest.match(/^([123])\s*\|\s*(.+)$/);
          if (!m) return fail('question needs "level | text"');
          q = { id: `${topic.id}:${hash(m[2])}`, topic: topic.id, kind: 'open', level: Number(m[1]), text: m[2], points: [] };
          topic.questions.push(q);
          break;
        }
        case '!':
          q = { id: `${topic.id}:${hash(rest)}`, topic: topic.id, kind: 'choice', level: 1, text: rest, options: [], why: '' };
          topic.questions.push(q);
          break;
        case '*': q?.kind === 'open' ? q.points.push(parsePoint(rest)) : fail('point without a question'); break;
        case '+':
        case '-': q?.kind === 'choice' ? q.options.push({ text: rest, right: mark === '+' }) : fail('option without a question'); break;
        case ':': q?.kind === 'choice' ? (q.why = rest) : fail('explanation without a question'); break;
        default: fail(`unknown line type "${mark}"`);
      }
    });
  }
  return { topics, errors };
}

// ----- Matching answers to key points -----
// This compares words, so it can't tell if an answer is true. It aims to tick only when the evidence is good, and
// to say why when it isn't sure. test/scoring.test.js lists the kinds of answer it must handle.

const norm = s => ` ${s.toLowerCase().replace(/[’`]/g, m => (m === '’' ? "'" : '')).replace(/[\s\-–/]+/g, ' ')} `;
const isWord = c => /[a-z0-9]/.test(c);

// A term counts if it starts at the beginning of a word. Longer words may continue it: "retry" finds
// "retrying". Terms of up to three letters must match a whole word, so "io" doesn't find "iota".
function has(answer, form) {
  const f = norm(form).trim();
  for (let i = answer.indexOf(f); i !== -1; i = answer.indexOf(f, i + 1)) {
    const startOk = !isWord(f[0]) || !isWord(answer[i - 1]);
    const next = answer[i + f.length] ?? ' ';
    const endOk = f.length > 3 || !isWord(next) || (next === 's' && !isWord(answer[i + f.length + 1] ?? ' '));
    if (startOk && endOk) return true;
  }
  return false;
}

// "not only" doesn't deny anything. SOFT words may or may not mean "not", so they fit both ways.
const NOT = /\b(not(?! only)|never|cannot|no|nor|neither|without|isnt|arent|doesnt|dont|didnt|cant|wont|wasnt|shouldnt|\w+n't)\b/;
const SOFT = /\b(avoid\w*|prevent\w*|stops?|unsafe|dangerous|wrong|bad|instead|rather|unless|hides?|lacks?|fails?|loses?|lost)\b/;

const sentences = text => text.split(/[.!?;]+(?=\s|$)|\n+/).filter(s => s.trim());
const clauses = sentence => sentence.split(/,\s+(?!which\b|that\b|who\b)|:\s+|\s(?:but|and|because|so|while|whereas|although|though)\s/i);

// Where a term appears: the sentence number, and whether its part of the sentence says "not".
function find(forms, parts) {
  const hits = [];
  parts.forEach(({ all, clauses }, s) => {
    for (const form of forms.filter(f => has(all, f))) {
      const near = clauses.filter(c => has(c, form));
      for (const c of near.length ? near : [all]) hits.push({ s, form, not: NOT.test(c), soft: SOFT.test(c) });
    }
  });
  return hits;
}
const split = text => sentences(text).map(s => ({ all: norm(s), clauses: clauses(s).map(norm) }));

const COMMON = new Set('the and for are was were has have had with from that this these those into than then they them their its his her you your our can could may might must should would will when where what which who how why does did done not but all any some each every more most much many very too also only just one two use uses used using such like get gets got give gives make makes made need needs say says same other others another there here after before while over under between through about because without never always often them out off per via yes'.split(' '));
// Rough on purpose: "isolates", "isolated" and "isolation" all become "isolat".
const stem = w => (w.length > 4 ? w.replace(/(ions?|ing|ed|es|s|ly)$/, '') : w).replace(/e$/, '').slice(0, 7);
const words = text => norm(text).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !COMMON.has(w)).map(stem);

// Returns { state, note } for each point. 'yes': tick it. 'check': some evidence, but not enough to be sure. 'no': nothing found.
export function checkPoints(points, answer, question = '') {
  const parts = split(answer);
  const said = sentences(answer).map(s => new Set(words(s)));
  const asked = norm(question), askedWords = new Set(words(question));
  return points.map(p => {
    const need = Math.max(Math.min(p.terms.length, 2), p.terms.length / 2);
    const own = split(p.plain);
    const termWords = new Set(p.terms.flat().flatMap(words));
    // Other words of the point, if possible ones that the question didn't already give away.
    const others = [...new Set(words(p.plain))].filter(w => !termWords.has(w));
    const fresh = others.filter(w => !askedWords.has(w)), context = fresh.length ? fresh : others;
    const found = p.terms.map(forms => {
      const meant = find(forms, own);
      const mustDeny = meant.length > 0 && meant.every(h => h.not), either = SOFT.test(norm(p.plain));
      return find(forms, parts).map(h => ({ ...h, given: has(asked, h.form),
        fits: either || h.soft || NOT.test(norm(h.form)) || h.not === mustDeny }));
    });
    // The terms must be close together: in one sentence, or in two that follow each other.
    const enough = test => said.some((_, s) => {
      const near = found.map(hits => hits.filter(h => (h.s === s || h.s === s + 1) && test(h))).filter(hits => hits.length);
      if (near.length < need) return false;
      const support = context.some(w => said[s].has(w) || said[s + 1]?.has(w));
      if (need === 1 && context.length) return near.some(hits => hits.some(h => context.some(w => said[h.s].has(w))));
      return support || near.some(hits => hits.some(h => !h.given));
    });
    if (enough(h => h.fits)) return { state: 'yes', note: '' };
    if (enough(() => true)) return { state: 'check', note: 'Your answer may say the opposite here. Check where you used, or left out, a word like "not".' };
    // Mention a partial match only if it looks related, not for a stray word such as "tree" in "apple tree".
    const related = found.map(hits => hits.find(h => !h.given && (h.form === p.terms[found.indexOf(hits)][0] || context.some(w => said[h.s].has(w)))));
    const got = p.terms.filter((_, i) => related[i]).map((_, i) => related.filter(Boolean)[i].form);
    if (!got.length) return { state: 'no', note: '' };
    const missing = p.terms.filter((_, i) => !found[i].length).map(t => t[0]);
    return { state: 'check', note: `You mentioned "${got.join('" and "')}"${missing.length ? `, but not "${missing.join('" or "')}"` : ', but not enough of the rest'}. Tick it if you said the whole point in other words.` };
  });
}

// Suggests which key points an answer covers.
export const matchPoints = (points, answer, question) => checkPoints(points, answer, question).map(c => c.state === 'yes');
