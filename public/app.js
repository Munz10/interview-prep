import { parseContent, checkPoints } from './parse.js';
import { state, load, save, record, unrecord, nextReview, isDue, strength, today, replaceState } from './store.js';
import { runJs, runSql, tableRows } from './runner.js';
import { CHALLENGES as ALL_TASKS, SQL_TABLES } from '/content/challenges.js';
import { PLAN as FULL_PLAN, STORIES, ROLES as ALL_ROLES } from '/content/plan.js';

const $ = (sel, el = document) => el.querySelector(sel);
const main = $('#main');
let topics = [], byId = {}, questions = [], models = [], hasGemini = false, aiReady;
let PLAN = [], ROLES = {}, CHALLENGES = [];  // without the parts for topics that were removed
let cleanup = () => {};      // stops timers when leaving a page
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
const reviewText = (q, score, old) => { const { gap, why } = nextReview(q, score, old); return `This question comes back ${gap === 1 ? 'tomorrow' : `in ${gap} days`}, because ${why}.`; };
const LEVELS = { 1: 'Basic', 2: 'Intermediate', 3: 'Hard' };
const levelTag = n => `<span class="level l${n}">${LEVELS[n]}</span>`;
const fill = s => `<span class="fill ${band(s)}" style="--v:${pct(s.ready)}" aria-hidden="true"></span>`;
const langOf = c => c.lang ?? (c.type === 'sql' ? 'SQL' : 'JavaScript');
const filterRow = (name, list, now, more = '') => `<div class="filter" role="group" aria-label="${name}">${list.map(x => `<button data-f="${esc(x)}" aria-pressed="${x === now}">${esc(x)}</button>`).join('')}${more}</div>`;
const chosen = { learn: 'All', code: 'All', unsolved: false };  // filters, kept until the page is reloaded

function toast(msg, sticky = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show';
  clearTimeout(toast.t);
  if (!sticky) toast.t = setTimeout(() => (t.className = ''), 3500);
}

function page(html) {
  main.innerHTML = html;
  document.title = `${$('h1')?.textContent ?? ''} - Interview Prep`;
  scrollTo(0, 0);
}

// ----- Navigation -----
const NAV = [
  ['Every day', [['', 'Today'], ['learn', 'Learn'], ['practice', 'Practice'], ['code', 'Code'], ['mock', 'Mock interview']]],
  ['About you', [['work', 'Your work'], ['stories', 'Stories']]],
  ['Progress', [['plan', '8-week plan'], ['results', 'Results'], ['help', 'How it works']]],
];
function drawNav(current) {
  const due = questions.filter(isDue).length, theme = document.documentElement.dataset.theme ?? '';
  $('#nav').className = '';
  $('#nav').innerHTML = `<div class="top"><a class="brand" href="#/">Interview Prep</a><button id="menu" aria-expanded="false" aria-controls="links">Menu</button></div>
    <div id="links">${NAV.map(([title, list]) => `<h2>${title}</h2><ul>${list.map(([id, label]) =>
    `<li><a href="#/${id}"${id === current ? ' aria-current="page"' : ''}>${label}${id === 'practice' && due ? ` <span class="count" title="${due} due for review">${due}</span>` : ''}</a></li>`).join('')}</ul>`).join('')}
    <label class="theme">Colours<select>${[['', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([v, name]) => `<option value="${v}"${v === theme ? ' selected' : ''}>${name}</option>`).join('')}</select></label></div>`;
  $('#menu').onclick = e => e.target.setAttribute('aria-expanded', $('#nav').classList.toggle('open'));
  $('#nav select').onchange = e => {
    const v = e.target.value;
    if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('theme', v); } catch { /* the choice lasts until the page is reloaded */ }
  };
}

// The back button returns to the same place in a long list. A clicked link starts at the top.
const spots = {}, LISTS = ['', 'learn', 'topic', 'code', 'work', 'plan'];
let clicked = false;
history.scrollRestoration = 'manual';
addEventListener('click', e => {
  const link = e.target.closest?.('a[href^="#/"]');
  if (!link) return;
  if (link.hash !== location.hash) clicked = true;
  else if ($('#nav.open')) $('#menu').click();  // the page doesn't change, so close the phone menu here
}, true);

const PAGES = { '': todayPage, learn: learnPage, topic: topicPage, practice: practicePage, code: codePage, mock: mockPage, work: workPage, stories: storiesPage, plan: planPage, results: resultsPage, help: helpPage };
function route() {
  spots[shownHash] = scrollY;
  shownHash = location.hash;
  cleanup();
  cleanup = () => {};
  pageToken++;
  const [name = '', arg, more] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const show = PAGES[name] ?? todayPage;
  drawNav(name === 'topic' ? (byId[arg]?.group === 'Your work' ? 'work' : 'learn') : name);
  show(arg, more);
  if (!clicked && LISTS.includes(name)) scrollTo(0, spots[location.hash] ?? 0);
  clicked = false;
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
        : `${planned ? `From week ${week.week} of your plan` : `Week ${week.week} is finished, so this is from another topic`}, ${plural(left, 'new question')} left. Read the notes, then choose "Practise this topic" and answer ${left === 1 ? 'it' : left < NEW_PER_DAY ? 'them' : `at least ${NEW_PER_DAY}`}.` },
    { done: coded || !task, title: task && !coded ? `Code: ${task.title}` : 'Code', href: `#/code/${task?.id}`, button: 'Open task',
      text: coded ? 'Done. You solved a task today.' : task ? `${langOf(task)}, ${LEVELS[task.level].toLowerCase()}. Try it before you look at the solution.` : 'You have solved every task.' },
  ] };
}

