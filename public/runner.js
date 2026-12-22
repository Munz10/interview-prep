// Runs coding challenges in the browser. JavaScript and SQL run in Web Workers that are stopped after 5 seconds.
import { SQL_SETUP } from '/content/challenges.js';

const HARNESS = `
const sleep = ms => new Promise(r => setTimeout(r, ms));
const show = v => { try { const s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch { return String(v); } };
const eq = (a, b) => { if (show(a) !== show(b)) throw new Error('expected ' + show(b) + ', got ' + show(a)); };
const __tests = [];
const test = (name, fn) => __tests.push([name, fn]);
`;

export function runJs(code, tests) {
  // The code comes first, so classes are defined before the tests use them.
  const src = `${HARNESS}\n${code}\n;(async () => {\n${tests}\nfor (const [name, fn] of __tests) {\n  try { await fn(); postMessage({ name, ok: true }); }\n  catch (e) { postMessage({ name, ok: false, error: String(e && e.message || e) }); }\n}\npostMessage({ done: true });\n})();\n`;
  return new Promise(resolve => {
    const results = [];
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const finish = error => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({ results, error });
    };
    const timer = setTimeout(() => finish('Stopped after 5 seconds. Look for an endless loop, or work that is repeated many times.'), 5000);
    worker.onmessage = e => (e.data.done ? finish() : results.push(e.data));
    worker.onerror = e => { e.preventDefault(); finish(e.message || 'The code has a syntax error.'); };
  });
}

const SQL_WORKER = `
importScripts('${location.origin}/vendor/sql-wasm-inline.js');
const ready = initSqlJs();
onmessage = async ({ data: { setup, queries } }) => {
  try {
    const SQL = await ready;
    postMessage({ started: true });
    postMessage({ results: queries.map(sql => {
      const db = new SQL.Database();
      try {
        db.run(setup);
        return { table: db.exec(sql).at(-1) ?? { columns: [], values: [] } };
      } catch (err) {
        return { error: err.message };
      } finally {
        db.close();
      }
    }) });
  } catch (err) {
    postMessage({ failed: err.message });
  }
};
`;

// Runs each query on its own fresh database, in a worker, so a slow query can't freeze the page.
function runQueries(queries) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([SQL_WORKER], { type: 'text/javascript' }));
    const worker = new Worker(url);
    let timer;
    const finish = (settle, value) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      settle(value);
    };
    worker.onmessage = ({ data }) => {
      // The 5 seconds start once SQLite has loaded.
      if (data.started) timer = setTimeout(() => finish(reject, new Error('Stopped after 5 seconds. Look for a recursive query that never ends, or a join without a condition.')), 5000);
      else if (data.failed) finish(reject, new Error(data.failed));
      else finish(resolve, data.results);
    };
    worker.onerror = e => { e.preventDefault(); finish(reject, new Error('Could not load SQLite')); };
    worker.postMessage({ setup: SQL_SETUP, queries });
  });
}

export async function tableRows(name) {
  const [{ table, error }] = await runQueries([`SELECT * FROM ${name}`]);
  if (error) throw new Error(error);
  return table;
}

export async function runSql(sql, challenge) {
  const [solution, answer] = await runQueries([challenge.solution, sql]);
  if (solution.error) throw new Error(solution.error);
  if (answer.error) return { results: [], error: answer.error };
  const want = solution.table, got = answer.table;
  const key = rows => {
    const list = rows.map(r => JSON.stringify(r));
    return JSON.stringify(challenge.ordered ? list : list.sort());
  };
  const results = [
    { name: `${want.columns.length} columns: ${want.columns.join(', ')}`, ok: got.columns.length === want.columns.length, error: `got ${got.columns.length || 'no'} columns` },
    { name: `${want.values.length} rows`, ok: got.values.length === want.values.length, error: `got ${got.values.length}` },
    { name: challenge.ordered ? 'Values and order match' : 'Values match', ok: key(got.values) === key(want.values), error: 'compare your rows below with the task' },
  ];
  return { results, table: got };
}
