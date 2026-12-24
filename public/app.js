import { parseContent, checkPoints } from './parse.js';
import { state, load, save, record, nextReview, isDue, strength, today, replaceState } from './store.js';
import { runJs, runSql, tableRows } from './runner.js';
import { CHALLENGES, SQL_TABLES } from '/content/challenges.js';
import { PLAN, STORIES, ROLES } from '/content/plan.js';

const $ = (sel, el = document) => el.querySelector(sel);
const main = $('#main');
let topics = [], byId = {}, questions = [], models = [], hasGemini = false, aiReady;
let cleanup = () => {};      // stops timers when leaving a page
let unsaved = () => false;   // true when leaving the page would lose answers
let shownHash = location.hash;
let pageToken = 0;           // lets slow requests see that the page has changed

// ----- Small helpers -----
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\u0001/g, '<b>').replace(/\u0002/g, '</b>');
const pct = n => `${Math.round(n * 100)}%`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const band = s => (s.done === 0 ? 'none' : s.ready >= 0.75 ? 'strong' : s.ready >= 0.4 ? 'mid' : 'weak');
const day = d => new Date(`${d}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });
const reviewText = (q, score) => { const { gap, why } = nextReview(q, score); return `This question comes back ${gap === 1 ? 'tomorrow' : `in ${gap} days`}, because ${why}.`; };
const LEVELS = { 1: 'Basic', 2: 'Intermediate', 3: 'Hard' };

function toast(msg, sticky = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show';
  clearTimeout(toast.t);
  if (!sticky) toast.t = setTimeout(() => (t.className = ''), 3500);
}

function page(html) {
  main.innerHTML = html;
  scrollTo(0, 0);
}

// ----- Navigation -----
const NAV = [
  ['', 'Today'], ['learn', 'Learn'], ['practice', 'Practice'], ['code', 'Code'], ['mock', 'Mock interview'],
  ['work', 'Your work'], ['stories', 'Stories'], ['plan', '8-week plan'], ['results', 'Results'], ['help', 'How it works'],
];
function drawNav(current) {
  const due = questions.filter(isDue).length;
  $('#nav').innerHTML = `<a class="brand" href="#/">Interview Prep</a><ul>${NAV.map(([id, label]) =>
    `<li><a href="#/${id}"${id === current ? ' aria-current="page"' : ''}>${label}${id === 'practice' && due ? ` <span class="count" title="${due} due for review">${due}</span>` : ''}</a></li>`).join('')}</ul>`;
}

const PAGES = { '': todayPage, learn: learnPage, topic: topicPage, practice: practicePage, code: codePage, mock: mockPage, work: workPage, stories: storiesPage, plan: planPage, results: resultsPage, help: helpPage };
function route() {
  if (unsaved() && !confirm('Leave this interview? Your answers will be lost.')) {
    history.replaceState(null, '', shownHash || '#/'); // stay on this page
    return;
  }
  shownHash = location.hash;
  unsaved = () => false;
  cleanup();
  cleanup = () => {};
  pageToken++;
  const [name = '', arg] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const show = PAGES[name] ?? todayPage;
  drawNav(name === 'topic' ? (byId[arg]?.group === 'Your work' ? 'work' : 'learn') : name);
  show(arg);
}

// ----- Today -----
const NEW_PER_DAY = 3;

// The three steps for today: review, learn something new, code. The first one not done is what to do next.
function todaySteps() {
  const due = questions.filter(isDue).length;
  const reviewed = questions.filter(q => state.q[q.id]?.last === today() && state.q[q.id].first !== today()).length;
  const fresh = questions.filter(q => state.q[q.id]?.first === today()).length;
  const week = PLAN.find(w => w.week === state.settings.week) ?? PLAN[0];
  const open = t => t.questions.some(q => !state.q[q.id]);
  const planned = week.topics.map(id => byId[id]).find(open);
  const topic = planned ?? topics.find(open);
  const left = topic?.questions.filter(q => !state.q[q.id]).length;
  const task = CHALLENGES.filter(c => !state.code[c.id]?.passed).sort((a, b) => week.topics.includes(b.topic) - week.topics.includes(a.topic) || a.level - b.level)[0];
  const coded = CHALLENGES.some(c => state.code[c.id]?.passed === today());
  return { week, steps: [
    { done: due === 0, label: reviewed ? 'Done' : 'Nothing due', title: due ? `Review ${plural(due, 'question')}` : 'Review', href: '#/practice/due', button: 'Start review',
      text: due ? 'You answered these before, and it is time to check that you still remember them.' : reviewed ? 'Done. Nothing else is due today.' : 'Nothing is due today. Questions appear here after you have answered them once.' },
    { done: fresh >= NEW_PER_DAY || !topic, title: topic && fresh < NEW_PER_DAY ? `Learn: ${topic.title}` : 'Learn', href: `#/topic/${topic?.id}`, button: 'Open topic',
      text: !topic ? 'You have answered every question.' : fresh >= NEW_PER_DAY ? `Done. You answered ${fresh} new questions today.`
        : `${planned ? `From week ${week.week} of your plan` : `Week ${week.week} is finished, so this is from another topic`}, ${plural(left, 'new question')} left. Read the notes, then choose "Practise this topic" and answer at least ${NEW_PER_DAY}.` },
    { done: coded || !task, title: task && !coded ? `Code: ${task.title}` : 'Code', href: `#/code/${task?.id}`, button: 'Open task',
      text: coded ? 'Done. You solved a task today.' : task ? `${task.lang ?? (task.type === 'sql' ? 'SQL' : 'JavaScript')}, ${LEVELS[task.level].toLowerCase()}. Try it before you look at the solution.` : 'You have solved every task.' },
  ] };
}