function todayPage() {
  const s = strength(questions);
  const weak = topics.map(t => ({ t, s: strength(t.questions) })).filter(x => x.s.done).sort((a, b) => a.s.quality - b.s.quality).filter(x => x.s.quality < 0.75).slice(0, 5);
  const cautions = topics.flatMap(t => t.cautions).filter(c => !state.fixed[c.id]).length;
  const { week, steps } = todaySteps();
  const next = steps.findIndex(x => !x.done);
  const days = Array.from({ length: 7 }, (_, i) => today(i - 6)).map(d => ({ d, n: state.days[d] ?? 0 }));
  page(`
    <header>
      <h1>${s.done === 0 ? 'Start here' : next === -1 ? "You're done for today" : 'What to do today'}</h1>
      <p>${s.done === 0
        ? 'Work down this list each day. It takes about 30 minutes. <a href="#/help">See how the app works</a> first if you are new to it.'
        : next === -1 ? 'All three steps are finished. Come back tomorrow, or keep going below.' : `${plural(steps.filter(x => !x.done).length, 'step')} left. Start with the marked one.`}</p>
      ${resumeBanner()}${mockBanner()}
      <div class="today"><div><ol class="steps">${steps.map((x, i) => `<li class="${x.done ? 'done' : i === next ? 'next' : ''}"><div><h2>${esc(x.title)}</h2><p>${esc(x.text)}</p></div>${x.done ? `<span class="tag">${x.label ?? 'Done'}</span>` : `<a class="btn${i === next && !state.session && !state.mock ? ' primary' : ''}" href="${x.href}">${x.button}</a>`}</li>`).join('')}</ol>
      <p class="more">${next === -1 ? 'Want to do more?' : 'Have more time?'} <a href="#/mock">Take a mock interview</a> or <a href="#/practice/mixed">answer 10 mixed questions</a>.</p></div>
      <aside class="side"><h2>Your progress</h2>
        <p class="big">${pct(s.ready)} <small>ready</small></p>${fill(s)}
        <p class="hint">${s.done} of ${s.all} questions answered. <a href="#/help">What does this mean?</a></p>
        <ol class="week7" aria-label="Answers in the last 7 days">${days.map(({ d, n }) => `<li class="${n ? 'on' : ''}"><b>${n}</b>${new Date(`${d}T00:00`).toLocaleDateString([], { weekday: 'short' }).slice(0, 2)}</li>`).join('')}</ol>
        <p class="hint">Answers in the last 7 days</p>
        <label>Week of your study plan<select id="week">${PLAN.map(w => `<option value="${w.week}"${w === week ? ' selected' : ''}>Week ${w.week}: ${esc(w.revise)}</option>`).join('')}</select></label>
      </aside></div>
    </header>
    <section>
      <h2>Your readiness map</h2>
      <p class="hint">Each block is a topic. Its bar grows as you answer its questions well. Open one to study it.</p>
      ${readinessMap()}
      <p class="legend"><span class="key"></span>Not started <span class="key weak"></span>Started, below 40% <span class="key mid"></span>40 to 74% <span class="key strong"></span>75% or more</p>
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
    return `<a class="block" href="#/topic/${t.id}"><span>${esc(t.title.replace(/^Projects?: /, ''))}${s.done ? ` <small>${pct(s.ready)}</small>` : ''}</span>${fill(s)}</a>`;
  }).join('')}</div>`).join('')}</div>`;
}

// ----- Learn -----
function learnPage() {
  const groups = [...new Set(topics.map(t => t.group))].filter(g => g !== 'Your work');
  if (!groups.includes(chosen.learn)) chosen.learn = 'All';
  page(`<h1>Learn</h1><p>Read the notes and model answers for a topic, then practise it.</p>
    <label class="search">Search notes and questions<input type="search" id="search" autocomplete="off" placeholder="Try idempotent, goroutine or index"></label>
    <div id="found"></div>`);
  const list = () => {
    $('#found').innerHTML = filterRow('Topic group', ['All', ...groups], chosen.learn) + groups.filter(g => chosen.learn === 'All' || g === chosen.learn).map(g => `<section><h2>${g}</h2><ul class="grid">${topics.filter(t => t.group === g).map(topicCard).join('')}</ul></section>`).join('');
    $('#found').querySelectorAll('[data-f]').forEach(b => (b.onclick = () => { chosen.learn = b.dataset.f; list(); $(`[data-f="${chosen.learn}"]`).focus(); }));
  };
  list();
  $('#search').addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    if (term.length < 2) return list();
    const hits = topics.flatMap(t => [
      ...t.notes.filter(n => n.toLowerCase().includes(term)).map(n => ({ t, text: n })),
      ...t.questions.filter(q => `${q.text} ${(q.points ?? []).map(p => p.plain).join(' ')} ${q.why ?? ''}`.toLowerCase().includes(term)).map(q => ({ t, text: q.text })),
    ]);
    $('#found').innerHTML = hits.length
      ? `<p>${plural(hits.length, 'result')}${hits.length > 60 ? ', first 60 shown' : ''}</p><ul class="rows stacked">${hits.slice(0, 60).map(h => `<li><a href="#/topic/${h.t.id}">${esc(h.t.title)}</a><span>${rich(h.text)}</span></li>`).join('')}</ul>`
      : '<p>No matches. Try a shorter word.</p>';
  });
}
function topicCard(t) {
  const s = strength(t.questions);
  return `<li><a class="topic" href="#/topic/${t.id}"><strong>${esc(t.title)}</strong><span><span>${s.done ? `${s.done} of ${s.all} answered` : plural(s.all, 'question')}</span><span>${s.done ? `${pct(s.ready)} ready` : t.week ? `Week ${t.week}` : ''}</span></span>${fill(s)}</a></li>`;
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
    <p class="chips">Or one level: ${levelCounts(t).map(x => `<a href="#/practice/${t.id}/${x.n}">${LEVELS[x.n]} <small>${x.done} of ${x.all} answered</small></a>`).join('')}</p>
    ${t.pitch ? `<section><h2>Say it in 30 seconds</h2><p class="pitch">${rich(t.pitch)}</p></section>` : ''}
    ${t.cautions.length ? `<section><h2>Check before the interview</h2>${cautionList(t.cautions)}</section>` : ''}
    ${t.notes.length ? `<section><h2>Know this first</h2><ul class="notes">${t.notes.map(n => `<li>${rich(n)}</li>`).join('')}</ul></section>` : ''}
    <section class="qa"><h2>Questions and answers</h2><p class="hint">Try to answer in your head before you open one.</p>
      ${[...t.questions].sort((a, b) => (a.kind === 'choice') - (b.kind === 'choice') || a.level - b.level).map(q => `<details><summary><span>${rich(q.text)}</span>${state.q[q.id] ? ` <small>last score ${pct(state.q[q.id].score)}, ${isDue(q) ? 'due now' : `back on ${day(state.q[q.id].due)}`}</small>` : ''} ${q.kind === 'open' ? levelTag(q.level) : '<small>Multiple choice</small>'}</summary>${answerHtml(q)}</details>`).join('')}
    </section>
    ${tasks.length ? `<section><h2>Code it</h2><ul class="rows tasks">${tasks.map(taskRow).join('')}</ul></section>` : ''}
    ${t.links.length ? `<section><h2>Read more</h2><p class="hint">These links need the internet.</p><ul class="notes">${t.links.map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></li>`).join('')}</ul></section>` : ''}`);
  bindCautions();
}
const taskRow = c => `<li><a href="#/code/${c.id}"${state.code[c.id]?.passed ? ' class="solved"' : ''}><span>${esc(c.title)}</span>${levelTag(c.level)}</a></li>`;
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
    ${list.map(t => `<section class="panel"><h2><a href="#/topic/${t.id}">${esc(t.title)}</a><small>${strength(t.questions).done} of ${t.questions.length} answered</small></h2>${t.pitch ? `<p>${rich(t.pitch)}</p>` : ''}${t.cautions.length ? cautionList(t.cautions) : ''}<p><a class="btn" href="#/practice/${t.id}">Practise ${plural(t.questions.length, 'question')}</a></p></section>`).join('')}`);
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
      ['code', 'Code', 'Solve small coding tasks. JavaScript and SQL are tested for you. Other languages use a checklist.'],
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
      <p>Both ways can be wrong. When you practise, correct any tick that is wrong. Be honest, because the ticks decide your score. If you save too soon, choose "Back to last answer", or its number at the top of the page.</p>
      <p>Not sure? Choose "Skip for now". Skipping doesn't change your score. At the end of the set you see how many you haven't answered and can go back to them. They also wait on the Practice page until you answer them.</p></section>
    <section><h2>When a question comes back</h2>
      <div class="scroll"><table><thead><tr><th>Your score</th><th>It comes back</th></tr></thead><tbody>
        <tr><td>Under 50%</td><td>Tomorrow</td></tr><tr><td>50 to 79%</td><td>In 2 days</td></tr><tr><td>80% or more</td><td>In 3 days, then 8, 20 and 50</td></tr></tbody></table></div>
      <p>The wait only gets longer if the question was due. Answering it again early keeps the same wait.</p></section>
    <section><h2>What readiness means</h2>
      <p>Readiness is your average score over all ${count}, and a question you haven't answered counts as 0. So it starts low, and that is normal. It rises as you answer more questions, and it dips a little when new ones are added.</p></section>
    <section><h2>Behind the scenes</h2><ul class="notes">
      <li><code>start.bat</code> starts a small Python server on your laptop. Keep its window open while you use the app. You can close it or restart the laptop at any time: your progress, and any practice set or mock interview you haven't finished, will be there next time.</li>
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
// Open questions whose last answer missed a point, weakest first.
const missedQuestions = () => questions.filter(q => state.q[q.id]?.missed?.some(i => q.points?.[i])).sort((a, b) => state.q[a.id].score - state.q[b.id].score).slice(0, 12);
const levelCounts = t => [1, 2, 3].map(n => { const qs = t.questions.filter(q => q.kind === 'open' && q.level === n); return { n, all: qs.length, done: qs.filter(q => state.q[q.id]).length }; }).filter(x => x.all);
function practicePage(arg, level) {
  if (arg) return startSession(arg, level);
  const count = f => questions.filter(f).length;
  const card = (href, title, text, n) => `<li>${n ? `<a class="card${href === 'due' ? ' first' : ''}" href="#/practice/${href}">` : '<div class="card empty">'}<b>${n}</b><strong>${title}</strong><span>${text}</span>${n ? '</a>' : '</div>'}</li>`;
  page(`<h1>Practice</h1><p>Write your answer, then compare it with the key points. Your score decides when the question comes back.</p>
    ${resumeBanner()}
    <ul class="cards">
      ${card('due', 'Due for review', 'Your past scores scheduled these for today', count(isDue))}
      ${card('skipped', 'Skipped questions', 'You skipped these and have not answered them since', count(q => state.skipped[q.id]))}
      ${card('weak', 'Weak answers', 'You last scored under 60% on these', count(q => state.q[q.id]?.score < 0.6))}
      ${card('new', 'New questions', 'Ten at a time, from the ones you have not answered', count(q => !state.q[q.id]))}
      ${card('mixed', 'Mixed set', 'Ten questions: due first, then new ones', Math.min(10, questions.length))}
      ${card('quiz', 'Quick quiz', 'Fifteen multiple-choice questions at most', Math.min(15, count(q => q.kind === 'choice')))}
    </ul>
    <h2>By level</h2>
    <p>New to this, or a while since you used it? Start with Basic. Each set has up to ten questions from all topics, new ones first.</p>
    <ul class="cards">${Object.entries({ 1: 'What it is and why it is used', 2: 'How you use it and what goes wrong', 3: 'Design, trade-offs and hard problems' }).map(([n, text]) => {
      const all = questions.filter(q => q.kind === 'open' && q.level === Number(n));
      return `<li><a class="card" href="#/practice/level/${n}"><b>${all.length}</b><strong>${LEVELS[n]}</strong><span>${text}</span><span>${all.filter(q => state.q[q.id]).length} answered, ${pct(strength(all).ready)} ready</span>${fill(strength(all))}</a></li>`;
    }).join('')}</ul>
    <h2>One topic</h2>
    <form id="pick" class="inline"><label>Topic<select>${[...new Set(topics.map(t => t.group))].map(g => `<optgroup label="${g}">${topics.filter(t => t.group === g).map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</optgroup>`).join('')}</select></label><label>Level<select name="level"><option value="">All, basic first</option></select></label><button class="btn primary">Practise</button></form>`);
  const [topic, pick] = main.querySelectorAll('#pick select');
  const levels = () => { pick.innerHTML = `<option value="">All, basic first</option>${levelCounts(byId[topic.value]).map(x => `<option value="${x.n}">${LEVELS[x.n]} (${x.all})</option>`).join('')}`; };
  topic.addEventListener('change', levels);
  levels();
  $('#pick').addEventListener('submit', e => { e.preventDefault(); location.hash = `#/practice/${topic.value}${pick.value && `/${pick.value}`}`; });
}

// The unfinished set is saved with the progress, so it survives a reload or a restart.
const pack = ({ q, options, picked, ...rest }) => ({ ...rest, id: q.id, options: options?.map(o => o.text), picked: picked?.text });
function unpack({ id, options, picked, ...rest }) {
  const q = questions.find(x => x.id === id), find = text => q.options?.find(o => o.text === text);
  if (!q || options?.some(text => !find(text))) return [];  // the question was edited or removed
  return [{ ...rest, q, options: options?.map(find), picked: picked && find(picked) }];
}
const resumeBanner = () => {
  const items = state.session?.items;
  return items ? `<div class="resume"><p><b>You have a set in progress.</b> ${items.filter(x => x.status === 'answered').length} of ${items.length} answered. Your typed answers are saved.</p><a class="btn primary" href="#/practice/resume">Continue</a></div>` : '';
};

const mockBanner = () => {
  const m = state.mock;
  return m ? `<div class="resume"><p><b>You have a mock interview in progress.</b> ${esc(ROLES[m.role]?.name ?? '')}${m.at < m.items.length ? `, question ${m.at + 1} of ${m.items.length}` : ', ready to score'}. The clock is stopped.</p><a class="btn primary" href="#/mock/resume">Continue</a></div>` : '';
};

function startSession(kind, level) {
  if (kind === 'resume') {
    const items = state.session?.items.flatMap(unpack) ?? [];
    if (items.length) return runSession(items, Math.min(state.session.at, items.length - 1), state.session.items.length === items.length ? state.session.latest : -1);
    state.session = null;
  }
  const fresh = shuffle(questions.filter(q => !state.q[q.id]));
  const due = shuffle(questions.filter(isDue));
  const sets = {
    due: () => due,
    skipped: () => questions.filter(q => state.skipped[q.id]),
    weak: () => questions.filter(q => state.q[q.id]?.score < 0.6).sort((a, b) => state.q[a.id].score - state.q[b.id].score),
    missed: missedQuestions,
    new: () => fresh.slice(0, 10),
    level: () => [...fresh, ...shuffle(questions.filter(q => state.q[q.id]))].filter(q => q.kind === 'open' && q.level === Number(level)).slice(0, 10),
    mixed: () => { const first = [...due, ...fresh]; return (first.length >= 10 ? first : [...first, ...shuffle(questions.filter(q => !first.includes(q)))]).slice(0, 10); },
    quiz: () => shuffle(questions.filter(q => q.kind === 'choice')).slice(0, 15),
  };
  const list = sets[kind] ? sets[kind]() : byId[kind] ? byId[kind].questions.filter(q => !level || (q.kind === 'open' && q.level === Number(level))).sort((a, b) => a.level - b.level) : [];
  if (!list.length) return page('<h1>Nothing here right now</h1><p><a href="#/practice">Choose another set</a></p>');

  if (state.session?.items.some(x => x.status !== 'answered' && x.draft.trim()) && !confirm('Start a new set? The set in progress has typed answers that are not scored yet. They will be lost.')) {
    location.hash = '#/practice';
    return;
  }
  runSession(list.map(q => ({ q, status: 'todo', draft: '' })));
  // From here the address means "this set", so reloading the page continues it.
  shownHash = '#/practice/resume';
  history.replaceState(null, '', shownHash);
}

// Each item's status is todo, skipped or answered. `latest` is the last question answered.
function runSession(items, start = 0, latest = -1) {
  const left = () => items.filter(x => x.status !== 'answered');
  const bind = () => main.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => open(Number(b.dataset.go))));

  // New questions first, then the skipped ones further on. When neither is left, show the summary.
  const next = i => {
    const find = (status, from) => items.findIndex((x, n) => n >= from && x.status === status);
    const to = [find('todo', i + 1), find('todo', 0), find('skipped', i + 1)].find(n => n >= 0);
    if (to === undefined) summary(); else open(to);
  };
  const open = i => {
    const it = items[i];
    const keep = () => { state.session = { items: items.map(pack), at: i, latest }; save(); };
    keep();
    drawNav('practice');
    const head = () => `${track(items, i)}${qHead(it.q, `Question ${i + 1} of ${items.length}`, it.status === 'answered' ? it.was : undefined)}`;
    const view = {
      head: head(),
      redraw: head,
      back: latest >= 0 && latest !== i ? `<button class="btn quiet" data-go="${latest}">Back to last answer</button>` : '',
      last: left().every(x => x === it),
      bind,
      keep,
      next: () => next(i),
      answered: () => { it.status = 'answered'; latest = i; keep(); },
      skip: () => { it.status = 'skipped'; state.skipped[it.q.id] = true; save(); next(i); },
    };
    (it.q.kind === 'choice' ? askChoice : it.judged ? showPoints : askQuestion)(it, view);
  };
  const summary = () => {
    const open = left(), done = items.filter(x => x.status === 'answered');
    state.session = open.length ? { items: items.map(pack), at: items.indexOf(open[0]), latest } : null;
    save();
    drawNav('practice');
    const row = (x, text) => `<li><button class="link" data-go="${items.indexOf(x)}">${rich(x.q.text)}</button><span>${text}</span></li>`;
    page(`${track(items, -1)}
      <h1>${open.length ? `${plural(open.length, 'question')} not answered yet` : `You averaged ${pct(done.reduce((s, x) => s + x.score, 0) / done.length)}`}</h1>
      <p>${open.length ? `You answered ${done.length} of ${items.length}. Go back to the rest now, or find them later under "Skipped questions" on the Practice page.` : `You answered all ${items.length}, and your scores are saved. Weak answers come back tomorrow.`}</p>
      <div class="actions">${open.length ? `<button class="btn primary" data-go="${items.indexOf(open[0])}">${open.length === 1 ? 'Answer it now' : 'Answer them now'}</button><a class="btn" href="#/practice">Finish for now</a>` : '<a class="btn primary" href="#/practice">Choose another set</a><a class="btn" href="#/">Back to Today</a>'}</div>
      ${open.length ? `<section><h2>Not answered</h2><ul class="rows">${open.map(x => row(x, x.draft.trim() ? 'started' : 'skipped')).join('')}</ul></section>` : ''}
      ${done.length ? `<section><h2>Answered</h2><p class="hint">Open one to look at it again or change it.</p><ul class="rows">${done.map(x => row(x, pct(x.score))).join('')}</ul></section>` : ''}`);
    bind();
  };
  open(start);
}

