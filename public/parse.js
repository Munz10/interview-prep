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

// How many of each point's marked terms appear in the answer.
function countTerms(points, answer) {
  const a = norm(answer);
  return points.map(p => (a.trim() ? p.terms.filter(forms => forms.some(f => has(a, f))).length : 0));
}

// Suggests which key points an answer covers. At least half of a point's marked terms must appear, and at least
// two if it has more than one, so a single stray word ("apple tree") can't earn a point about a red-black tree.
const needed = p => Math.max(Math.min(p.terms.length, 2), p.terms.length / 2);
export function matchPoints(points, answer) {
  return countTerms(points, answer).map((n, i) => n > 0 && n >= needed(points[i]));
}

// Points where some terms appear, but too few to tick.
export function partlyMatched(points, answer) {
  return countTerms(points, answer).map((n, i) => n > 0 && n < needed(points[i]));
}
