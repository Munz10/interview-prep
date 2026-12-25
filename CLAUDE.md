# Interview Prep

A local web app for practising software engineering interviews. See `README.md` for what it does.

## Run and check

- Start: `start.bat`, or `py -3 server.py --open`. Opens http://localhost:4321.
- Check content and links between files: `npm test` (needs Node.js; no packages to install).
- `PORT`, `PREP_DATA` (progress folder), `OLLAMA_URL`, `GEMINI_API_KEY` and `GEMINI_MODEL` can be set as environment variables. Never print, save or commit the key.
- When testing by hand, set `PREP_DATA` to a temporary folder so real progress isn't touched.

## Rules

- **Python standard library only** in `server.py`, and plain JavaScript modules with no build step in `public/`. Ask before adding a dependency.
- **Local only.** Keep the server on 127.0.0.1, keep the `Host` check and the `X-Prep` header check, and load nothing from a CDN. The one exception is Gemini scoring, which runs only when `GEMINI_API_KEY` is set.
- **Private work never goes to Gemini.** `can_share` in `server.py` allows only questions found in the general content files, not `6-*` or `private*`, and blocks answers with a word from `content/private-words.list`. Keep this check on the server.
- **No outside assets.** Fonts and SQLite are in `public/`.
- **Never delete, reset or hand-edit `data/`.** It holds the user's answers and stories.
- **Rewording a question resets its history**, because its ID is a hash of the text. Leave existing wording alone unless it is wrong, and say so when you change it.
- **Nothing personal in the repository.** Notes about someone's own jobs and projects go in `content/private*.txt`, which is git-ignored.
- UI text: plain English, sentence case, short sentences.

## Files

| Path | What it does |
|---|---|
| `server.py` | Serves files, saves progress, passes answers to Gemini or Ollama |
| `public/app.js` | All pages and hash routes (`#/learn`, `#/practice/java`, `#/code/lru`) |
| `public/parse.js` | Reads the question format; matches answers to key points |
| `public/store.js` | Progress, saving, review schedule, readiness |
| `public/styles.css` | All styles. Each colour is `light-dark(light, dark)`. The Colours menu keeps its choice in the browser (`localStorage`), not in the saved progress |
| `public/runner.js` | Runs JavaScript, and SQL on SQLite, in Web Workers (5-second limit) |
| `content/*.txt` | Topics and questions |
| `content/challenges.js` | Coding tasks: `js` and `sql` have tests, `write` has a checklist |
| `content/plan.js` | Weekly plan, story prompts, mock interview line-ups per role |
| `test/content.test.js` | Content checks |
| `test/scoring.test.js` | Scoring checks, by kind of answer |
| `test/test_server.py` | Gemini scoring checks, without calling Google. Run `py -3 -m unittest discover test` |

## API

| Call | Result |
|---|---|
| `GET /api/content` | `{files: [{name, text}]}` |
| `GET /api/state` | `{rev, state}`; `rev` is 0 when nothing is saved |
| `PUT /api/state` | Send `{rev, state}`. Returns the new `rev`, or 409 if another tab saved first |
| `GET /api/ai` | `{models, gemini}`; `models` is empty when Ollama isn't running, `gemini` is true when a key is set |
| `POST /api/ai` | Send `{model, question, points, answer}`. Returns `{covered, good, improve, followup}`; `covered` is a list of `{point, quote}`, and each quote is checked against the answer |

`POST /api/score`: send `{items: [{question, points, answer}]}`. Returns `{results}` in the same order: `{points: [{verdict, quote, why}], good, improve, followup}`, or null for an answer that must stay on this computer. `verdict` is yes, partly or no, and only yes is ticked. A yes whose quote isn't in the answer becomes partly. A mock interview is sent as one request.

`PUT` and `POST` need the header `X-Prep: 1`.

`state` has: `q` (question ID to `{score, gap, due, last, first, n, missed}`; `first` is the date first answered), `skipped` (question IDs skipped and not answered since), `session` (the unfinished practice set, or null), `mock` (the unfinished mock interview, or null), `code`, `stories`, `mocks`, `days` (answers per date), `fixed` (ticked CV points) and `settings` (`week` is the study plan week chosen on Today). New top-level keys must also go in `EMPTY` in `store.js`.

## Question format

The first character of each line in `content/*.txt` sets its type:

```
@ id | Title | Group | week or - | roles
> note            ~ link text | url
^ 30-second pitch % point to check before an interview
? 2 | Open question, level 1 to 3
* Key point with a {main term|accepted synonym}
! Multiple-choice question
+ right option    - wrong option (three)    : why
```

- Each open question needs at least 3 key points, and each point at least one `{term}`.
- Braces are only for terms, so don't use them for code inside a `*` line.
- A point is ticked when at least half its terms, and at least two if it has more than one, appear in one or two neighbouring sentences. A point with one term needed also needs another word of the point in that sentence. A "not" in the answer that the point doesn't have, or the reverse, blocks the tick. `checkPoints` in `parse.js` returns the state and a note. When scoring goes wrong, add the answer to `test/scoring.test.js` first. Add synonyms that people really say.
- Keep the four options similar in length and shape, so the right one doesn't stand out.
- `roles` on the `@` line is read but not used yet. Mock line-ups come from `ROLES` in `plan.js`. At start, `app.js` leaves out topic IDs in the plan, roles and tasks that no longer exist, so topics can be deleted safely.

## Scoring

80% or more returns after 3, 8, 20, then 50 days (90 at most). The gap only grows if the question was due. 50 to 79% returns after 2 days, lower scores the next day. Gemini sets the ticks when a key is set, and word matching does it otherwise or when Gemini fails. The person can always correct them. Ollama's feedback is advice only and never changes the ticks. Readiness is the average latest score, with unanswered questions as zero.

## Known limits

- Without Gemini, scoring matches words, not meaning. The user corrects the ticks, or uses Ollama.
- The pages, and the parts of `server.py` other than Gemini scoring, have no automated tests in the project.
- Go, Java and Python tasks don't run in the app.
