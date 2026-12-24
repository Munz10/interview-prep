// Checks how answers are scored, with the kinds of answer that have gone wrong before. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContent, matchPoints, checkPoints } from '../public/parse.js';

// Answers with the key points they should and shouldn't earn. Point numbers start at 1.
// `yes` must be ticked and `no` must not. Anything else is a fair judgement either way.
// `limit` marks cases that word matching can't solve: right words, wrong meaning.
const QUESTIONS = `
@ demo | Demo | Demo | - | all
? 1 | How does a HashMap work internally?
* The key's {hashCode|hash code|hash} is spread and mapped to a {bucket} index in an array
* Collisions in a bucket are chained in a {linked list|list}, which turns into a {red-black tree|tree} when it grows past 8 entries and the table has at least 64 buckets
* \`{equals}\` finds the exact key inside the bucket
* When size passes capacity × {load factor|0.75}, the table {resizes|resize|doubles} and entries are redistributed
* Average lookup is {O(1)|constant}; worst case is {O(log n)|logarithmic} with trees
? 1 | Merge or rebase?
* Merge keeps the {history} as it happened, with a {merge commit}
* Rebase {rewrites|replays} commits for a {linear} history
* Never rebase a {shared|public} branch
* Many teams {squash} pull requests
? 1 | How is a container different from a virtual machine?
* Containers share the host {kernel}; a VM runs its own {OS|operating system|kernel}
* Isolation comes from {namespaces} and limits from {cgroups}
* Containers start in {seconds|milliseconds} and are {smaller|lighter}
* VMs isolate more {strongly|strong}
? 2 | What are streams good for, and when would you avoid them?
* They give {declarative} code such as filter and map, which is {readable|clear}
* Avoid them when you need {checked exceptions|exceptions}, complex {state|mutable state|side effects}, or easier {debugging}
* A stream can be used only {once}
`;