// Progress through a set. Each number opens that question; long sets only show the bar.
function track(items, now) {
  const count = status => items.filter(x => x.status === status).length;
  const done = count('answered'), skipped = count('skipped'), words = { todo: 'not answered', skipped: 'skipped', answered: 'answered' };
  return `<nav class="track" aria-label="Questions in this set">
    <div class="bar" aria-hidden="true"><i class="answered" style="flex:${done}"></i><i class="skipped" style="flex:${skipped}"></i><i style="flex:${items.length - done - skipped}"></i></div>
    ${items.length <= 30 ? `<ol>${items.map((x, i) => `<li><button class="${x.status}" data-go="${i}"${i === now ? ' aria-current="step"' : ''} aria-label="Question ${i + 1}, ${words[x.status]}">${i + 1}</button></li>`).join('')}</ol>` : ''}
    <p class="hint">${done} answered, ${skipped} skipped, ${items.length - done - skipped} to go</p></nav>`;
}

const qHead = (q, label, old = state.q[q.id]) => `<p class="back"><span>${label}</span><a href="#/topic/${q.topic}">${esc(byId[q.topic].title)}</a><span>${q.kind === 'open' ? levelTag(q.level) : 'Multiple choice'}</span><span>${old ? `Last score ${pct(old.score)} on ${day(old.last)}` : 'New question'}</span></p><h1 class="question">${rich(q.text)}</h1>`;

