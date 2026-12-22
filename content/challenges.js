// Coding challenges.
// type 'js'   : runs in the browser. `tests` can use test(name, fn), eq(actual, expected) and sleep(ms).
// type 'sql'  : runs on SQLite in the browser, against the tables in SQL_SETUP. Your rows are compared with the solution's.
// type 'write': no runner (Go, Java, Python). Write it, then score yourself against `checks`.

export const SQL_TABLES = [
  ['scanners', 'id, name, zone'],
  ['parcels', 'id, code, item'],
  ['scans', 'id, scanner_id, parcel_id, scanned_at, battery'],
  ['engineers', 'id, name, team, salary, manager_id'],
  ['work_orders', 'id, vehicle, engineer_id, status, hours, opened_on'],
];

export const SQL_SETUP = `
CREATE TABLE scanners(id INTEGER PRIMARY KEY, name TEXT, zone TEXT);
INSERT INTO scanners VALUES (1,'S1','dock'),(2,'S2','dock'),(3,'S3','aisle'),(4,'S4','office');
CREATE TABLE parcels(id INTEGER PRIMARY KEY, code TEXT, item TEXT);
INSERT INTO parcels VALUES (1,'P001','lamp'),(2,'P002','chair'),(3,'P003','mug'),(4,'P004','lamp'),(5,'P005','clock');
CREATE TABLE scans(id INTEGER PRIMARY KEY, scanner_id INT, parcel_id INT, scanned_at TEXT, battery INT);
INSERT INTO scans VALUES
(1,1,1,'2026-12-01 08:00:00',50),(2,1,1,'2026-12-01 08:00:02',48),(3,3,1,'2026-12-01 09:10:00',61),
(4,2,2,'2026-12-01 08:05:00',55),(5,3,2,'2026-12-01 08:30:00',70),(6,1,3,'2026-12-01 10:00:00',44),
(7,1,3,'2026-12-02 10:00:00',47),(8,2,4,'2026-12-02 11:00:00',66),(9,3,4,'2026-12-02 11:30:00',52),
(10,3,4,'2026-12-02 11:30:01',51);
CREATE TABLE engineers(id INTEGER PRIMARY KEY, name TEXT, team TEXT, salary INT, manager_id INT);
INSERT INTO engineers VALUES (1,'Asha','repair',900,NULL),(2,'Ben','repair',700,1),(3,'Chen','repair',700,1),
(4,'Dilan','service',950,1),(5,'Eva','service',800,4),(6,'Farah','service',600,4),(7,'Gita','parts',500,1);
CREATE TABLE work_orders(id INTEGER PRIMARY KEY, vehicle TEXT, engineer_id INT, status TEXT, hours REAL, opened_on TEXT);
INSERT INTO work_orders VALUES (1,'V-101',2,'closed',5,'2026-11-01'),(2,'V-101',3,'closed',3,'2026-11-03'),
(3,'V-102',5,'open',8,'2026-11-05'),(4,'V-102',5,'closed',2,'2026-11-09'),(5,'V-103',6,'closed',7,'2026-11-10'),
(6,'V-103',2,'open',4,'2026-11-12'),(7,'V-101',5,'closed',6,'2026-11-15');
`;

