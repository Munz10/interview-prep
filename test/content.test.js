// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parseContent, matchPoints, partlyMatched } from '../public/parse.js';
import { CHALLENGES } from '../content/challenges.js';
import { PLAN, ROLES } from '../content/plan.js';

const dir = new URL('../content/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.txt')).map(name => ({ name, text: readFileSync(new URL(name, dir), 'utf8') }));
const { topics, errors } = parseContent(files);
const ids = new Set(topics.map(t => t.id));
const questions = topics.flatMap(t => t.questions);

test('question files parse without errors', () => assert.deepEqual(errors, []));

test('ids are unique', () => {
  assert.equal(ids.size, topics.length);
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
});

test('open questions have scorable points, and their own text covers them', () => {
  for (const q of questions.filter(q => q.kind === 'open')) {
    assert.ok(q.points.length >= 3, q.text);
    for (const p of q.points) {
      assert.ok(p.terms.length, `no {term} in: ${p.plain}`);
      assert.ok(!/[{}]/.test(p.plain), `stray brace: ${p.plain}`);
      assert.deepEqual(matchPoints([p], p.plain), [true], p.plain);
    }
  }
});

test('multiple choice has one right answer and an explanation', () => {
  for (const q of questions.filter(q => q.kind === 'choice')) {
    assert.equal(q.options.length, 4, q.text);
    assert.equal(q.options.filter(o => o.right).length, 1, q.text);
    assert.equal(new Set(q.options.map(o => o.text)).size, 4, q.text);
    assert.ok(q.why, q.text);
  }
});

test('plan, roles and challenges point to real topics', () => {
  for (const id of [...PLAN.flatMap(w => w.topics), ...Object.values(ROLES).flatMap(r => r.draw.flat()), ...CHALLENGES.map(c => c.topic)]) assert.ok(ids.has(id), id);
  assert.equal(new Set(CHALLENGES.map(c => c.id)).size, CHALLENGES.length);
});

test('matching ignores unrelated text and short false hits', () => {
  const p = [{ terms: [['I/O', 'io']] }];
  assert.deepEqual(matchPoints(p, 'an iota of difference'), [false]);
  assert.deepEqual(matchPoints(p, 'good for I/O work'), [true]);
  assert.deepEqual(matchPoints(p, ''), [false]);
});

test('one stray word is not enough for a point with two terms', () => {
  const p = [{ terms: [['linked list'], ['red-black tree', 'tree']] }];
  assert.deepEqual(matchPoints(p, 'apple tree'), [false]);
  assert.deepEqual(partlyMatched(p, 'apple tree'), [true]);
  assert.deepEqual(matchPoints(p, 'a linked list that becomes a tree'), [true]);
  assert.deepEqual(partlyMatched(p, 'a linked list that becomes a tree'), [false]);
  assert.deepEqual(partlyMatched(p, ''), [false]);
});

console.log(`${topics.length} topics, ${questions.filter(q => q.kind === 'open').length} open questions, ${questions.filter(q => q.kind === 'choice').length} multiple choice, ${CHALLENGES.length} coding tasks`);