function askQuestion(it, view) {
  const { q } = it;
  page(`${view.head}
    <label class="answer">Your answer<textarea id="answer" rows="8" placeholder="Write what you would say. Short sentences are fine.">${esc(it.draft)}</textarea></label>
    <div class="actions"><button class="btn primary" id="check">Check answer</button>${it.status === 'answered' ? '' : '<button class="btn" id="skip">Skip for now</button>'}${view.back}<span class="hint">Ctrl+Enter checks</span></div>`);
  view.bind();
  const box = $('#answer');
  box.focus();
  box.addEventListener('input', () => { it.draft = box.value; view.keep(); });
  $('#check').onclick = () => (box.value.trim() ? checkAnswer(it, view) : toast('Write an answer first, or choose "Skip for now".'));
  if ($('#skip')) $('#skip').onclick = view.skip;
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#check').click(); });
}
async function checkAnswer(it, view) {
  const answer = it.draft, judged = await judge([{ q: it.q, answer }]);
  if (!judged) return;
  Object.assign(it, { answer, judged: judged[0], hits: null });
  view.keep();
  showPoints(it, view);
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

function showPoints(it, view) {
  const { q, answer, judged } = it;
  // For a saved answer, work out the review date from the score it had before this set.
  const old = it.status === 'answered' ? it.was : state.q[q.id] ?? null;
  page(`${view.head}
    <div class="result" id="result"><strong id="score"></strong><div><p id="verdict"></p><p class="hint" id="when"></p></div></div>
    <div class="compare"><section><h2>Your answer</h2><p class="mine">${esc(answer)}</p><button class="btn quiet" id="edit">Edit my answer</button></section>
    <section id="points"><h2>Key points</h2>
      <p class="hint">${esc(scoredBy(judged))}</p>
      ${judged.failed ? '<p><button class="btn" id="again">Try Gemini again</button></p>' : ''}
      ${pointChecks(q, answer, 'p', it.hits, judged)}</section>
    <section id="ai"></section></div>
    <div class="actions stick"><button class="btn primary" id="next">${view.last ? 'Save and finish' : 'Save and continue'}</button></div>`);
  view.bind();
  const draw = () => {
    const h = readChecks($('#points')), score = share(h), level = score >= 0.8 ? 'strong' : score >= 0.5 ? 'mid' : 'weak';
    if (it.status !== 'answered') { it.hits = h; view.keep(); }
    $('#result').className = `result ${level}`;
    $('#score').textContent = pct(score);
    $('#verdict').textContent = `${h.filter(Boolean).length} of ${h.length} points. ${{ strong: 'Strong answer.', mid: 'Good start. See which points are missing.', weak: 'This one needs more work. Read the key points.' }[level]}`;
    $('#when').textContent = reviewText(q, score, old);
  };
  main.querySelectorAll('#points input').forEach(c => c.addEventListener('change', draw));
  draw();
  if (judged.points) $('#ai').innerHTML = `<h2>Comments</h2>${comments(judged)}`;
  else aiPanel($('#ai'), q, answer);
  $('#edit').onclick = () => askQuestion(it, view);
  if (judged.failed) $('#again').onclick = () => checkAnswer(Object.assign(it, { draft: answer }), view);
  $('#next').onclick = () => {
    const hits = readChecks($('#points'));
    if (it.saved) unrecord(q, it.saved);
    Object.assign(it, { hits, score: share(hits), was: state.q[q.id] ?? null });
    it.saved = record(q, it.score, missedOf(hits));
    view.answered();
    view.next();
  };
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

function askChoice(it, view) {
  const { q } = it, picked = it.picked;
  it.options ??= shuffle(q.options);
  page(`${view.head}<div class="options">${it.options.map((o, i) => `<button class="option${picked && o.right ? ' right' : picked === o ? ' wrong' : ''}" data-i="${i}"${picked ? ' disabled' : ''}><kbd>${i + 1}</kbd><span>${rich(o.text)}</span></button>`).join('')}</div>
    <div id="why">${picked ? `<p><b>${picked.right ? 'Correct.' : 'Not this one.'}</b> ${rich(q.why)}</p><p class="hint">${esc(it.when)}</p>` : ''}
    <div class="actions">${picked ? `<button class="btn primary" id="next">${view.last ? 'Finish' : 'Continue'}</button>` : `<button class="btn" id="skip">Skip for now</button>${view.back}<span class="hint">Or press 1 to ${it.options.length}</span>`}</div></div>`);
  view.bind();
  if (picked) {
    $('#next').onclick = view.next;
    $('#next').focus();
    return;
  }
  $('#skip').onclick = view.skip;
  main.querySelectorAll('.option').forEach(b => (b.onclick = () => {
    const o = it.options[b.dataset.i], score = o.right ? 1 : 0;
    Object.assign(it, { picked: o, score, when: reviewText(q, score), was: state.q[q.id] ?? null });
    record(q, score);
    view.answered();
    askChoice(it, { ...view, head: view.redraw() });
  }));
}

// ----- Code -----
function codePage(id) {
  if (id) return challengePage(id);
  const hints = {
    js: 'Tests run in this page.',
    sql: 'Runs on SQLite in this page, with small parcel tracking and vehicle repair tables.',
    write: 'Write it here without help, then compare with a checklist. To compile it, paste it into your IDE.',
  };
  const langs = [...new Set(CHALLENGES.map(langOf))], solved = c => state.code[c.id]?.passed;
  if (!langs.includes(chosen.code)) chosen.code = 'All';
  const s = { done: CHALLENGES.filter(solved).length };
  s.ready = CHALLENGES.length ? s.done / CHALLENGES.length : 0;
  page(`<h1>Code</h1><p>${s.done} of ${CHALLENGES.length} solved.</p>${fill(s)}
    ${filterRow('Language', ['All', ...langs], chosen.code, `<label><input type="checkbox" id="unsolved"${chosen.unsolved ? ' checked' : ''}>Hide solved tasks</label>`)}
    <div id="tasks"></div>`);
  const list = () => {
    main.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === chosen.code));
    $('#tasks').innerHTML = langs.filter(l => chosen.code === 'All' || l === chosen.code).map(l => {
      const all = CHALLENGES.filter(c => langOf(c) === l), shown = all.filter(c => !chosen.unsolved || !solved(c)).sort((a, b) => a.level - b.level);
      return shown.length ? `<section><h2>${l}</h2><p class="hint">${hints[all[0].type]}</p><ul class="rows tasks">${shown.map(taskRow).join('')}</ul></section>` : '';
    }).join('') || '<p>Every task here is solved.</p>';
  };
  main.querySelectorAll('[data-f]').forEach(b => (b.onclick = () => { chosen.code = b.dataset.f; list(); }));
  $('#unsolved').onchange = e => { chosen.unsolved = e.target.checked; list(); };
  list();
}