function todayPage() {
  const s = strength(questions);
  const weak = topics.map(t => ({ t, s: strength(t.questions) })).filter(x => x.s.done).sort((a, b) => a.s.quality - b.s.quality).filter(x => x.s.quality < 0.75).slice(0, 5);
  const cautions = topics.flatMap(t => t.cautions).filter(c => !state.fixed[c.id]).length;
  const { week, steps } = todaySteps();
  const next = steps.findIndex(x => !x.done);
  page(`
    <header class="lead">
      <h1>${s.done === 0 ? 'Start here' : next === -1 ? "You're done for today" : 'What to do today'}</h1>
      <p>${s.done === 0
        ? 'Work down this list each day. It takes about 30 minutes. <a href="#/help">See how the app works</a> first if you are new to it.'
        : `You've answered ${s.done} of ${s.all} questions. Overall readiness is ${pct(s.ready)}. <a href="#/help">What does this mean?</a>`}</p>
      <ol class="steps">${steps.map((x, i) => `<li class="${x.done ? 'done' : i === next ? 'next' : ''}"><div><h2>${esc(x.title)}</h2><p>${esc(x.text)}</p></div>${x.done ? `<span class="good">${x.label ?? 'Done'}</span>` : `<a class="btn${i === next ? ' primary' : ''}" href="${x.href}">${x.button}</a>`}</li>`).join('')}</ol>
      <div class="inline"><label>Week of your study plan<select id="week">${PLAN.map(w => `<option value="${w.week}"${w === week ? ' selected' : ''}>Week ${w.week}: ${esc(w.revise)}</option>`).join('')}</select></label></div>
      <p>${next === -1 ? 'Want to do more?' : 'Have more time?'} <a href="#/mock">Take a mock interview</a> or <a href="#/practice/mixed">answer 10 mixed questions</a>.</p>
    </header>
    <section>
      <h2>Your readiness map</h2>
      <p class="hint">Each block is a topic. It fills as you answer its questions well. Open one to study it.</p>
      ${readinessMap()}
      <p class="legend"><span class="key none"></span>Not started <span class="key weak"></span>Below 40% <span class="key mid"></span>40 to 74% <span class="key strong"></span>75% or more</p>
    </section>
    <div class="cols">
      <section>
        <h2>Weakest answers so far</h2>
        ${weak.length ? `<ul class="rows">${weak.map(({ t, s }) => `<li><a href="#/topic/${t.id}">${esc(t.title)}</a><span>${pct(s.quality)} on ${plural(s.done, 'question')}</span></li>`).join('')}</ul>`
          : '<p>Topics you score under 75% on will be listed here.</p>'}
      </section>
      <section>
        <h2>Before you apply</h2>
        ${cautions ? `<p>${plural(cautions, 'point')} on your CV or in your repos could catch you out in an interview.</p><a class="btn" href="#/work">See what to fix</a>` : '<p>Every CV and repo point is ticked off.</p>'}
      </section>
    </div>`);
  $('#week').addEventListener('change', e => { state.settings.week = Number(e.target.value); save(); todayPage(); $('#week').focus(); });
}

function readinessMap() {
  const groups = [...new Set(topics.map(t => t.group))].sort((a, b) => (b === 'Your work') - (a === 'Your work'));
  return `<div class="map">${groups.map(g => `<h3>${g}</h3><div class="blocks">${topics.filter(t => t.group === g).map(t => {
    const s = strength(t.questions);
    return `<a class="block ${band(s)}" href="#/topic/${t.id}" style="--fill:${pct(s.ready)}"><span>${esc(t.title.replace(/^Projects?: /, ''))}</span><small>${s.done ? pct(s.ready) : plural(s.all, 'question')}</small></a>`;
  }).join('')}</div>`).join('')}</div>`;
}

// ----- Learn -----
function learnPage() {
  const groups = [...new Set(topics.map(t => t.group))].filter(g => g !== 'Your work');
  page(`<h1>Learn</h1>
    <label class="search">Search notes and questions<input type="search" id="search" autocomplete="off" placeholder="idempotent, goroutine, index"></label>
    <div id="found">${groups.map(g => `<section><h2>${g}</h2><ul class="topics">${topics.filter(t => t.group === g).map(topicRow).join('')}</ul></section>`).join('')}</div>`);
  const initial = $('#found').innerHTML;
  $('#search').addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    if (term.length < 2) return ($('#found').innerHTML = initial);
    const hits = topics.flatMap(t => [
      ...t.notes.filter(n => n.toLowerCase().includes(term)).map(n => ({ t, text: n })),
      ...t.questions.filter(q => `${q.text} ${(q.points ?? []).map(p => p.plain).join(' ')} ${q.why ?? ''}`.toLowerCase().includes(term)).map(q => ({ t, text: q.text })),
    ]);
    $('#found').innerHTML = hits.length
      ? `<p>${plural(hits.length, 'result')}</p><ul class="rows stacked">${hits.slice(0, 60).map(h => `<li><a href="#/topic/${h.t.id}">${esc(h.t.title)}</a><span>${rich(h.text)}</span></li>`).join('')}</ul>`
      : '<p>No matches. Try a shorter word.</p>';
  });
}
function topicRow(t) {
  const s = strength(t.questions);
  return `<li><a href="#/topic/${t.id}"><strong>${esc(t.title)}</strong><span>${t.week ? `Week ${t.week}, ` : ''}${plural(s.all, 'question')}</span></a><meter min="0" max="1" value="${s.ready}" aria-label="Readiness ${pct(s.ready)}"></meter></li>`;
}

function topicPage(id) {
  const t = byId[id];
  if (!t) return page('<h1>Topic not found</h1><p><a href="#/learn">See all topics</a></p>');
  const s = strength(t.questions);
  const tasks = CHALLENGES.filter(c => c.topic === id);
  page(`
    <p class="back"><a href="#/${t.group === 'Your work' ? 'work' : 'learn'}">${t.group === 'Your work' ? 'Your work' : 'All topics'}</a></p>
    <h1>${esc(t.title)}</h1>
    <div class="actions"><a class="btn primary" href="#/practice/${t.id}">Practise this topic</a><span>${s.done} of ${s.all} answered, readiness ${pct(s.ready)}</span></div>
    ${t.pitch ? `<section><h2>Say it in 30 seconds</h2><p class="pitch">${rich(t.pitch)}</p></section>` : ''}
    ${t.cautions.length ? `<section><h2>Check before the interview</h2>${cautionList(t.cautions)}</section>` : ''}
    ${t.notes.length ? `<section><h2>Know this first</h2><ul class="notes">${t.notes.map(n => `<li>${rich(n)}</li>`).join('')}</ul></section>` : ''}
    <section><h2>Questions and answers</h2><p class="hint">Try to answer in your head before you open one.</p>
      ${t.questions.map(q => `<details><summary>${rich(q.text)}${state.q[q.id] ? ` <small>last score ${pct(state.q[q.id].score)}, ${isDue(q) ? 'due now' : `back on ${day(state.q[q.id].due)}`}</small>` : ''}</summary>${answerHtml(q)}</details>`).join('')}
    </section>
    ${tasks.length ? `<section><h2>Code it</h2><ul class="rows">${tasks.map(c => `<li><a href="#/code/${c.id}">${esc(c.title)}</a><span>${state.code[c.id]?.passed ? 'Solved' : LEVELS[c.level]}</span></li>`).join('')}</ul></section>` : ''}
    ${t.links.length ? `<section><h2>Read more</h2><p class="hint">These links need the internet.</p><ul class="notes">${t.links.map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></li>`).join('')}</ul></section>` : ''}`);
  bindCautions();
}
const answerHtml = q => q.kind === 'open'
  ? `<ul class="notes">${q.points.map(p => `<li>${rich(p.text)}</li>`).join('')}</ul>`
  : `<p><b>${rich(q.options.find(o => o.right).text)}</b></p><p>${rich(q.why)}</p>`;