const H = 0, R = 1, C = 2, T = 3;
const CASES = [
  // Good answers in different styles
  { type: 'full answer', q: H, a: "The key's hashCode is spread and mapped to a bucket index in an array. Colliding entries share a bucket as a linked list, which turns into a red-black tree when it gets long. equals finds the right key inside the bucket. When the load factor of 0.75 is passed, the table doubles and entries are moved.", yes: [1, 2, 3, 4], no: [5] },
  { type: 'full answer', q: R, a: 'Merge keeps the history as it happened and adds a merge commit. Rebase replays my commits on top of main so the history is linear. I never rebase a branch other people share. Many teams squash the pull request.', yes: [1, 2, 4], no: [] },
  { type: 'full answer', q: C, a: 'Containers share the host kernel, but a VM has its own operating system. Namespaces isolate them and cgroups limit them. They start in seconds and are much smaller. A VM gives strong isolation.', yes: [1, 2, 3, 4], no: [] },
  { type: 'full answer', q: T, a: "Streams give declarative, readable code. I avoid them for checked exceptions and mutable state. You can consume a stream only once.", yes: [1, 2, 3], no: [] },
  { type: 'no punctuation', q: H, a: 'the hash of the key picks a bucket and collisions go in a linked list that becomes a tree and then equals finds the exact key and it doubles when it passes the load factor', yes: [1, 2, 3, 4], no: [5] },
  { type: 'no punctuation', q: R, a: 'merge keeps history with a merge commit and rebase rewrites commits to make it linear and you should never rebase a shared branch', yes: [1, 2, 3], no: [4] },
  { type: 'short notes', q: H, a: '- hash -> bucket\n- collisions: linked list, then tree\n- equals to find the key\n- load factor 0.75, resize\n- O(1), worst O(log n)', yes: [1, 2, 3, 4, 5], no: [] },
  { type: 'short notes', q: C, a: 'shared kernel vs own OS; namespaces + cgroups; starts in seconds, smaller', yes: [1, 2, 3], no: [4] },
  { type: 'one point', q: H, a: 'It stores keys and values in buckets using the hash.', yes: [1], no: [2, 3, 4, 5] },
  { type: 'one point', q: R, a: 'Rebase makes the history linear because it replays the commits.', yes: [2], no: [1, 3, 4] },
  { type: 'one point', q: R, a: 'You must not rebase a public branch.', yes: [3], no: [1, 2, 4] },
  { type: 'one point', q: R, a: "Don't rebase shared branches.", yes: [3], no: [1, 2, 4] },
  { type: 'one point', q: R, a: 'Avoid rebasing a branch that is shared with others.', yes: [3], no: [1, 2, 4] },
  { type: 'extra "not"', q: H, a: "It isn't sorted. The hash of the key gives the bucket.", yes: [1], no: [2, 3, 4, 5] },
  { type: 'extra "not"', q: H, a: 'The hash picks the bucket, but it does not keep any order.', yes: [1], no: [2, 3, 4, 5] },
  { type: 'extra "not"', q: H, a: 'The bucket is not only a linked list, it can become a red-black tree.', yes: [2], no: [3, 4, 5] },
  { type: 'extra "not"', q: C, a: 'A container does not need its own OS, because containers share the host kernel.', yes: [1], no: [2, 3, 4] },
  { type: 'extra "not"', q: T, a: "Don't use streams when you need checked exceptions or side effects.", yes: [2], no: [1, 3] },
  // Wrong: the opposite is said
  { type: 'says the opposite', q: H, a: 'equals does not finds the exact key inside the bucket', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: H, a: "equals doesn't find the key in the bucket", yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: H, a: 'equals doesnt find the exact key', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: H, a: 'It never uses the hash to pick a bucket.', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: H, a: 'The table is not doubled when it passes the load factor.', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: H, a: 'Lookup is not O(1) and not O(log n).', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'says the opposite', q: R, a: 'Rebase is always safe on shared branches.', yes: [], no: [1, 2, 3, 4] },
  { type: 'says the opposite', q: R, a: 'You can rebase a public branch at any time.', yes: [], no: [1, 2, 3, 4] },
  { type: 'says the opposite', q: R, a: 'Rebase does not rewrite commits and the history is not linear.', yes: [], no: [1, 2, 3, 4] },
  { type: 'says the opposite', q: C, a: "Containers don't use namespaces or cgroups.", yes: [], no: [1, 2, 3, 4] },
  { type: 'says the opposite', q: C, a: 'VMs do not isolate more strongly.', yes: [], no: [1, 2, 3, 4] },
  // Wrong: stray or listed words
  { type: 'stray words', q: H, a: 'apple tree', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'stray words', q: H, a: 'equals', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'stray words', q: H, a: 'Two plus two equals four.', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'stray words', q: H, a: 'I made a list of things and put a bucket under the tree.', yes: [], no: [1, 3, 4, 5] },
  { type: 'stray words', q: R, a: 'We play squash after work.', yes: [], no: [1, 2, 3, 4] },
  { type: 'stray words', q: R, a: 'I shared the news and read some history.', yes: [], no: [1, 2, 3, 4] },
  { type: 'stray words', q: C, a: 'I feel strongly about this.', yes: [], no: [1, 2, 3, 4] },
  { type: 'stray words', q: T, a: 'I went there once.', yes: [], no: [1, 2, 3] },
  { type: 'far apart', q: H, a: 'I keep a list of jobs. I like coffee. I also enjoy music. My garden has a tree.', yes: [], no: [1, 2, 3, 4, 5] },
  // Wrong: no real answer
  { type: 'question repeated', q: H, a: 'How does a HashMap work internally?', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'question repeated', q: R, a: 'Merge or rebase? It depends if you merge or rebase.', yes: [], no: [1, 2, 3, 4] },
  { type: 'question repeated', q: C, a: 'A container is different from a virtual machine.', yes: [], no: [1, 2, 3, 4] },
  { type: 'off topic', q: H, a: 'I like working in teams and I am a fast learner.', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'off topic', q: H, a: '', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'off topic', q: R, a: "I don't know.", yes: [], no: [1, 2, 3, 4] },
  // Wrong facts
  { type: 'wrong facts', q: H, a: 'A HashMap keeps its keys sorted in a linked list and searches from the start each time, so lookup is always O(n).', yes: [], no: [1, 2, 3, 4, 5] },
  { type: 'wrong facts', q: R, a: 'They are the same. Rebase is always safe on shared branches and merge deletes the history.', yes: [], no: [1, 2, 3, 4] },
  { type: 'right words, wrong meaning', limit: true, q: R, a: 'Merge rewrites commits for a linear history. Rebase keeps the history as it happened with a merge commit.', yes: [], no: [1, 2] },
  { type: 'right words, wrong meaning', limit: true, q: C, a: 'Containers run their own OS and VMs share the host kernel.', yes: [], no: [1] },
  { type: 'right words, wrong meaning', limit: true, q: H, a: 'Average lookup is O(log n) and the worst case is O(1).', yes: [], no: [5] },
];

const demo = parseContent([{ name: 'demo', text: QUESTIONS }]).topics[0].questions;

for (const type of new Set(CASES.filter(c => !c.limit).map(c => c.type))) {
  test(`scoring: ${type}`, () => {
    for (const c of CASES.filter(x => x.type === type)) {
      const got = matchPoints(demo[c.q].points, c.a, demo[c.q].text);
      for (const i of c.yes) assert.ok(got[i - 1], `point ${i} should be ticked for: ${c.a}`);
      for (const i of c.no) assert.ok(!got[i - 1], `point ${i} should not be ticked for: ${c.a}`);
    }
  });
}

test('unsure points say why, and stray words are not mentioned', () => {
  const look = a => checkPoints(demo[H].points, a, demo[H].text);
  assert.equal(look('equals does not find the exact key inside the bucket')[2].state, 'check');
  assert.match(look('equals does not find the exact key inside the bucket')[2].note, /opposite/);
  assert.match(look('Collisions go in a linked list.')[1].note, /"linked list", but not "red-black tree"/);
  assert.deepEqual(look('apple tree').map(c => c.state), ['no', 'no', 'no', 'no', 'no']);
});