function challengePage(id) {
  const c = CHALLENGES.find(x => x.id === id);
  if (!c) return page('<h1>Task not found</h1><p><a href="#/code">See all tasks</a></p>');
  const saved = state.code[id] ?? {};
  page(`<p class="back"><a href="#/code">All tasks</a><a href="#/topic/${c.topic}">${esc(byId[c.topic].title)}</a>${levelTag(c.level)}${saved.passed ? '<span class="tag">Solved</span>' : ''}</p>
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
function mockPage(arg) {
  if (arg === 'resume' && resumeMock()) return;
  page(`<h1>Mock interview</h1><p>Timed questions in a real order, with no hints. You score yourself at the end. If you have to leave, you can continue later.</p>
    ${mockBanner()}
    <form id="mock"><fieldset><legend>Role</legend><div class="picks">${Object.entries(ROLES).map(([k, r], i) => `<label class="pick"><input type="radio" name="role" value="${k}"${(ROLES[state.settings.role] ? k === state.settings.role : i === 0) ? ' checked' : ''}>${r.name}</label>`).join('')}</div></fieldset>
    <fieldset><legend>Length</legend><div class="picks">${[[4, 'Short', 12], [8, 'Medium', 25], [12, 'Full', 40]].map(([n, t, mins]) => `<label class="pick"><input type="radio" name="n" value="${n}"${n === 8 ? ' checked' : ''}><span>${t}<small>${n} questions, about ${mins} minutes</small></span></label>`).join('')}</div></fieldset>
    <label class="radio"><input type="checkbox" name="speak"${state.settings.speak ? ' checked' : ''}>Read each question aloud</label>
    <div class="actions"><button class="btn primary">Start interview</button></div></form>`);
  $('#mock').addEventListener('submit', e => {
    e.preventDefault();
    if (state.mock && !confirm('Start a new interview? The one in progress will be lost.')) return;
    const f = new FormData(e.target);
    Object.assign(state.settings, { role: f.get('role'), speak: f.has('speak') });
    save();
    startMock(f.get('role'), Number(f.get('n')), f.has('speak'));
  });
}

function startMock(roleId, n, speak) {
  const role = ROLES[roleId];
  // Keep the opening, spread the middle, and end on the last slot.
  const slots = n >= role.draw.length ? role.draw : Array.from({ length: n }, (_, i) => role.draw[Math.round(i * (role.draw.length - 1) / (n - 1))]);
  const used = new Set();
  const list = slots.flatMap((ids, i) => {
    const pool = ids.flatMap(id => byId[id].questions).filter(q => q.kind === 'open' && !used.has(q.id));
    const intro = i === 0 && pool.find(q => q.text.startsWith('Tell me about yourself'));
    // Prefer questions not asked recently.
    const q = intro || shuffle(pool).sort((a, b) => (state.q[a.id]?.last ?? '').localeCompare(state.q[b.id]?.last ?? ''))[0];
    if (!q) return [];  // a small topic can run out
    used.add(q.id);
    return [q];
  });
  state.mock = { role: roleId, speak, at: 0, items: list.map(q => ({ id: q.id, answer: '', seconds: 0 })) };
  save();
  // From here the address means "this interview", so reloading the page continues it.
  shownHash = '#/mock/resume';
  history.replaceState(null, '', shownHash);
  resumeMock();
}

// The unfinished interview is saved with the progress. Questions before `at` are answered; when none are left it is
// time to score. Returns false when there is nothing to continue.
function resumeMock() {
  const m = state.mock, questionOf = x => questions.find(q => q.id === x.id);
  if (!m) return false;
  if (!m.items.every(questionOf)) {  // a question was edited or removed
    m.at = m.items.slice(0, m.at).filter(questionOf).length;
    m.items = m.items.filter(questionOf);
    delete m.judged;
    delete m.hits;
  }
  if (!m.items.length) { state.mock = null; save(); return false; }
  const LIMIT = 180;
  let timer;
  const quiet = () => { clearInterval(timer); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  cleanup = () => { quiet(); save(); };  // keeps the time used so far
  const ask = () => {
    quiet();
    if (m.at >= m.items.length) return review();
    const i = m.at, it = m.items[i], q = questionOf(it), used = it.seconds, start = Date.now();
    page(`<p class="back"><span>Question ${i + 1} of ${m.items.length}</span><span id="clock" class="clock"></span></p><h1 class="question">${rich(q.text)}</h1>
      <label class="answer">Notes on what you said<textarea id="answer" rows="8" placeholder="Speak your answer, then note the main points. Or write the whole answer.">${esc(it.answer)}</textarea></label>
      <div class="actions"><button class="btn primary" id="next">${i === m.items.length - 1 ? 'Finish and score' : 'Next question'}</button><button class="btn quiet" id="stop">Stop here and score</button></div>
      <p class="hint">Your notes are saved as you type. The clock stops if you leave this page.</p>`);
    const box = $('#answer');
    box.focus();
    const tick = () => { it.seconds = used + Math.floor((Date.now() - start) / 1000); const left = LIMIT - it.seconds, c = $('#clock'); c.textContent = left >= 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : `${Math.floor(-left / 60)}:${String(-left % 60).padStart(2, '0')} over`; c.classList.toggle('over', left < 0); };
    tick();
    timer = setInterval(tick, 500);
    if (m.speak && 'speechSynthesis' in window) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(q.text.replace(/`/g, '')), { lang: 'en-GB', rate: 0.95 }));
    box.addEventListener('input', () => { it.answer = box.value; save(); });
    const go = () => { m.at++; save(); ask(); };
    $('#next').onclick = go;
    $('#stop').onclick = () => { m.items.length = i + 1; go(); };
  };
  const review = async () => {
    const answers = m.items.map(x => ({ ...x, q: questionOf(x) }));
    if (!m.judged) {
      const judged = await judge(answers);
      if (!judged) return;  // left the page; scoring starts again on return
      m.judged = judged;
      save();
    }
    const judged = m.judged, why = judged.find(r => r.failed)?.note;
    page(`<h1>Score your answers</h1><p>Tick the points you made. Points found in your notes are already ticked.</p>${why ? `<p class="bad">${esc(why)} Word matching was used instead.</p>` : ''}
      ${answers.map(({ q, answer, seconds }, i) => `<section class="panel" data-r="${i}"><h2>${rich(q.text)}</h2><p class="hint">${esc(byId[q.topic].title)}, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${seconds > LIMIT ? ', too long' : ''}</p>${answer.trim() ? `<p class="mine">${esc(answer)}</p>` : '<p class="hint">No notes.</p>'}${answer.trim() ? `<p class="hint">${esc(scoredBy(judged[i]))}</p>` : ''}${pointChecks(q, answer, `r${i}`, m.hits?.[i], judged[i])}${judged[i].points ? comments(judged[i]) : ''}</section>`).join('')}
      <div class="actions stick"><button class="btn primary" id="done">Save results</button></div>`);
    const ticks = () => answers.map((_, i) => readChecks($(`[data-r="${i}"]`)));
    main.querySelectorAll('[data-r] input').forEach(c => c.addEventListener('change', () => { m.hits = ticks(); save(); }));
    $('#done').onclick = () => {
      const hits = ticks();
      const items = answers.map(({ q, answer, seconds }, i) => {
        record(q, share(hits[i]), missedOf(hits[i]));
        return { id: q.id, topic: q.topic, text: q.text, score: share(hits[i]), seconds, answer };
      });
      state.mocks.unshift({ at: new Date().toISOString(), role: m.role, score: items.reduce((s, x) => s + x.score, 0) / items.length, items });
      state.mock = null;
      save();
      location.hash = '#/results';
    };
  };
  ask();
  return true;
}

