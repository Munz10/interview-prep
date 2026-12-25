// Progress lives in data/progress.json, saved through the local server.

const EMPTY = { q: {}, skipped: {}, session: null, mock: null, code: {}, stories: {}, mocks: [], days: {}, fixed: {}, settings: { model: '' } };
export let state = structuredClone(EMPTY);
let rev = 0, timer = null, dirty = false, blocked = false, failing = false, onProblem = () => {};

// `problem` is called with a message when saving fails, and with null once it works again.
export async function load(problem) {
  onProblem = problem;
  const r = await fetch('/api/state');
  const body = await r.json();
  if (!r.ok) throw new Error(body.error);
  rev = body.rev;
  if (body.state) state = { ...structuredClone(EMPTY), ...body.state };
}

export function save() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}

let running = false;
async function flush() {
  if (running || !dirty || blocked) return;
  running = true;
  dirty = false;
  let delay = 400;
  try {
    const r = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Prep': '1' }, body: JSON.stringify({ rev, state }) });
    const body = await r.json();
    if (r.status === 409) {
      blocked = true;
      onProblem('Progress changed in another tab. Reload this page to continue; the last change here was not saved.');
    } else if (!r.ok) throw new Error(body.error);
    else {
      rev = body.rev;
      if (failing) { failing = false; onProblem(null); }
    }
  } catch (err) {
    dirty = true;
    failing = true;
    onProblem(`Not saved: ${err.message}. Check that the Interview Prep window is still running. Trying again in 5 seconds.`);
    delay = 5000;
  }
  running = false;
  if (dirty && !blocked) { clearTimeout(timer); timer = setTimeout(flush, delay); }
}

export function replaceState(next) {
  state = { ...structuredClone(EMPTY), ...next };
  save();
}

addEventListener('beforeunload', e => { if (dirty && !blocked) { flush(); e.preventDefault(); } });

// ----- Spaced repetition -----
export const today = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Good answers come back after 3, 8, 20, 50 days. Partial ones after 2, weak ones tomorrow.
// The gap only grows when the question was due, so repeating it early doesn't push it far away.
// `old` is the result before this answer, or null if there is none.
export function nextReview(q, score, old = state.q[q.id]) {
  if (score < 0.5) return { gap: 1, why: 'you scored under 50%' };
  if (score < 0.8) return { gap: 2, why: 'you scored 50 to 79%' };
  if (!(old?.score >= 0.8)) return { gap: 3, why: 'you scored 80% or more' };
  if (old.due <= today()) return { gap: Math.min(90, Math.round(old.gap * 2.5)), why: 'you scored 80% or more again, so the wait gets longer' };
  return { gap: old.gap, why: "you scored 80% or more, but it wasn't due yet, so the wait stays the same" };
}

// Returns what `unrecord` needs to undo it, for an answer that is changed later.
export function record(q, score, missed = []) {
  const old = state.q[q.id];
  const { gap } = nextReview(q, score);
  state.q[q.id] = { score, gap, due: today(gap), last: today(), first: old ? old.first : today(), n: (old?.n ?? 0) + 1, missed };
  delete state.skipped[q.id];
  const date = today();
  state.days[date] = (state.days[date] ?? 0) + 1;
  save();
  return { was: old ?? null, date };
}
export function unrecord(q, { was, date }) {
  if (was) state.q[q.id] = was; else delete state.q[q.id];
  if (!(--state.days[date] > 0)) delete state.days[date];
  save();
}

export const isDue = q => state.q[q.id] && state.q[q.id].due <= today();

// Readiness: average latest score, with unanswered questions counted as zero.
export function strength(questions) {
  const done = questions.filter(q => state.q[q.id]);
  const total = done.reduce((s, q) => s + state.q[q.id].score, 0);
  return { done: done.length, all: questions.length, ready: questions.length ? total / questions.length : 0, quality: done.length ? total / done.length : null };
}