const cautionList = list => `<ul class="checks">${list.map(c => `<li><label><input type="checkbox" data-fix="${c.id}"${state.fixed[c.id] ? ' checked' : ''}><span>${rich(c.text)}</span></label></li>`).join('')}</ul>`;
function bindCautions() {
  main.querySelectorAll('[data-fix]').forEach(el => el.addEventListener('change', () => {
    if (el.checked) state.fixed[el.dataset.fix] = true; else delete state.fixed[el.dataset.fix];
    save();
  }));
}

function workPage() {
  const list = topics.filter(t => t.group === 'Your work');
  page(`<h1>Your work</h1><p>Interviewers spend most of their time here. Know each pitch, and settle the points under it before you apply.</p>
    ${list.map(t => `<section class="work"><h2><a href="#/topic/${t.id}">${esc(t.title)}</a></h2>${t.pitch ? `<p>${rich(t.pitch)}</p>` : ''}${t.cautions.length ? cautionList(t.cautions) : ''}<p><a href="#/practice/${t.id}">Practise ${plural(t.questions.length, 'question')}</a></p></section>`).join('')}`);
  bindCautions();
}

// ----- How it works -----
function helpPage() {
  const q = byId.java?.questions.find(x => x.kind === 'open') ?? questions.find(x => x.kind === 'open');
  const count = plural(questions.length, 'question');
  page(`<h1>How it works</h1>
    <p>The app asks you interview questions, checks your answers, and brings each question back just before you are likely to forget it.</p>
    <section><h2>What to do each day</h2>
      <p>Open <a href="#/">Today</a> and work down the three steps: review, learn, code. Everything else in the menu is there for when you want it.</p></section>
    <section><h2>What each page is for</h2><ul class="rows stacked">${[
      ['learn', 'Learn', 'Read notes and model answers. Nothing is scored here.'],
      ['practice', 'Practice', 'Answer questions and get a score. This is what changes your readiness.'],
      ['code', 'Code', 'Solve small coding tasks. JavaScript and SQL are tested for you. Go, Java and Python use a checklist.'],
      ['mock', 'Mock interview', 'Answer timed questions for one role, then score yourself at the end.'],
      ['work', 'Your work', 'Prepare to talk about your jobs and projects, and check the points that could catch you out.'],
      ['stories', 'Stories', 'Write your answers to "Tell me about a time when" questions.'],
      ['plan', '8-week plan', 'See how ready you are for each week of your study plan.'],
      ['results', 'Results', 'See past mock interviews and the points you keep missing, and back up your progress.'],
    ].map(([id, name, text]) => `<li><a href="#/${id}">${name}</a><span>${text}</span></li>`).join('')}</ul></section>
    <section><h2>How an answer is scored</h2>
      <p>Each question has a few key points. If you have set up Gemini, it reads your answer and ticks each point by meaning, with a reason. Questions about your own work are never sent to it.</p>
      <p>Without Gemini, the app matches words. Each point has key words, and it is ticked when enough of its key words are close together in your answer, and the answer doesn't seem to say the opposite. If the app isn't sure, it leaves the point unticked and says why. Try the word matching: change this answer and watch the ticks. Nothing here is saved.</p>
      <label class="answer">${rich(q.text)}<textarea id="try" rows="3">The hash of the key picks a bucket. Then equals finds the right key in that bucket.</textarea></label>
      <p id="tried" aria-live="polite"></p>
      <ul class="tests" id="ticks"></ul>
      <p>Both ways can be wrong. When you practise, correct any tick that is wrong. Be honest, because the ticks decide your score. If you save too soon, choose "Back to last answer" on the next page.</p></section>
    <section><h2>When a question comes back</h2>
      <div class="scroll"><table><thead><tr><th>Your score</th><th>It comes back</th></tr></thead><tbody>
        <tr><td>Under 50%</td><td>Tomorrow</td></tr><tr><td>50 to 79%</td><td>In 2 days</td></tr><tr><td>80% or more</td><td>In 3 days, then 8, 20 and 50</td></tr></tbody></table></div>
      <p>The wait only gets longer if the question was due. Answering it again early keeps the same wait.</p></section>
    <section><h2>What readiness means</h2>
      <p>Readiness is your average score over all ${count}, and a question you haven't answered counts as 0. So it starts low, and that is normal. It rises as you answer more questions, and it dips a little when new ones are added.</p></section>
    <section><h2>Behind the scenes</h2><ul class="notes">
      <li><code>start.bat</code> starts a small Python server on your laptop. Keep its window open while you use the app.</li>
      <li>Your browser gets the pages and questions from that server. The questions are plain text files in the <code>content</code> folder.</li>
      <li>Word matching happens in your browser. Gemini scoring goes through the server, which keeps your key. The server saves the result in <code>data/progress.json</code>, which is created the first time you save something.</li>
      <li>Nothing goes to the internet unless you open an outside link or set up Gemini. With Gemini, your typed answers to general questions go to Google. On its free plan, Google may use them and people may read them, so leave out private details.</li>
      <li>If Ollama is running, "Get feedback" sends your answer to an AI model on this laptop. It is optional.</li></ul></section>`);
  const draw = () => {
    const found = checkPoints(q.points, $('#try').value, q.text), hits = found.map(f => f.state === 'yes');
    $('#ticks').innerHTML = q.points.map((p, i) => `<li class="${hits[i] ? 'good' : ''}">${hits[i] ? 'Ticked' : 'Not ticked'}: ${rich(p.text)}${found[i].note ? `<br><small>${esc(found[i].note)}</small>` : ''}</li>`).join('');
    $('#tried').textContent = `${hits.filter(Boolean).length} of ${hits.length} points, so the score is ${pct(share(hits))}.`;
  };
  $('#try').addEventListener('input', draw);
  draw();
}