// ----- Stories -----
function storiesPage() {
  const parts = [['s', 'Situation', 2], ['t', 'Your task', 2], ['a', 'What you did', 5], ['r', 'Result, with a number if you can', 2], ['l', 'What you learned', 2]];
  const full = id => ['s', 't', 'a', 'r'].every(k => state.stories[id]?.[k]?.trim());
  page(`<h1>Stories</h1><p>Prepare these and you can answer most behavioural questions. Use real events and say "I", not "we". They are saved as you type.</p><p>${STORIES.filter(x => full(x.id)).length} of ${STORIES.length} ready.</p>
    ${STORIES.map(x => `<details><summary>${esc(x.title)} ${full(x.id) ? '<span class="tag">Ready</span>' : Object.values(state.stories[x.id] ?? {}).some(v => v.trim()) ? '<span class="tag now">Started</span>' : ''}</summary>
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
  const now = (PLAN.find(w => w.week === state.settings.week) ?? PLAN[0]).week;  // chosen on Today
  page(`<h1>8-week plan</h1><p>An example plan that shows how ready you are on each week's topics. Change it in <code>content/plan.js</code>.</p>
    <div class="weeks">${PLAN.map(w => { const qs = w.topics.flatMap(id => byId[id].questions); const s = strength(qs); return `<section class="panel${w.week === now ? ' here' : ''}"><h2>Week ${w.week}: ${esc(w.revise)}${w.week === now ? '<span class="tag now">Your week</span>' : ''}</h2><p>${w.learn ? `Learn ${esc(w.learn)}. ` : ''}${w.build ? `Build: ${esc(w.build)}.` : ''}</p>${fill(s)}<p class="hint">${pct(s.ready)} ready, ${s.done} of ${s.all} answered</p><p class="chips">${w.topics.map(id => `<a href="#/topic/${id}">${esc(byId[id].title)}</a>`).join('')}</p></section>`; }).join('')}</div>`);
}

// ----- Results -----
function resultsPage() {
  const missed = missedQuestions();
  const days = Array.from({ length: 14 }, (_, i) => today(i - 13)).map(d => ({ d, n: state.days[d] ?? 0 }));
  const max = Math.max(1, ...days.map(d => d.n));
  page(`<h1>Results</h1>
    <section><h2>Answers in the last 14 days</h2><div class="bars" role="img" aria-label="${esc(days.map(d => `${d.d}: ${d.n}`).join(', '))}">${days.map(({ d, n }) => `<div${d === today() ? ' class="now"' : ''}><span>${n || ''}</span><i style="height:${(n / max) * 90}px"></i><small>${Number(d.slice(8))}</small></div>`).join('')}</div></section>
    <section><h2>Mock interviews</h2>${state.mocks.length ? state.mocks.map(m => `<details><summary>${pct(m.score)} <small>${esc(ROLES[m.role]?.name ?? m.role)}, ${new Date(m.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></summary><ul class="rows">${m.items.map(x => `<li><a href="#/topic/${x.topic}">${rich(x.text)}</a><span>${pct(x.score)} in ${Math.floor(x.seconds / 60)}:${String(x.seconds % 60).padStart(2, '0')}</span></li>`).join('')}</ul></details>`).join('') : '<p>None yet. <a href="#/mock">Take your first one</a>.</p>'}</section>
    <section><h2>Points you keep missing</h2>${missed.length ? `<p>From your latest answers, weakest first. Answer these again and the points you get will leave this list.</p><p><a class="btn primary" href="#/practice/missed">Practise ${missed.length === 1 ? 'this question' : `these ${missed.length} questions`}</a></p><ul class="rows stacked">${missed.map(q => `<li><a href="#/topic/${q.topic}">${rich(q.text)}</a><ul class="notes">${state.q[q.id].missed.filter(i => q.points?.[i]).map(i => `<li>${rich(q.points[i].text)}</li>`).join('')}</ul></li>`).join('')}</ul>` : '<p>Points you leave unticked will be listed here.</p>'}</section>
    <section><h2>Back up your progress</h2><p>Progress is saved in <code>data/progress.json</code> in the project folder.</p><div class="actions"><button class="btn" id="export">Download a copy</button><label class="btn">Restore a copy<input type="file" id="import" accept=".json" hidden></label></div></section>
    <section><h2>Start again</h2><p>A copy of your progress is downloaded first, so you can restore it above if you change your mind.</p>
      <ul class="rows"><li><div><b>Reset scores</b><br><small>Clears question scores, review dates, skipped questions, mock interviews and daily counts. Keeps your stories, code and ticked CV points.</small></div><button class="btn" data-reset="scores">Reset scores</button></li>
      <li><div><b>Reset everything</b><br><small>Clears all of that, and your stories, code, ticked CV points and settings too.</small></div><button class="btn danger" data-reset="all">Reset everything</button></li></ul></section>`);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
    a.download = `interview-prep-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#export').onclick = download;
  main.querySelectorAll('[data-reset]').forEach(b => (b.onclick = () => {
    const all = b.dataset.reset === 'all';
    if (!confirm(all ? 'Reset everything? Your scores, stories, code and settings will be cleared. A copy is downloaded first.' : 'Reset your scores? Every question will be new again. A copy is downloaded first.')) return;
    download();
    const { code, stories, fixed, settings } = state;
    replaceState(all ? {} : { code, stories, fixed, settings });
    route();
    toast(all ? 'Everything is reset. Your old progress is in the downloaded copy.' : 'Scores are reset. Your old progress is in the downloaded copy.');
  }));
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
  // Someone with another stack can delete topics. Leave out whatever still points to them.
  const known = ids => ids.filter(id => byId[id]);
  PLAN = FULL_PLAN.map(w => ({ ...w, topics: known(w.topics) }));
  if (!PLAN.length) PLAN = [{ week: 1, revise: 'All topics', learn: '', build: '', topics: [] }];
  CHALLENGES = ALL_TASKS.filter(c => byId[c.topic]);
  ROLES = Object.fromEntries(Object.entries(ALL_ROLES).map(([id, role]) => [id, { ...role, draw: role.draw.map(known).filter(ids => ids.some(x => byId[x].questions.some(q => q.kind === 'open'))) }]).filter(([, role]) => role.draw.length));
  if (parsed.errors.length) { console.warn(parsed.errors); toast(`Some question lines were skipped. First: ${parsed.errors[0]}`, true); }
  addEventListener('hashchange', route);
  // Page addresses use the hash, so following "#main" would open another page. Move the focus instead.
  $('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); main.scrollIntoView(); });
  aiReady = fetch('/api/ai').then(r => r.json()).then(r => { models = r.models; hasGemini = r.gemini; }).catch(() => {});
  // Number keys choose an option in a quiz.
  addEventListener('keydown', e => { if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) main.querySelectorAll('.option:enabled')[e.key - 1]?.click(); });
  route();
} catch (err) {
  page(`<h1>Interview Prep could not start</h1><p>${esc(err.message)}</p>`);
}