export const CHALLENGES = [
  // ---------- JavaScript ----------
  { id: 'two-sum', type: 'js', level: 1, topic: 'dsa', title: 'Two sum',
    prompt: 'Return the indexes of the two numbers that add up to `target`, smaller index first. There is exactly one answer. Aim for O(n).',
    starter: 'function twoSum(nums, target) {\n  \n}',
    solution: 'function twoSum(nums, target) {\n  const seen = new Map(); // value -> index\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n}',
    tests: `test('basic', () => eq(twoSum([2,7,11,15], 9), [0,1]));
test('same value twice', () => eq(twoSum([3,3], 6), [0,1]));
test('negatives', () => eq(twoSum([-4,8,1,10], 6), [0,3]));` },
  { id: 'valid-brackets', type: 'js', level: 1, topic: 'dsa', title: 'Valid brackets',
    prompt: 'Return true if every `(`, `[` and `{` in the string is closed in the right order.',
    starter: 'function isValid(s) {\n  \n}',
    solution: "function isValid(s) {\n  const pairs = { ')': '(', ']': '[', '}': '{' };\n  const stack = [];\n  for (const c of s) {\n    if (c in pairs) {\n      if (stack.pop() !== pairs[c]) return false;\n    } else {\n      stack.push(c);\n    }\n  }\n  return stack.length === 0;\n}",
    tests: `test('nested', () => eq(isValid('{[()]}'), true));
test('wrong order', () => eq(isValid('([)]'), false));
test('unclosed', () => eq(isValid('(('), false));
test('closing first', () => eq(isValid(']'), false));
test('empty', () => eq(isValid(''), true));` },
  { id: 'longest-unique', type: 'js', level: 2, topic: 'dsa', title: 'Longest substring without repeats',
    prompt: 'Return the length of the longest substring with no repeated character. Use a sliding window.',
    starter: 'function longestUnique(s) {\n  \n}',
    solution: 'function longestUnique(s) {\n  const last = new Map();\n  let start = 0, best = 0;\n  for (let i = 0; i < s.length; i++) {\n    if (last.has(s[i])) start = Math.max(start, last.get(s[i]) + 1);\n    last.set(s[i], i);\n    best = Math.max(best, i - start + 1);\n  }\n  return best;\n}',
    tests: `test('abcabcbb', () => eq(longestUnique('abcabcbb'), 3));
test('all the same', () => eq(longestUnique('bbbb'), 1));
test('window never moves back', () => eq(longestUnique('abba'), 2));
test('empty', () => eq(longestUnique(''), 0));` },
  { id: 'merge-intervals', type: 'js', level: 2, topic: 'dsa', title: 'Merge intervals',
    prompt: 'Merge overlapping `[start, end]` intervals and return them sorted by start. Intervals that touch also merge. Think of reads that belong to one visit at a dock door.',
    starter: 'function merge(intervals) {\n  \n}',
    solution: 'function merge(intervals) {\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out = [];\n  for (const [s, e] of sorted) {\n    const last = out[out.length - 1];\n    if (last && s <= last[1]) last[1] = Math.max(last[1], e);\n    else out.push([s, e]);\n  }\n  return out;\n}',
    tests: `test('overlap', () => eq(merge([[1,3],[2,6],[8,10]]), [[1,6],[8,10]]));
test('touching', () => eq(merge([[1,4],[4,5]]), [[1,5]]));
test('unsorted and contained', () => eq(merge([[5,6],[1,10]]), [[1,10]]));
test('empty', () => eq(merge([]), []));` },
  { id: 'lru', type: 'js', level: 2, topic: 'dsa', title: 'LRU cache',
    prompt: 'Build `LRUCache(capacity)` with `get(key)` (returns -1 if missing) and `put(key, value)`, both O(1). When full, drop the least recently used key.',
    starter: 'class LRUCache {\n  constructor(capacity) {\n    \n  }\n  get(key) {\n    \n  }\n  put(key, value) {\n    \n  }\n}',
    solution: '// A Map keeps insertion order, so the first key is the oldest.\nclass LRUCache {\n  constructor(capacity) {\n    this.capacity = capacity;\n    this.map = new Map();\n  }\n  get(key) {\n    if (!this.map.has(key)) return -1;\n    const value = this.map.get(key);\n    this.map.delete(key);\n    this.map.set(key, value);\n    return value;\n  }\n  put(key, value) {\n    this.map.delete(key);\n    this.map.set(key, value);\n    if (this.map.size > this.capacity) this.map.delete(this.map.keys().next().value);\n  }\n}',
    tests: `test('drops the oldest', () => { const c = new LRUCache(2); c.put(1,1); c.put(2,2); c.put(3,3); eq([c.get(1),c.get(2),c.get(3)], [-1,2,3]); });
test('get refreshes a key', () => { const c = new LRUCache(2); c.put(1,1); c.put(2,2); c.get(1); c.put(3,3); eq([c.get(1),c.get(2)], [1,-1]); });
test('put updates a key', () => { const c = new LRUCache(2); c.put(1,1); c.put(1,9); c.put(2,2); eq([c.get(1),c.get(2)], [9,2]); });` },
  { id: 'debounce', type: 'js', level: 1, topic: 'js', title: 'Debounce',
    prompt: 'Return a function that calls `fn` only after `ms` milliseconds without another call, using the latest arguments.',
    starter: 'function debounce(fn, ms) {\n  \n}',
    solution: 'function debounce(fn, ms) {\n  let timer;\n  return function (...args) {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn.apply(this, args), ms);\n  };\n}',
    tests: `test('only the last call runs', async () => { const got = []; const d = debounce(x => got.push(x), 30); d(1); d(2); d(3); await sleep(80); eq(got, [3]); });
test('runs again after a pause', async () => { const got = []; const d = debounce(x => got.push(x), 20); d(1); await sleep(60); d(2); await sleep(60); eq(got, [1,2]); });` },
  { id: 'promise-pool', type: 'js', level: 3, topic: 'js', title: 'Limit concurrency',
    prompt: '`pool(tasks, limit)` takes functions that return promises. Run at most `limit` at once and resolve to the results in the original order.',
    starter: 'async function pool(tasks, limit) {\n  \n}',
    solution: 'async function pool(tasks, limit) {\n  const results = new Array(tasks.length);\n  let next = 0;\n  async function worker() {\n    while (next < tasks.length) {\n      const i = next++; // safe: no await between read and increment\n      results[i] = await tasks[i]();\n    }\n  }\n  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));\n  return results;\n}',
    tests: `test('order is kept', async () => eq(await pool([30,5,10].map(ms => async () => { await sleep(ms); return ms; }), 2), [30,5,10]));
test('limit is respected and used', async () => { let now = 0, max = 0; const t = () => async () => { now++; max = Math.max(max, now); await sleep(10); now--; }; await pool(Array.from({length: 8}, t), 3); eq(max, 3); });
test('no tasks', async () => eq(await pool([], 3), []));` },
  { id: 'retry-backoff', type: 'js', level: 2, topic: 'micro', title: 'Retry with backoff',
    prompt: '`retry(fn, {retries, baseMs, isRetryable})` calls `fn`. On a retryable error it waits a random time up to `baseMs * 2^attempt` and tries again, at most `retries` more times. Otherwise it throws the error. This is called full jitter.',
    starter: 'async function retry(fn, { retries, baseMs, isRetryable }) {\n  \n}',
    solution: 'async function retry(fn, { retries, baseMs, isRetryable }) {\n  for (let attempt = 0; ; attempt++) {\n    try {\n      return await fn();\n    } catch (err) {\n      if (attempt >= retries || !isRetryable(err)) throw err;\n      const wait = Math.random() * baseMs * 2 ** attempt;\n      await new Promise(r => setTimeout(r, wait));\n    }\n  }\n}',
    tests: `const opts = { retries: 2, baseMs: 2, isRetryable: e => e.message !== '400' };
test('succeeds on the third try', async () => { let n = 0; eq(await retry(async () => { if (++n < 3) throw new Error('503'); return 'ok'; }, opts), 'ok'); eq(n, 3); });
test('gives up after the retries', async () => { let n = 0, msg; try { await retry(async () => { n++; throw new Error('503'); }, opts); } catch (e) { msg = e.message; } eq([n, msg], [3, '503']); });
test('does not retry a 400', async () => { let n = 0; try { await retry(async () => { n++; throw new Error('400'); }, opts); } catch {} eq(n, 1); });` },
  { id: 'token-bucket', type: 'js', level: 2, topic: 'sysdesign', title: 'Token bucket rate limiter',
    prompt: 'Build `TokenBucket(capacity, perSecond, now)`. It starts full and refills over time. `allow()` uses one token and returns true, or returns false. `now()` returns milliseconds, so tests control the clock.',
    starter: 'class TokenBucket {\n  constructor(capacity, perSecond, now) {\n    \n  }\n  allow() {\n    \n  }\n}',
    solution: 'class TokenBucket {\n  constructor(capacity, perSecond, now) {\n    Object.assign(this, { capacity, perSecond, now, tokens: capacity, last: now() });\n  }\n  allow() {\n    const t = this.now();\n    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.perSecond);\n    this.last = t;\n    if (this.tokens < 1) return false;\n    this.tokens -= 1;\n    return true;\n  }\n}',
    tests: `test('burst, then refused', () => { const b = new TokenBucket(2, 1, () => 0); eq([b.allow(), b.allow(), b.allow()], [true, true, false]); });
test('refills with time', () => { let t = 0; const b = new TokenBucket(1, 2, () => t); b.allow(); t = 250; const early = b.allow(); t = 500; eq([early, b.allow()], [false, true]); });
test('never above capacity', () => { let t = 0; const b = new TokenBucket(2, 10, () => t); t = 60000; eq([b.allow(), b.allow(), b.allow()], [true, true, false]); });` },
  { id: 'breaker', type: 'js', level: 3, topic: 'micro', title: 'Circuit breaker',
    prompt: 'Build `Breaker(threshold, cooldownMs, now)` with `call(fn)` (sync). After `threshold` failures in a row it opens and `call` throws `Error("open")` without running fn. After the cooldown one trial runs: success closes it, failure opens it again. Errors from fn are rethrown.',
    starter: 'class Breaker {\n  constructor(threshold, cooldownMs, now) {\n    \n  }\n  call(fn) {\n    \n  }\n}',
    solution: "class Breaker {\n  constructor(threshold, cooldownMs, now) {\n    Object.assign(this, { threshold, cooldownMs, now, failures: 0, openedAt: null });\n  }\n  call(fn) {\n    const trial = this.openedAt !== null;\n    if (trial && this.now() - this.openedAt < this.cooldownMs) throw new Error('open');\n    try {\n      const result = fn();\n      this.failures = 0;\n      this.openedAt = null;\n      return result;\n    } catch (err) {\n      this.failures++;\n      if (trial || this.failures >= this.threshold) this.openedAt = this.now();\n      throw err;\n    }\n  }\n}",
    tests: `const fail = () => { throw new Error('down'); };
const msg = f => { try { return f(); } catch (e) { return e.message; } };
test('opens after the threshold', () => { let ran = 0; const b = new Breaker(2, 100, () => 0); msg(() => b.call(fail)); msg(() => b.call(fail)); eq([msg(() => b.call(() => { ran++; return 'ok'; })), ran], ['open', 0]); });
test('a success resets the count', () => { const b = new Breaker(2, 100, () => 0); msg(() => b.call(fail)); b.call(() => 1); msg(() => b.call(fail)); eq(msg(() => b.call(() => 'ok')), 'ok'); });
test('trial success closes it', () => { let t = 0; const b = new Breaker(1, 100, () => t); msg(() => b.call(fail)); t = 100; eq([msg(() => b.call(() => 'ok')), msg(() => b.call(() => 'ok'))], ['ok', 'ok']); });
test('trial failure opens it again', () => { let t = 0; const b = new Breaker(3, 100, () => t); for (let i = 0; i < 3; i++) msg(() => b.call(fail)); t = 100; eq(msg(() => b.call(fail)), 'down'); eq(msg(() => b.call(() => 'ok')), 'open'); });` },
  { id: 'rrf', type: 'js', level: 2, topic: 'rag', title: 'Reciprocal Rank Fusion',
    prompt: '`rrf(lists, k = 60)` takes ranked lists of IDs. Each ID scores the sum of `1 / (k + rank)`, with ranks from 1. Return the IDs by score, highest first. Hybrid search uses this to combine keyword and vector results.',
    starter: 'function rrf(lists, k = 60) {\n  \n}',
    solution: 'function rrf(lists, k = 60) {\n  const scores = new Map();\n  for (const list of lists)\n    list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));\n  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);\n}',
    tests: `test('in both lists beats one first place', () => eq(rrf([['a','b'],['c','b']])[0], 'b'));
test('single list keeps its order', () => eq(rrf([['x','y','z']]), ['x','y','z']));
test('every id is returned once', () => eq(rrf([['a','b'],['b','c']]).sort(), ['a','b','c']));` },
  { id: 'sse-parser', type: 'js', level: 3, topic: 'node', title: 'Streaming SSE parser',
    prompt: 'Chunks from a stream can split an event anywhere. `createParser(onData)` returns a function you call with each text chunk. Call `onData` once per complete event with its `data:` text. Events end with a blank line (`\\n\\n`). Assume one data line per event.',
    starter: 'function createParser(onData) {\n  \n}',
    solution: "function createParser(onData) {\n  let buffer = '';\n  return chunk => {\n    buffer += chunk;\n    let end;\n    while ((end = buffer.indexOf('\\n\\n')) !== -1) {\n      const event = buffer.slice(0, end);\n      buffer = buffer.slice(end + 2);\n      for (const line of event.split('\\n'))\n        if (line.startsWith('data:')) onData(line.slice(5).trimStart());\n    }\n  };\n}",
    tests: `const run = chunks => { const out = []; const p = createParser(d => out.push(d)); chunks.forEach(c => p(c)); return out; };
test('two events in one chunk', () => eq(run(['data: a\\n\\ndata: b\\n\\n']), ['a','b']));
test('split anywhere', () => eq(run(['da','ta: hel','lo\\n','\\nda','ta: x\\n\\n']), ['hello','x']));
test('incomplete event is held', () => eq(run(['data: a\\n\\ndata: b']), ['a']));
test('other lines are ignored', () => eq(run(['event: token\\ndata: t\\n\\n']), ['t']));` },
  { id: 'topic-match', type: 'js', level: 3, topic: 'messaging', title: 'RabbitMQ topic matching',
    prompt: 'Return true if a routing key matches a binding pattern. Words are separated by dots. `*` is exactly one word and `#` is zero or more words.',
    starter: 'function matches(pattern, key) {\n  \n}',
    solution: "function matches(pattern, key) {\n  const p = pattern.split('.'), k = key.split('.');\n  const go = (i, j) => {\n    if (i === p.length) return j === k.length;\n    if (p[i] === '#') return go(i + 1, j) || (j < k.length && go(i, j + 1));\n    return j < k.length && (p[i] === '*' || p[i] === k[j]) && go(i + 1, j + 1);\n  };\n  return go(0, 0);\n}",
    tests: `test('star is one word', () => eq([matches('order.*.created','order.eu.created'), matches('order.*.created','order.created')], [true,false]));
test('hash is zero or more', () => eq([matches('order.#','order'), matches('order.#','order.a.b')], [true,true]));
test('hash in the middle', () => eq([matches('a.#.z','a.b.c.z'), matches('a.#.z','a.b.c')], [true,false]));
test('exact', () => eq([matches('a.b','a.b'), matches('a.b','a.c')], [true,false]));` },
  { id: 'shortest-path', type: 'js', level: 2, topic: 'dsa', title: 'Shortest path in a grid',
    prompt: 'In a grid of 0 (free) and 1 (wall), return the number of steps from the top left to the bottom right, moving in four directions, or -1. Both corners are free.',
    starter: 'function shortestPath(grid) {\n  \n}',
    solution: 'function shortestPath(grid) {\n  const rows = grid.length, cols = grid[0].length;\n  const seen = grid.map(r => r.map(Boolean));\n  let level = [[0, 0]], steps = 0;\n  seen[0][0] = true;\n  while (level.length) {\n    const next = [];\n    for (const [r, c] of level) {\n      if (r === rows - 1 && c === cols - 1) return steps;\n      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {\n        const y = r + dr, x = c + dc;\n        if (y < 0 || x < 0 || y >= rows || x >= cols || seen[y][x]) continue;\n        seen[y][x] = true;\n        next.push([y, x]);\n      }\n    }\n    level = next;\n    steps++;\n  }\n  return -1;\n}',
    tests: `test('open grid', () => eq(shortestPath([[0,0],[0,0]]), 2));
test('around a wall', () => eq(shortestPath([[0,1,0],[0,1,0],[0,0,0]]), 4));
test('blocked', () => eq(shortestPath([[0,1],[1,0]]), -1));
test('one cell', () => eq(shortestPath([[0]]), 0));` },
  { id: 'binary-search', type: 'js', level: 1, topic: 'dsa', title: 'Binary search',
    prompt: 'Return the index of `target` in the sorted array `nums`, or -1 if it is missing. All values are different. Aim for O(log n).',
    starter: 'function search(nums, target) {\n  \n}',
    solution: 'function search(nums, target) {\n  let low = 0, high = nums.length - 1; // both ends are included\n  while (low <= high) {\n    const mid = Math.floor((low + high) / 2);\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) low = mid + 1;\n    else high = mid - 1;\n  }\n  return -1;\n}',
    tests: `test('middle, first and last', () => eq([search([1,3,5,7,9], 5), search([1,3,5,7,9], 1), search([1,3,5,7,9], 9)], [2,0,4]));
test('missing', () => eq([search([1,3,5], 4), search([1,3,5], 0), search([1,3,5], 6)], [-1,-1,-1]));
test('empty and single', () => eq([search([], 1), search([2], 2), search([2], 3)], [-1,0,-1]));
test('looks at few elements', () => { let reads = 0; const nums = new Proxy(Array.from({length: 1000}, (_, i) => i), { get(t, k) { if (typeof k === 'string' && /^[0-9]+$/.test(k)) reads++; return t[k]; } }); eq(search(nums, 999), 999); if (reads > 60) throw new Error('read ' + reads + ' of 1000 elements, so it is not halving the range'); });` },
  { id: 'first-at-least', type: 'js', level: 2, topic: 'dsa', title: 'First value at or above a target',
    prompt: 'In the sorted array `nums`, return the index of the first value that is at least `target`. Values can repeat. If there is none, return `nums.length`. Use binary search. The same idea finds the first read after a given time.',
    starter: 'function firstAtLeast(nums, target) {\n  \n}',
    solution: 'function firstAtLeast(nums, target) {\n  let low = 0, high = nums.length; // the answer is always between low and high\n  while (low < high) {\n    const mid = Math.floor((low + high) / 2);\n    if (nums[mid] >= target) high = mid; // mid could be the answer, so keep it\n    else low = mid + 1;\n  }\n  return low;\n}',
    tests: `test('between two values', () => eq(firstAtLeast([1,3,5,7], 4), 2));
test('first of the repeats', () => eq(firstAtLeast([1,2,2,2,3], 2), 1));
test('before the start and past the end', () => eq([firstAtLeast([5,6], 1), firstAtLeast([5,6], 9)], [0,2]));
test('empty', () => eq(firstAtLeast([], 1), 0));
test('looks at few elements', () => { let reads = 0; const nums = new Proxy(Array(1000).fill(7), { get(t, k) { if (typeof k === 'string' && /^[0-9]+$/.test(k)) reads++; return t[k]; } }); eq(firstAtLeast(nums, 7), 0); if (reads > 60) throw new Error('read ' + reads + ' of 1000 elements, so it is not halving the range'); });` },
  { id: 'reverse-list', type: 'js', level: 1, topic: 'dsa', title: 'Reverse a linked list',
    prompt: 'Each node is `{ val, next }`, and the last `next` is null. Reverse the list by changing the `next` links, and return the new first node. An empty list is null.',
    starter: 'function reverseList(head) {\n  \n}',
    solution: 'function reverseList(head) {\n  let previous = null;\n  while (head) {\n    const next = head.next; // keep it before the link changes\n    head.next = previous;\n    previous = head;\n    head = next;\n  }\n  return previous;\n}',
    tests: `const makeList = vals => vals.reduceRight((next, val) => ({ val, next }), null);
const listValues = node => { const out = []; while (node && out.length < 100) { out.push(node.val); node = node.next; } return out; };
test('three nodes', () => eq(listValues(reverseList(makeList([1,2,3]))), [3,2,1]));
test('one node', () => eq(listValues(reverseList(makeList([1]))), [1]));
test('empty', () => eq(reverseList(null), null));
test('reuses the same nodes', () => { const head = makeList([1,2]); const second = head.next; eq(reverseList(head) === second, true); });` },
  { id: 'has-cycle', type: 'js', level: 2, topic: 'dsa', title: 'Find a cycle in a linked list',
    prompt: 'Each node is `{ val, next }`. Return true if following `next` never reaches null. Use O(1) extra space, so no Set, and leave the nodes unchanged.',
    starter: 'function hasCycle(head) {\n  \n}',
    solution: 'function hasCycle(head) {\n  let slow = head, fast = head;\n  while (fast && fast.next) {\n    slow = slow.next;\n    fast = fast.next.next;\n    if (slow === fast) return true; // fast has caught up from behind\n  }\n  return false;\n}',
    tests: `const chain = (n, back) => { const nodes = Array.from({ length: n }, (_, i) => ({ val: i, next: null })); nodes.forEach((x, i) => { x.next = nodes[i + 1] ?? null; }); if (back !== undefined) nodes[n - 1].next = nodes[back]; return nodes[0] ?? null; };
test('no cycle', () => eq([hasCycle(chain(4)), hasCycle(chain(5))], [false, false]));
test('cycle to the start and to the middle', () => eq([hasCycle(chain(4, 0)), hasCycle(chain(5, 2))], [true, true]));
test('one node', () => eq([hasCycle(chain(1)), hasCycle(chain(1, 0))], [false, true]));
test('same values are not a cycle', () => eq(hasCycle({ val: 1, next: { val: 1, next: null } }), false));
test('empty', () => eq(hasCycle(null), false));` },
  { id: 'tree-depth', type: 'js', level: 1, topic: 'dsa', title: 'Depth of a binary tree',
    prompt: 'Each node is `{ val, left, right }`, and a missing child is null. Return the number of nodes on the longest path from the root down to a leaf. An empty tree is null and has depth 0.',
    starter: 'function maxDepth(root) {\n  \n}',
    solution: 'function maxDepth(root) {\n  if (!root) return 0;\n  return 1 + Math.max(maxDepth(root.left), maxDepth(root.right));\n}',
    tests: `const node = (val, left = null, right = null) => ({ val, left, right });
test('balanced', () => eq(maxDepth(node(1, node(2), node(3))), 2));
test('deeper on the left', () => eq(maxDepth(node(1, node(2, node(4)), node(3))), 3));
test('only right children', () => eq(maxDepth(node(1, null, node(2, null, node(3)))), 3));
test('one node and empty', () => eq([maxDepth(node(1)), maxDepth(null)], [1, 0]));` },
  { id: 'level-order', type: 'js', level: 2, topic: 'dsa', title: 'Tree level by level',
    prompt: 'Each node is `{ val, left, right }`. Return the values one level at a time, from left to right, such as `[[1], [2, 3], [4]]`. An empty tree gives an empty array.',
    starter: 'function levelOrder(root) {\n  \n}',
    solution: 'function levelOrder(root) {\n  const out = [];\n  let level = root ? [root] : [];\n  while (level.length) {\n    out.push(level.map(n => n.val));\n    level = level.flatMap(n => [n.left, n.right]).filter(Boolean);\n  }\n  return out;\n}',
    tests: `const node = (val, left = null, right = null) => ({ val, left, right });
test('three levels', () => eq(levelOrder(node(1, node(2, node(4)), node(3))), [[1],[2,3],[4]]));
test('left before right across parents', () => eq(levelOrder(node(1, node(2, null, node(5)), node(3, node(6)))), [[1],[2,3],[5,6]]));
test('a value of 0 is kept', () => eq(levelOrder(node(0, node(0))), [[0],[0]]));
test('empty', () => eq(levelOrder(null), []));` },
  { id: 'valid-bst', type: 'js', level: 2, topic: 'dsa', title: 'Is it a binary search tree?',
    prompt: 'Each node is `{ val, left, right }`. Return true if, for every node, all values in its left subtree are smaller and all values in its right subtree are larger. Equal values are not allowed.',
    starter: 'function isValidBst(root) {\n  \n}',
    solution: '// Checking only the direct children is not enough, so pass the allowed range down.\nfunction isValidBst(root, low = -Infinity, high = Infinity) {\n  if (!root) return true;\n  if (root.val <= low || root.val >= high) return false;\n  return isValidBst(root.left, low, root.val) && isValidBst(root.right, root.val, high);\n}',
    tests: `const node = (val, left = null, right = null) => ({ val, left, right });
test('valid', () => eq(isValidBst(node(5, node(3, node(1), node(4)), node(8))), true));
test('wrong child', () => eq(isValidBst(node(5, node(6), node(8))), false));
test('wrong deeper down', () => eq(isValidBst(node(5, node(3), node(8, node(4), node(9)))), false));
test('equal values', () => eq(isValidBst(node(5, node(5))), false));
test('zero and negative values', () => eq(isValidBst(node(0, node(-2), node(1))), true));
test('empty', () => eq(isValidBst(null), true));` },
  { id: 'min-heap', type: 'js', level: 3, topic: 'dsa', title: 'Min-heap',
    prompt: 'Build `MinHeap` with `push(value)`, `pop()` and `size()`. `pop` removes and returns the smallest value, or undefined when empty. Both must be O(log n), so don\'t sort. In an array, the children of `i` are at `2i + 1` and `2i + 2`.',
    starter: 'class MinHeap {\n  constructor() {\n    \n  }\n  push(value) {\n    \n  }\n  pop() {\n    \n  }\n  size() {\n    \n  }\n}',
    solution: 'class MinHeap {\n  constructor() {\n    this.a = [];\n  }\n  size() {\n    return this.a.length;\n  }\n  push(value) {\n    const a = this.a;\n    let i = a.push(value) - 1;\n    while (i > 0) { // move it up while its parent is larger\n      const parent = (i - 1) >> 1;\n      if (a[parent] <= a[i]) break;\n      [a[parent], a[i]] = [a[i], a[parent]];\n      i = parent;\n    }\n  }\n  pop() {\n    const a = this.a, top = a[0], last = a.pop();\n    if (a.length === 0) return top;\n    a[0] = last;\n    let i = 0;\n    while (true) { // move it down, swapping with the smaller child\n      let small = i;\n      for (const child of [2 * i + 1, 2 * i + 2])\n        if (child < a.length && a[child] < a[small]) small = child;\n      if (small === i) return top;\n      [a[small], a[i]] = [a[i], a[small]];\n      i = small;\n    }\n  }\n}',
    tests: `const drain = h => { const out = []; while (h.size() > 0 && out.length < 100000) out.push(h.pop()); return out; };
const fill = vals => { const h = new MinHeap(); vals.forEach(v => h.push(v)); return h; };
test('comes out in order', () => eq(drain(fill([5,3,8,1,9,2])), [1,2,3,5,8,9]));
test('repeats and negatives', () => eq(drain(fill([2,-1,2,0,-1])), [-1,-1,0,2,2]));
test('push after pop', () => { const h = fill([4,2]); const first = h.pop(); h.push(1); eq([first, h.pop(), h.pop()], [2,1,4]); });
test('empty', () => { const h = new MinHeap(); eq([h.size(), h.pop() === undefined, h.size()], [0, true, 0]); });
test('many values', () => { const vals = Array.from({ length: 20000 }, (_, i) => (i * 7919) % 20011); eq(drain(fill(vals)), [...vals].sort((a, b) => a - b)); });` },
  { id: 'climb-stairs', type: 'js', level: 1, topic: 'dsa', title: 'Climbing stairs',
    prompt: 'You climb 1 or 2 steps at a time. Return how many different ways there are to climb `n` steps, for `n` of 1 or more. Plain recursion is too slow for `n = 70`, so reuse earlier results.',
    starter: 'function climbStairs(n) {\n  \n}',
    solution: '// The last move came from step n - 1 or n - 2, so ways(n) = ways(n - 1) + ways(n - 2).\nfunction climbStairs(n) {\n  let before = 1, current = 1;\n  for (let i = 2; i <= n; i++) [before, current] = [current, before + current];\n  return current;\n}',
    tests: `test('small', () => eq([1,2,3,4,5].map(n => climbStairs(n)), [1,2,3,5,8]));
test('large', () => eq([climbStairs(45), climbStairs(70)], [1836311903, 308061521170129]));` },
  { id: 'coin-change', type: 'js', level: 2, topic: 'dsa', title: 'Fewest coins',
    prompt: 'Return the fewest coins from `coins` that add up to `amount`, or -1 if it can\'t be done. You can use each coin as often as you like. Taking the largest coin first doesn\'t always work.',
    starter: 'function coinChange(coins, amount) {\n  \n}',
    solution: 'function coinChange(coins, amount) {\n  const best = [0]; // best[a] = fewest coins that make a\n  for (let a = 1; a <= amount; a++) {\n    best[a] = Infinity;\n    for (const c of coins)\n      if (c <= a) best[a] = Math.min(best[a], best[a - c] + 1);\n  }\n  return best[amount] === Infinity ? -1 : best[amount];\n}',
    tests: `test('basic', () => eq(coinChange([1,2,5], 11), 3));
test('largest first is wrong', () => eq(coinChange([1,3,4], 6), 2));
test('impossible', () => eq(coinChange([2], 3), -1));
test('nothing to pay', () => eq(coinChange([1], 0), 0));
test('large', () => eq(coinChange([1,5,10,25], 999), 45));` },

  // ---------- SQL ----------
  { id: 'sql-never-read', type: 'sql', level: 1, topic: 'sql', title: 'Parcels never scanned',
    prompt: 'List the `code` of every parcel that has no scans.',
    solution: 'SELECT t.code\nFROM parcels t\nLEFT JOIN scans r ON r.parcel_id = t.id\nWHERE r.id IS NULL;' },
  { id: 'sql-zone-count', type: 'sql', level: 1, topic: 'sql', title: 'Scans per zone, zeros included',
    prompt: 'Return `zone` and the number of scans in it, including zones with none. Most scans first, then zone name.', ordered: true,
    solution: 'SELECT rd.zone, COUNT(r.id) AS scans\nFROM scanners rd\nLEFT JOIN scans r ON r.scanner_id = rd.id\nGROUP BY rd.zone\nORDER BY scans DESC, rd.zone;' },
  { id: 'sql-latest', type: 'sql', level: 2, topic: 'sql', title: 'Latest location of each parcel',
    prompt: 'For every parcel that was scanned, return `code`, the `zone` of its latest scan, and `scanned_at`.',
    solution: 'WITH ranked AS (\n  SELECT r.*, ROW_NUMBER() OVER (PARTITION BY parcel_id ORDER BY scanned_at DESC) AS rn\n  FROM scans r\n)\nSELECT t.code, rd.zone, x.scanned_at\nFROM ranked x\nJOIN parcels t ON t.id = x.parcel_id\nJOIN scanners rd ON rd.id = x.scanner_id\nWHERE x.rn = 1;' },
  { id: 'sql-dedupe', type: 'sql', level: 3, topic: 'sql', title: 'Drop repeated scans',
    prompt: 'Return the `id` of each scan, except those where the same parcel was scanned by the same scanner within the previous 5 seconds. Hint: LAG, and `strftime(\'%s\', scanned_at)` for seconds.',
    solution: "WITH x AS (\n  SELECT id, scanned_at,\n         LAG(scanned_at) OVER (PARTITION BY parcel_id, scanner_id ORDER BY scanned_at) AS prev\n  FROM scans\n)\nSELECT id FROM x\nWHERE prev IS NULL\n   OR strftime('%s', scanned_at) - strftime('%s', prev) > 5;" },
  { id: 'sql-top2', type: 'sql', level: 2, topic: 'sql', title: 'Top two salaries per team',
    prompt: 'Return `team`, `name`, `salary` for engineers whose salary is among the two highest distinct salaries in their team.',
    solution: 'SELECT team, name, salary FROM (\n  SELECT team, name, salary,\n         DENSE_RANK() OVER (PARTITION BY team ORDER BY salary DESC) AS rk\n  FROM engineers\n)\nWHERE rk <= 2;' },
  { id: 'sql-above-avg', type: 'sql', level: 2, topic: 'sql', title: 'Paid above the team average',
    prompt: 'Return `name` and `team` for engineers who earn more than their own team\'s average.',
    solution: 'SELECT name, team FROM (\n  SELECT name, team, salary, AVG(salary) OVER (PARTITION BY team) AS team_avg\n  FROM engineers\n)\nWHERE salary > team_avg;' },
  { id: 'sql-running', type: 'sql', level: 2, topic: 'sql', title: 'Running repair hours',
    prompt: 'For closed work orders return `vehicle`, `opened_on` and the running total of `hours` per vehicle. Sort by vehicle, then date.', ordered: true,
    solution: "SELECT vehicle, opened_on,\n       SUM(hours) OVER (PARTITION BY vehicle ORDER BY opened_on) AS running_hours\nFROM work_orders\nWHERE status = 'closed'\nORDER BY vehicle, opened_on;" },
  { id: 'sql-hierarchy', type: 'sql', level: 3, topic: 'sql', title: 'Everyone under a manager',
    prompt: 'Return `name` and `depth` for everyone below Asha, at any level. Direct reports have depth 1. Use a recursive CTE.',
    solution: "WITH RECURSIVE tree AS (\n  SELECT id, name, 0 AS depth FROM engineers WHERE name = 'Asha'\n  UNION ALL\n  SELECT e.id, e.name, t.depth + 1\n  FROM engineers e JOIN tree t ON e.manager_id = t.id\n)\nSELECT name, depth FROM tree WHERE depth > 0;" },

  // ---------- Go, Java, Python: write and self-check ----------
  { id: 'go-pool', type: 'write', lang: 'Go', level: 2, topic: 'goconc', title: 'Worker pool with cancellation',
    prompt: 'Write `func Process(ctx context.Context, jobs []Job, n int, do func(context.Context, Job) error) error`. Run n workers, stop on the first error or when ctx is cancelled, and leak nothing.',
    solution: 'func Process(ctx context.Context, jobs []Job, n int, do func(context.Context, Job) error) error {\n\tg, ctx := errgroup.WithContext(ctx)\n\tch := make(chan Job)\n\n\tg.Go(func() error {\n\t\tdefer close(ch)\n\t\tfor _, j := range jobs {\n\t\t\tselect {\n\t\t\tcase ch <- j:\n\t\t\tcase <-ctx.Done():\n\t\t\t\treturn ctx.Err()\n\t\t\t}\n\t\t}\n\t\treturn nil\n\t})\n\tfor range n {\n\t\tg.Go(func() error {\n\t\t\tfor j := range ch {\n\t\t\t\tif err := do(ctx, j); err != nil {\n\t\t\t\t\treturn err\n\t\t\t\t}\n\t\t\t}\n\t\t\treturn nil\n\t\t})\n\t}\n\treturn g.Wait()\n}',
    checks: ['The producer closes the channel, and only the producer', 'Sending selects on ctx.Done(), so it can\'t block forever', 'The first error cancels the other workers', 'It waits for every goroutine before returning', 'You can say how you would test it for races and leaks'] },
  { id: 'go-middleware', type: 'write', lang: 'Go', level: 1, topic: 'go', title: 'HTTP middleware',
    prompt: 'Write middleware that logs method, path, status and duration for each request, using only the standard library.',
    solution: 'type statusWriter struct {\n\thttp.ResponseWriter\n\tstatus int\n}\n\nfunc (w *statusWriter) WriteHeader(code int) {\n\tw.status = code\n\tw.ResponseWriter.WriteHeader(code)\n}\n\n// Unwrap lets http.ResponseController reach Flush for streaming.\nfunc (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }\n\nfunc Logging(next http.Handler) http.Handler {\n\treturn http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {\n\t\tstart := time.Now()\n\t\tsw := &statusWriter{ResponseWriter: w, status: http.StatusOK}\n\t\tnext.ServeHTTP(sw, r)\n\t\tslog.Info("request", "method", r.Method, "path", r.URL.Path,\n\t\t\t"status", sw.status, "duration", time.Since(start))\n\t})\n}',
    checks: ['Takes and returns http.Handler', 'Wraps ResponseWriter to capture the status', 'Defaults to 200 when WriteHeader isn\'t called', 'Still allows flushing for streamed responses', 'Logs no secrets or bodies'] },
  { id: 'java-bounded', type: 'write', lang: 'Java', level: 2, topic: 'jconc', title: 'Bounded blocking queue',
    prompt: 'Write `BoundedQueue<T>` with blocking `put` and `take`, using ReentrantLock and two Conditions.',
    solution: 'public class BoundedQueue<T> {\n    private final Deque<T> items = new ArrayDeque<>();\n    private final int capacity;\n    private final ReentrantLock lock = new ReentrantLock();\n    private final Condition notFull = lock.newCondition();\n    private final Condition notEmpty = lock.newCondition();\n\n    public BoundedQueue(int capacity) { this.capacity = capacity; }\n\n    public void put(T item) throws InterruptedException {\n        lock.lockInterruptibly();\n        try {\n            while (items.size() == capacity) notFull.await();\n            items.addLast(item);\n            notEmpty.signal();\n        } finally {\n            lock.unlock();\n        }\n    }\n\n    public T take() throws InterruptedException {\n        lock.lockInterruptibly();\n        try {\n            while (items.isEmpty()) notEmpty.await();\n            T item = items.removeFirst();\n            notFull.signal();\n            return item;\n        } finally {\n            lock.unlock();\n        }\n    }\n}',
    checks: ['Waits in a while loop, not an if', 'Unlocks in finally', 'Uses separate conditions for full and empty', 'Lets InterruptedException out', 'You can name the JDK class that does this (ArrayBlockingQueue)'] },
  { id: 'java-streams', type: 'write', lang: 'Java', level: 1, topic: 'java', title: 'Streams: group and total',
    prompt: 'From `List<Order>` (`record Order(String customer, String status, BigDecimal total)`), return a `Map<String, BigDecimal>` with the total of PAID orders per customer.',
    solution: 'Map<String, BigDecimal> totals = orders.stream()\n    .filter(o -> "PAID".equals(o.status()))\n    .collect(Collectors.groupingBy(\n        Order::customer,\n        Collectors.reducing(BigDecimal.ZERO, Order::total, BigDecimal::add)));',
    checks: ['Filters before grouping', 'Uses groupingBy with a downstream collector', 'Keeps BigDecimal, never double, for money', 'Handles a null status safely'] },
  { id: 'java-controller', type: 'write', lang: 'Java', level: 2, topic: 'spring', title: 'Idempotent create endpoint',
    prompt: 'Sketch a Spring `POST /orders` that takes an `Idempotency-Key` header and never creates the same order twice, even with two requests at the same moment.',
    solution: '@PostMapping("/orders")\npublic ResponseEntity<OrderDto> create(@RequestHeader("Idempotency-Key") String key,\n                                       @Valid @RequestBody CreateOrder body) {\n    try {\n        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(key, body));\n    } catch (DataIntegrityViolationException duplicate) {\n        // Another request with this key committed first: return its order.\n        return ResponseEntity.ok(service.findByKey(key));\n    }\n}\n\n// In the service. The orders table has a UNIQUE constraint on idempotency_key.\n@Transactional\npublic OrderDto create(String key, CreateOrder body) {\n    return mapper.toDto(orders.saveAndFlush(new Order(key, body)));\n}',
    checks: ['A unique constraint decides, not a check before the insert', 'The duplicate is caught outside the failed transaction', 'The input is validated', 'A repeat returns the original result', 'You can say what happens if the same key comes with a different body'] },
  { id: 'py-retry', type: 'write', lang: 'Python', level: 2, topic: 'python', title: 'Retry decorator',
    prompt: 'Write `@retry(times=3, exceptions=(TimeoutError,), base=0.2)` with exponential backoff and jitter.',
    solution: 'import functools, random, time\n\ndef retry(times=3, exceptions=(TimeoutError,), base=0.2):\n    def decorate(fn):\n        @functools.wraps(fn)\n        def wrapper(*args, **kwargs):\n            for attempt in range(times):\n                try:\n                    return fn(*args, **kwargs)\n                except exceptions:\n                    if attempt == times - 1:\n                        raise\n                    time.sleep(random.uniform(0, base * 2 ** attempt))\n        return wrapper\n    return decorate',
    checks: ['Three levels: arguments, function, wrapper', 'Uses functools.wraps', 'Re-raises after the last attempt', 'Catches only the listed exceptions', 'You can say how an async version differs'] },
  { id: 'py-train', type: 'write', lang: 'Python', level: 2, topic: 'dl', title: 'PyTorch training loop',
    prompt: 'Write one epoch of training and a validation function for a binary classifier.',
    solution: 'def train_epoch(model, loader, optimizer, loss_fn, device):\n    model.train()\n    total = 0.0\n    for x, y in loader:\n        x, y = x.to(device), y.float().to(device)\n        optimizer.zero_grad()\n        loss = loss_fn(model(x).squeeze(1), y)   # BCEWithLogitsLoss\n        loss.backward()\n        optimizer.step()\n        total += loss.item() * len(x)\n    return total / len(loader.dataset)\n\n@torch.no_grad()\ndef validate(model, loader, device):\n    model.eval()\n    correct = 0\n    for x, y in loader:\n        pred = model(x.to(device)).squeeze(1) > 0   # logit 0 is probability 0.5\n        correct += (pred.cpu() == y.bool()).sum().item()\n    return correct / len(loader.dataset)',
    checks: ['zero_grad, forward, loss, backward, step', 'train() and eval() are both set', 'No gradients in validation', 'The loss matches the output (logits with BCEWithLogitsLoss)', 'You would report precision and recall too'] },
];