// ----- Practice -----
function practicePage(arg) {
  if (arg) return startSession(arg);
  const due = questions.filter(isDue).length;
  const weak = questions.filter(q => state.q[q.id]?.score < 0.6).length;
  const fresh = questions.filter(q => !state.q[q.id]).length;
  const row = (href, title, text, n) => `<li>${n ? `<a href="#/practice/${href}"><strong>${title}</strong><span>${text}</span></a>` : `<div><strong>${title}</strong><span>${text}</span></div>`}<span>${n}</span></li>`;
  page(`<h1>Practice</h1><p>Answer in writing or out loud, then compare with the key points. Your score decides when the question comes back.</p>
    <ul class="topics">
      ${row('due', 'Due for review', 'Questions your past scores have scheduled for today', due)}
      ${row('weak', 'Weak answers', 'Questions you last scored under 60%', weak)}
      ${row('mixed', 'Ten mixed questions', 'Due first, then new ones from all topics', questions.length)}
      ${row('new', 'Ten new questions', 'Questions you have not seen', fresh)}
      ${row('quiz', 'Quick quiz', 'Fifteen multiple-choice questions', questions.filter(q => q.kind === 'choice').length)}
    </ul>
    <h2>One topic</h2>
    <form id="pick" class="inline"><label>Topic<select>${[...new Set(topics.map(t => t.group))].map(g => `<optgroup label="${g}">${topics.filter(t => t.group === g).map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</optgroup>`).join('')}</select></label><button class="btn primary">Practise</button></form>`);
  $('#pick').addEventListener('submit', e => { e.preventDefault(); location.hash = `#/practice/${$('select', e.target).value}`; });
}

function startSession(kind) {
  const fresh = shuffle(questions.filter(q => !state.q[q.id]));
  const due = shuffle(questions.filter(isDue));
  const sets = {
    due: () => due,
    weak: () => questions.filter(q => state.q[q.id]?.score < 0.6).sort((a, b) => state.q[a.id].score - state.q[b.id].score),
    new: () => fresh.slice(0, 10),
    mixed: () => { const first = [...due, ...fresh]; return (first.length >= 10 ? first : [...first, ...shuffle(questions.filter(q => !first.includes(q)))]).slice(0, 10); },
    quiz: () => shuffle(questions.filter(q => q.kind === 'choice')).slice(0, 15),
  };
  const list = sets[kind] ? sets[kind]() : byId[kind] ? [...byId[kind].questions].sort((a, b) => a.level - b.level) : [];
  if (!list.length) return page('<h1>Nothing here right now</h1><p><a href="#/practice">Choose another set</a></p>');
  const scores = [];
  // `saved` is the open question just answered, so it can be opened again. Quiz and skipped questions have none.
  const next = (i, saved) => {
    const position = n => ({ label: `Question ${n + 1} of ${list.length}`, last: n === list.length - 1, done: (score, answer) => { if (score !== null) scores.push(score); next(n + 1, answer); } });
    const back = saved && (() => {
      if ($('#answer')?.value.trim() && !confirm('Go back? What you typed here will be lost.')) return;
      saved.undo();
      scores.pop();
      drawNav('practice');
      showPoints(list[i - 1], { ...position(i - 1), answer: saved.answer, hits: saved.hits, judged: saved.judged });
    });
    if (i >= list.length) {
      const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      drawNav('practice');
      page(`<h1>${scores.length ? `You averaged ${pct(avg)}` : 'All skipped'}</h1><p>${plural(scores.length, 'answer')} saved. Weak ones come back tomorrow.</p><div class="actions"><a class="btn primary" href="#/practice">Choose another set</a><a class="btn" href="#/">Back to Today</a>${back ? BACK : ''}</div>`);
    } else askQuestion(list[i], { ...position(i), back });
    if (back) $('#back').onclick = back;
  };
  next(0);
}

const qHead = (q, label) => `<p class="back"><span>${label}</span><a href="#/topic/${q.topic}">${esc(byId[q.topic].title)}</a><span>${q.kind === 'open' ? LEVELS[q.level] : 'Multiple choice'}</span><span>${state.q[q.id] ? `Last score ${pct(state.q[q.id].score)} on ${day(state.q[q.id].last)}` : 'New question'}</span></p><h1 class="question">${rich(q.text)}</h1>`;

const BACK = '<button class="btn quiet" id="back">Back to last answer</button>';
function askQuestion(q, { label, last, done, back }) {
  if (q.kind === 'choice') return askChoice(q, { label, last, done, back });
  page(`${qHead(q, label)}
    <label class="answer">Your answer<textarea id="answer" rows="8" placeholder="Write what you would say. Key terms are enough."></textarea></label>
    <div class="actions"><button class="btn primary" id="check">Check answer</button><button class="btn" id="aloud">I answered out loud</button><button class="btn quiet" id="skip">Skip</button>${back ? BACK : ''}<span class="hint">Ctrl+Enter checks</span></div>`);
  const box = $('#answer');
  box.focus();
  const reveal = () => showPoints(q, { label, answer: box.value, last, done });
  const check = async () => {
    const answer = box.value;
    const judged = await judge([{ q, answer }]);
    if (judged) showPoints(q, { label, answer, last, done, judged: judged[0] });
  };
  $('#check').onclick = () => (box.value.trim() ? check() : toast('Write an answer first, or choose "I answered out loud".'));
  $('#aloud').onclick = reveal;
  $('#skip').onclick = () => done(null);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#check').click(); });
}

// Gemini judges meaning when the server has a key. Returns one entry for each answer: its result, or `note` to
// say why word matching is used instead. Returns null if the person left the page while waiting.
async function judge(list) {
  await aiReady;
  const typed = list.filter(x => x.answer.trim());
  if (!hasGemini || !typed.length) return list.map(() => ({}));
  page(`<h1>Checking your ${plural(typed.length, 'answer').replace(/^1 /, '')}</h1><p role="status">Gemini is comparing what you wrote with the key points. This usually takes a few seconds.</p>
    <div class="actions"><button class="btn" id="words">Use word matching instead</button></div>`);
  const token = pageToken, stop = new AbortController();
  $('#words').onclick = () => stop.abort();
  let results = [], note = 'This answer may be about your own work, so it was not sent to Gemini.', failed = false;
  try {
    const r = await fetch('/api/score', { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', 'X-Prep': '1' }, body: JSON.stringify({ items: typed.map(({ q, answer }) => ({ question: q.text, points: q.points.map(p => p.plain), answer })) }) });
    const body = await r.json();
    if (!r.ok) throw new Error(body.error);
    results = body.results;
  } catch (err) {
    failed = !stop.signal.aborted;
    note = failed ? `Gemini did not score this: ${err.message}.` : '';
  }
  if (token !== pageToken) return null;
  return list.map(x => { const i = typed.indexOf(x); return i < 0 ? {} : results[i] ?? { note, failed }; });
}
// The same shape as checkPoints, so both kinds of scoring are shown in the same way.
const verdicts = r => r.points.map(p => ({ state: p.verdict, note: `${p.verdict === 'partly' ? 'Partly. ' : ''}${p.why}${p.quote ? ` You said: "${p.quote}"` : ''}` }));
const scoredBy = r => (r.points ? 'Gemini ticked these by meaning. It can be wrong, so correct any tick you disagree with.' : `${r.note ? `${r.note} ` : ''}Points were ticked by matching words, not meaning. Read the notes and correct any tick that is wrong.`);
const comments = r => `${r.good ? `<p>${esc(r.good)}</p>` : ''}${r.improve ? `<p>${esc(r.improve)}</p>` : ''}${r.followup ? `<p><b>Follow-up:</b> ${esc(r.followup)}</p>` : ''}`;

const pointChecks = (q, answer, name, hits, judged = {}, found = judged.points ? verdicts(judged) : checkPoints(q.points, answer, q.text)) => `<ul class="checks">${q.points.map((p, i) => `<li><label><input type="checkbox" name="${name}" data-i="${i}"${(hits ? hits[i] : found[i].state === 'yes') ? ' checked' : ''}><span>${rich(p.text)}${found[i].note ? `<br><small>${esc(found[i].note)}</small>` : ''}</span></label></li>`).join('')}</ul>`;
const readChecks = el => [...el.querySelectorAll('.checks input')].map(c => c.checked);
const share = hits => hits.filter(Boolean).length / hits.length;
const missedOf = hits => hits.flatMap((h, i) => (h ? [] : [i]));

function showPoints(q, { label, answer, last, done, hits, judged = {} }) {
  const typed = answer.trim() !== '';
  page(`${qHead(q, label)}
    ${typed ? `<section><h2>Your answer</h2><p class="mine">${esc(answer)}</p></section>` : ''}
    <section id="points"><h2>Key points: <span id="score"></span></h2>
      <p class="hint">${typed ? esc(scoredBy(judged)) : 'Tick each point you made. Be strict.'}</p>
      ${judged.failed ? '<p><button class="btn" id="again">Try Gemini again</button></p>' : ''}
      ${pointChecks(q, answer, 'p', hits, judged)}<p class="hint" id="when"></p></section>
    ${typed ? '<section id="ai"></section>' : ''}
    <div class="actions"><button class="btn primary" id="next">${last ? 'Save and finish' : 'Save and continue'}</button></div>`);
  const draw = () => { const score = share(readChecks($('#points'))); $('#score').textContent = pct(score); $('#when').textContent = reviewText(q, score); };
  main.querySelectorAll('#points input').forEach(c => c.addEventListener('change', draw));
  draw();
  if (judged.points) $('#ai').innerHTML = `<h2>Comments</h2>${comments(judged)}`;
  else if (typed) aiPanel($('#ai'), q, answer);
  if (judged.failed) $('#again').onclick = async () => { const r = await judge([{ q, answer }]); if (r) showPoints(q, { label, answer, last, done, judged: r[0] }); };
  $('#next').onclick = () => { const h = readChecks($('#points')); const undo = record(q, share(h), missedOf(h)); done(share(h), { answer, hits: h, judged, undo }); };
  $('#next').focus({ preventScroll: true });
}

// A local model only advises. It never changes the ticks, because small models judge badly.
function aiPanel(el, q, answer) {
  if (!models.length) return;
  const model = models.includes(state.settings.model) ? state.settings.model : models[0];
  el.innerHTML = `<h2>Feedback from a local model</h2><div class="inline"><label>Model<select>${models.map(m => `<option${m === model ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label><button class="btn">Get feedback</button></div><div class="out" aria-live="polite"></div>`;
  $('button', el).onclick = async e => {
    const btn = e.target, out = $('.out', el), token = pageToken;
    state.settings.model = $('select', el).value;
    save();
    btn.disabled = true;
    out.innerHTML = '<p>Reading your answer. The first reply can take a minute while the model loads.</p>';
    try {
      const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Prep': '1' }, body: JSON.stringify({ model: state.settings.model, question: q.text, points: q.points.map(p => p.plain), answer }) });
      const f = await r.json();
      if (!r.ok) throw new Error(f.error);
      if (token !== pageToken || !out.isConnected) return;
      const missing = q.points.filter((p, i) => !f.covered.some(c => c.point === i + 1));
      out.innerHTML = `${f.covered.length ? `<h3>Points it found in your answer</h3><ul class="notes">${f.covered.map(c => `<li>${rich(q.points[c.point - 1].text)}<br><small>You said: "${esc(c.quote)}"</small></li>`).join('')}</ul>` : ''}
        ${missing.length ? `<h3>Points it did not find</h3><ul class="notes">${missing.map(p => `<li>${rich(p.text)}</li>`).join('')}</ul>` : ''}
        <h3>Comments</h3>${f.good ? `<p>${esc(f.good)}</p>` : ''}${f.improve ? `<p>${esc(f.improve)}</p>` : ''}${f.followup ? `<p><b>Follow-up:</b> ${esc(f.followup)}</p>` : ''}<p class="hint">Your ticks and score have not changed. Small models make mistakes and often miss points, so you decide.</p>`;
    } catch (err) {
      out.innerHTML = `<p class="bad">No feedback: ${esc(err.message)}</p>`;
    }
    btn.disabled = false;
  };
}

function askChoice(q, { label, last, done, back }) {
  const options = shuffle(q.options);
  page(`${qHead(q, label)}<div class="options">${options.map((o, i) => `<button class="option" data-i="${i}">${rich(o.text)}</button>`).join('')}</div><div id="why" aria-live="polite">${back ? BACK : ''}</div>`);
  main.querySelectorAll('.option').forEach(b => b.addEventListener('click', () => {
    const right = options[b.dataset.i].right;
    main.querySelectorAll('.option').forEach((x, i) => { x.disabled = true; if (options[i].right) x.classList.add('right'); });
    if (!right) b.classList.add('wrong');
    const when = reviewText(q, right ? 1 : 0);
    record(q, right ? 1 : 0);
    $('#why').innerHTML = `<p><b>${right ? 'Correct.' : 'Not this one.'}</b> ${rich(q.why)}</p><p class="hint">${esc(when)}</p><button class="btn primary" id="next">${last ? 'Finish' : 'Continue'}</button>`;
    $('#next').onclick = () => done(right ? 1 : 0);
    $('#next').focus();
  }));
}

// ----- Code -----
function codePage(id) {
  if (id) return challengePage(id);
  const section = (title, hint, list) => `<section><h2>${title}</h2><p class="hint">${hint}</p><ul class="rows">${list.map(c => `<li><a href="#/code/${c.id}">${esc(c.title)}</a><span>${c.lang ? `${c.lang}, ` : ''}${LEVELS[c.level].toLowerCase()}${state.code[c.id]?.passed ? ', <b class="good">solved</b>' : ''}</span></li>`).join('')}</ul></section>`;
  const of = type => CHALLENGES.filter(c => c.type === type);
  page(`<h1>Code</h1><p>${CHALLENGES.filter(c => state.code[c.id]?.passed).length} of ${CHALLENGES.length} solved.</p>
    ${section('JavaScript', 'Tests run in this page.', of('js'))}
    ${section('SQL', 'Runs on SQLite in this page, with small parcel tracking and vehicle repair tables.', of('sql'))}
    ${section('Go, Java and Python', 'Write it here without help, then compare with a checklist. To compile it, paste it into your IDE.', of('write'))}`);
}

function challengePage(id) {
  const c = CHALLENGES.find(x => x.id === id);
  if (!c) return page('<h1>Task not found</h1><p><a href="#/code">See all tasks</a></p>');
  const saved = state.code[id] ?? {};
  page(`<p class="back"><a href="#/code">All tasks</a><a href="#/topic/${c.topic}">${esc(byId[c.topic].title)}</a><span>${LEVELS[c.level]}</span></p>
    <h1>${esc(c.title)}</h1><p>${rich(c.prompt)}</p>
    ${c.type === 'sql' ? `<div class="tables">${SQL_TABLES.map(([n, cols]) => `<details data-table="${n}"><summary><code>${n}</code> <small>${cols}</small></summary><div></div></details>`).join('')}</div>` : ''}
    <label class="answer">Your code<textarea id="code" class="code" rows="16" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(saved.code ?? c.starter ?? '')}</textarea></label>
    <p class="hint">Tab indents. Press Escape, then Tab, to leave the editor.</p>
    <div class="actions">${c.type === 'write' ? '<button class="btn primary" id="run">Compare with the checklist</button>' : '<button class="btn primary" id="run">Run</button><span class="hint">Ctrl+Enter runs</span>'}<button class="btn quiet" id="show">Show solution</button><button class="btn quiet" id="reset">Start over</button></div>
    <div id="out" aria-live="polite"></div><div id="solution"></div>`);
  const box = $('#code');
  const keep = patch => { state.code[id] = { ...state.code[id], ...patch }; save(); };
  box.addEventListener('input', () => keep({ code: box.value }));
  let release = false;
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { release = true; return; }
    if (e.key === 'Tab' && !release && !e.shiftKey) { e.preventDefault(); box.setRangeText(c.lang === 'Go' ? '\t' : c.lang ? '    ' : '  ', box.selectionStart, box.selectionEnd, 'end'); keep({ code: box.value }); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#run').click(); }
    release = false;
  });
  main.querySelectorAll('[data-table]').forEach(d => d.addEventListener('toggle', async () => {
    const slot = $('div', d);
    if (d.open && !slot.innerHTML) { const t = await tableRows(d.dataset.table); slot.innerHTML = tableHtml(t); }
  }));
  const solution = () => { $('#solution').innerHTML = `<section><h2>One solution</h2><pre><code>${esc(c.solution)}</code></pre></section>`; };
  $('#show').onclick = solution;
  $('#reset').onclick = () => { if (confirm('Clear your code for this task?')) { box.value = c.starter ?? ''; keep({ code: box.value }); $('#out').innerHTML = ''; } };
  $('#run').onclick = async () => {
    if (c.type === 'write') {
      solution();
      $('#out').innerHTML = `<section><h2>Does your version do this?</h2><ul class="checks">${c.checks.map((k, i) => `<li><label><input type="checkbox" data-c="${i}"${saved.checks?.[i] ? ' checked' : ''}><span>${rich(k)}</span></label></li>`).join('')}</ul></section>`;
      $('#out').addEventListener('change', () => { const h = readChecks($('#out')); saved.checks = h; keep({ checks: h, passed: h.every(Boolean) && today() }); });
      return;
    }
    const btn = $('#run'), token = pageToken;
    btn.disabled = true;
    let r;
    try { r = await (c.type === 'js' ? runJs(box.value, c.tests) : runSql(box.value, c)); }
    catch (err) { r = { results: [], error: err.message }; }
    if (token !== pageToken) return;
    btn.disabled = false;
    const passed = !r.error && r.results.length > 0 && r.results.every(t => t.ok);
    if (passed) keep({ passed: today() });
    $('#out').innerHTML = `<section><h2>${passed ? 'All tests pass' : r.error ? 'It did not run' : `${r.results.filter(t => t.ok).length} of ${r.results.length} tests pass`}</h2>
      ${r.error ? `<p class="bad">${esc(r.error)}</p>` : ''}
      <ul class="tests">${r.results.map(t => `<li class="${t.ok ? 'good' : 'bad'}">${t.ok ? 'Pass' : 'Fail'}: ${esc(t.name)}${t.ok ? '' : `<br><small>${esc(t.error)}</small>`}</li>`).join('')}</ul>
      ${r.table ? `<h3>Your rows</h3>${tableHtml(r.table)}` : ''}</section>`;
  };
}
const tableHtml = t => (t.columns.length ? `<div class="scroll"><table><thead><tr>${t.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.values.slice(0, 50).map(r => `<tr>${r.map(v => `<td>${v === null ? '<i>null</i>' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p>No rows.</p>');

// ----- Mock interview -----
function mockPage() {
  page(`<h1>Mock interview</h1><p>Timed questions in a real order, with no hints. You score yourself at the end.</p>
    <form id="mock"><fieldset><legend>Role</legend>${Object.entries(ROLES).map(([k, r], i) => `<label class="radio"><input type="radio" name="role" value="${k}"${(state.settings.role ?? 'go') === k ? ' checked' : ''}>${r.name}</label>`).join('')}</fieldset>
    <fieldset><legend>Length</legend>${[[4, 'Short: 4 questions, about 12 minutes'], [8, 'Medium: 8 questions, about 25 minutes'], [12, 'Full: 12 questions, about 40 minutes']].map(([n, t]) => `<label class="radio"><input type="radio" name="n" value="${n}"${n === 8 ? ' checked' : ''}>${t}</label>`).join('')}</fieldset>
    <label class="radio"><input type="checkbox" name="speak"${state.settings.speak ? ' checked' : ''}>Read each question aloud</label>
    <div class="actions"><button class="btn primary">Start interview</button></div></form>`);
  $('#mock').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    Object.assign(state.settings, { role: f.get('role'), speak: f.has('speak') });
    save();
    runMock(f.get('role'), Number(f.get('n')), f.has('speak'));
  });
}

function runMock(roleId, n, speak) {
  const role = ROLES[roleId];
  // Keep the opening, spread the middle, and end on the last slot.
  const slots = n >= role.draw.length ? role.draw : Array.from({ length: n }, (_, i) => role.draw[Math.round(i * (role.draw.length - 1) / (n - 1))]);
  const used = new Set();
  const list = slots.map((ids, i) => {
    const pool = ids.flatMap(id => byId[id].questions).filter(q => q.kind === 'open' && !used.has(q.id));
    const intro = i === 0 && pool.find(q => q.text.startsWith('Tell me about yourself'));
    // Prefer questions not asked recently.
    const q = intro || shuffle(pool).sort((a, b) => (state.q[a.id]?.last ?? '').localeCompare(state.q[b.id]?.last ?? ''))[0];
    used.add(q.id);
    return q;
  });
  const answers = [];
  unsaved = () => answers.length > 0 || Boolean($('#answer')?.value.trim());
  const LIMIT = 180;
  let timer;
  const quiet = () => { clearInterval(timer); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  const guard = e => e.preventDefault();
  addEventListener('beforeunload', guard);
  cleanup = () => { quiet(); removeEventListener('beforeunload', guard); };
  const ask = i => {
    quiet();
    if (i >= list.length) return review();
    const q = list[i], start = Date.now();
    page(`<p class="back"><span>Question ${i + 1} of ${list.length}</span><span id="clock" class="clock"></span></p><h1 class="question">${rich(q.text)}</h1>
      <label class="answer">Notes on what you said<textarea id="answer" rows="8" placeholder="Speak your answer, then note the main points. Or write the whole answer."></textarea></label>
      <div class="actions"><button class="btn primary" id="next">${i === list.length - 1 ? 'Finish and score' : 'Next question'}</button><button class="btn quiet" id="stop">Stop here and score</button></div>`);
    $('#answer').focus();
    const tick = () => { const left = LIMIT - Math.floor((Date.now() - start) / 1000); const c = $('#clock'); c.textContent = left >= 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : `${Math.floor(-left / 60)}:${String(-left % 60).padStart(2, '0')} over`; c.classList.toggle('over', left < 0); };
    tick();
    timer = setInterval(tick, 500);
    if (speak && 'speechSynthesis' in window) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(q.text.replace(/`/g, '')), { lang: 'en-GB', rate: 0.95 }));
    const store = () => answers.push({ q, answer: $('#answer').value, seconds: Math.round((Date.now() - start) / 1000) });
    $('#next').onclick = () => { store(); ask(i + 1); };
    $('#stop').onclick = () => { store(); quiet(); review(); };
  };
  const review = async () => {
    const judged = await judge(answers);
    if (!judged) return;
    const why = judged.find(r => r.failed)?.note;
    page(`<h1>Score your answers</h1><p>Tick the points you made. Points found in your notes are already ticked.</p>${why ? `<p class="bad">${esc(why)} Word matching was used instead.</p>` : ''}
      ${answers.map(({ q, answer, seconds }, i) => `<section class="work" data-r="${i}"><h2>${rich(q.text)}</h2><p class="hint">${esc(byId[q.topic].title)}, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${seconds > LIMIT ? ', too long' : ''}</p>${answer.trim() ? `<p class="mine">${esc(answer)}</p>` : '<p class="hint">No notes.</p>'}${answer.trim() ? `<p class="hint">${esc(scoredBy(judged[i]))}</p>` : ''}${pointChecks(q, answer, `r${i}`, null, judged[i])}${judged[i].points ? comments(judged[i]) : ''}</section>`).join('')}
      <div class="actions"><button class="btn primary" id="done">Save results</button></div>`);
    $('#done').onclick = () => {
      const items = answers.map(({ q, answer, seconds }, i) => {
        const h = readChecks($(`[data-r="${i}"]`));
        record(q, share(h), missedOf(h));
        return { id: q.id, topic: q.topic, text: q.text, score: share(h), seconds, answer };
      });
      state.mocks.unshift({ at: new Date().toISOString(), role: roleId, score: items.reduce((s, x) => s + x.score, 0) / items.length, items });
      save();
      unsaved = () => false;
      location.hash = '#/results';
    };
  };
  ask(0);
}

// ----- Stories -----
function storiesPage() {
  const parts = [['s', 'Situation', 2], ['t', 'Your task', 2], ['a', 'What you did', 5], ['r', 'Result, with a number if you can', 2], ['l', 'What you learned', 2]];
  const full = id => ['s', 't', 'a', 'r'].every(k => state.stories[id]?.[k]?.trim());
  page(`<h1>Stories</h1><p>Prepare these and you can answer most behavioural questions. Use real events and say "I", not "we". They are saved as you type.</p>
    ${STORIES.map(x => `<details><summary>${esc(x.title)} <small>${full(x.id) ? 'ready' : state.stories[x.id] ? 'started' : ''}</small></summary>
      <p class="hint">Idea: ${esc(x.hint)}</p>${parts.map(([k, label, rows]) => `<label class="answer">${label}<textarea rows="${rows}" data-s="${x.id}" data-k="${k}">${esc(state.stories[x.id]?.[k] ?? '')}</textarea></label>`).join('')}<p class="hint" data-len="${x.id}"></p></details>`).join('')}`);
  const length = id => {
    const words = Object.values(state.stories[id] ?? {}).join(' ').split(/\s+/).filter(Boolean).length;
    $(`[data-len="${id}"]`).textContent = words ? `${words} words, about ${Math.max(1, Math.round(words / 14)) * 6} seconds to say.${words > 280 ? ' Cut it to under two minutes.' : ''}` : '';
  };
  STORIES.forEach(x => length(x.id));
  main.addEventListener('input', onInput);
  cleanup = () => main.removeEventListener('input', onInput);
  function onInput(e) {
    const { s, k } = e.target.dataset;
    if (!s) return;
    (state.stories[s] ??= {})[k] = e.target.value;
    length(s);
    save();
  }
}

// ----- Plan -----
function planPage() {
  page(`<h1>8-week plan</h1><p>An example plan that shows how ready you are on each week's topics. Change it in <code>content/plan.js</code>.</p>
    ${PLAN.map(w => { const qs = w.topics.flatMap(id => byId[id].questions); const s = strength(qs); return `<section class="week"><h2>Week ${w.week}: ${esc(w.revise)}</h2><p>Learn ${esc(w.learn)}. Build: ${esc(w.build)}.</p><meter min="0" max="1" value="${s.ready}" aria-label="Readiness"></meter> <span>${pct(s.ready)} ready, ${s.done} of ${s.all} answered</span><p class="chips">${w.topics.map(id => `<a href="#/topic/${id}">${esc(byId[id].title)}</a>`).join('')}</p></section>`; }).join('')}`);
}

// ----- Results -----
function resultsPage() {
  const missed = questions.filter(q => state.q[q.id]?.missed?.length).sort((a, b) => state.q[a.id].score - state.q[b.id].score).slice(0, 12);
  const days = Array.from({ length: 14 }, (_, i) => today(i - 13)).map(d => ({ d, n: state.days[d] ?? 0 }));
  const max = Math.max(1, ...days.map(d => d.n));
  page(`<h1>Results</h1>
    <section><h2>Answers in the last 14 days</h2><div class="bars" role="img" aria-label="${esc(days.map(d => `${d.d}: ${d.n}`).join(', '))}">${days.map(({ d, n }) => `<div><span>${n || ''}</span><i style="height:${(n / max) * 90}px"></i><small>${Number(d.slice(8))}</small></div>`).join('')}</div></section>
    <section><h2>Mock interviews</h2>${state.mocks.length ? state.mocks.map(m => `<details><summary>${pct(m.score)} <small>${esc(ROLES[m.role]?.name ?? m.role)}, ${new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></summary><ul class="rows">${m.items.map(x => `<li><a href="#/topic/${x.topic}">${rich(x.text)}</a><span>${pct(x.score)} in ${Math.floor(x.seconds / 60)}:${String(x.seconds % 60).padStart(2, '0')}</span></li>`).join('')}</ul></details>`).join('') : '<p>None yet. <a href="#/mock">Take your first one</a>.</p>'}</section>
    <section><h2>Points you keep missing</h2>${missed.length ? `<ul class="rows stacked">${missed.map(q => `<li><a href="#/topic/${q.topic}">${rich(q.text)}</a><ul class="notes">${state.q[q.id].missed.filter(i => q.points?.[i]).map(i => `<li>${rich(q.points[i].text)}</li>`).join('')}</ul></li>`).join('')}</ul>` : '<p>Points you leave unticked will be listed here.</p>'}</section>
    <section><h2>Back up your progress</h2><p>Progress is saved in <code>data/progress.json</code> in the project folder.</p><div class="actions"><button class="btn" id="export">Download a copy</button><label class="btn">Restore a copy<input type="file" id="import" accept=".json" hidden></label></div></section>`);
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
    a.download = `interview-prep-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#import').onchange = async e => {
    try {
      const file = JSON.parse(await e.target.files[0].text());
      const next = file.state ?? file;
      if (!next || typeof next.q !== 'object') throw new Error('this file is not an Interview Prep copy');
      if (!confirm('Replace your current progress with this copy?')) return;
      replaceState(next);
      route();
      toast('Progress restored');
    } catch (err) { toast(`Not restored: ${err.message}`); }
  };
}

// ----- Start -----
try {
  const [content] = await Promise.all([fetch('/api/content').then(r => r.json()), load(msg => (msg ? toast(msg, true) : toast('Saving works again. Your progress is saved.')))]);
  const parsed = parseContent(content.files);
  topics = parsed.topics;
  byId = Object.fromEntries(topics.map(t => [t.id, t]));
  questions = topics.flatMap(t => t.questions);
  if (parsed.errors.length) { console.warn(parsed.errors); toast(`Some question lines were skipped. First: ${parsed.errors[0]}`, true); }
  addEventListener('hashchange', route);
  // Page addresses use the hash, so following "#main" would open another page. Move the focus instead.
  $('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
  aiReady = fetch('/api/ai').then(r => r.json()).then(r => { models = r.models; hasGemini = r.gemini; }).catch(() => {});
  route();
} catch (err) {
  page(`<h1>Interview Prep could not start</h1><p>${esc(err.message)}</p>`);
}
