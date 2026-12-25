# Interview Prep

A local app for practising software engineering interviews. You answer questions, it checks your answer against key points, and it brings each question back when you are due to review it. It covers 49 topics with 345 open questions, 81 multiple-choice questions and 39 coding tasks.

- **Questions** on languages, data, architecture, delivery, AI and computer science basics
- **Coding tasks** in JavaScript and SQL that run and are tested in the browser
- **Mock interviews** with a timer, for five roles
- **Spaced repetition**, so weak answers come back sooner

Everything runs on your computer. There are no accounts, no packages to install and no calls to the internet, except when you open a "Read more" link or choose to set up Gemini scoring.

![The Today page, with three steps to do and a progress panel](docs/today.jpg)

![An answer about HashMap beside its key points, three of five ticked](docs/answer.jpg)

![The Learn page in dark colours, with topic cards and progress bars](docs/learn-dark.jpg)

The progress in these pictures is sample data.

## Start

Needs [Python](https://www.python.org/downloads) 3.8 or newer.

- **Windows:** double-click `start.bat`.
- **Terminal:** `python server.py --open`

It opens http://localhost:4321. Keep the window open while you use it, and press Ctrl+C to stop. For another port, set `PORT` first.

## What is in it

| Tab | Use it to |
|---|---|
| Today | Follow three daily steps (review, learn, code), and see your weakest topics and a readiness map |
| Learn | Read short notes, search, and open model answers |
| Practice | Write answers and get scored against key points. Choose a level, skip a question and come back to it, or continue an unfinished set after a restart |
| Code | Solve JavaScript and SQL tasks with tests; write Go, Java and Python against a checklist |
| Mock interview | Take a timed interview for one of five roles, scored at the end. Leave and continue later |
| Your work | Practise talking about your projects and job, and check the points that could catch you out |
| Stories | Write your behavioural answers |
| 8-week plan | See your readiness for each week of an example study plan |
| Results | Review mock interviews, practise points you keep missing, and back up, restore or reset your progress |
| How it works | Read how scoring, review dates and readiness work, and try the scoring |

## How scoring works

Each open question has 3 to 5 key points. Your score is the share of points ticked. Without Gemini, the app ticks a point when enough of its key terms are close together in your answer: at least half, and at least two if it has more than one. A point with one key term also needs another word from the point nearby. If your answer seems to say the opposite, or covers only part of a point, the point stays unticked with a note that says why.

### Better scoring: Gemini

With a free [Gemini API key](https://aistudio.google.com/apikey), Google's model reads your answer and ticks points by meaning. It gives a reason for each point and shows the words it judged. You can still correct any tick.

1. Create a key at https://aistudio.google.com/apikey.
2. In Windows, search for "Edit environment variables for your account". Under User variables choose New, with the name `GEMINI_API_KEY` and the key as the value.
3. Close the Interview Prep window and start it again.

The key stays on the server and is never saved in this folder or sent to the page. To use another model, set `GEMINI_MODEL`. To stop using Gemini, delete the variable.

**Privacy:** on the free plan, Google may use what you send to improve its products, and people may read it. The app sends the question, key points and your typed answer. It never sends questions from `content/6-your-work.txt` or from files whose names start with `private`. It also holds back any answer that contains a word listed in `content/private-words.list` (one word per line). Read the [terms](https://ai.google.dev/gemini-api/terms) first: you must be 18 or over, and some regions have extra rules.

If Gemini can't be reached or its free limit is used up, the app uses word matching and says so.

### Without Gemini: word matching

Word matching looks for key terms, so it can't tell when the right words are used in the wrong way, and it misses some answers in other words. Correct the ticks yourself.

A score of 80% or more brings the question back after 3 days, then 8, 20 and 50. Scores of 50 to 79% come back after 2 days, and lower ones tomorrow. Repeating a question before it is due doesn't lengthen the gap. Readiness counts unanswered questions as zero.

### Optional: feedback from a local model

If [Ollama](https://ollama.com) is running with a chat model (for example `ollama pull llama3.2`), a "Get feedback" button appears when Gemini did not score the answer. It shows which key points the model found, with your own words as proof, and suggests improvements. It never changes your ticks or score, because small models make mistakes. Reload the page after you start Ollama. Your answers go only to Ollama on this computer.

## Your progress

Saved in `data/progress.json`, with the previous version in `data/progress.backup.json`. The folder is git-ignored because it holds your answers and stories.

## Use it for a different stack

The app reads its topics from text files, so you can change the stack without changing the code. It comes with Java, Spring, Go, Python, JavaScript, TypeScript, Node.js, React and React Native, plus general topics such as SQL, system design, testing, security and Git.

1. **Remove what you don't need.** In `content/1-languages.txt`, delete a topic from its `@` line down to the next `@` line. The plan, mock interviews and coding tasks leave it out.
2. **Add your own.** Create a file such as `content/8-dotnet.txt`, using the format in "Add questions" below. Don't start its name with `6-` or `private`: those files are treated as private, so Gemini never scores them.
3. **Change the plan and roles.** Edit `PLAN` and `ROLES` in `content/plan.js`, and use your topic IDs. A new topic appears in Learn and Practice straight away, but in the plan and mock interviews only after this step.
4. **Add coding tasks** in `content/challenges.js`. JavaScript and SQL tasks run with tests. Tasks in any other language use a checklist.

If you have Node.js, `npm test` lists any topic ID in the plan, roles or tasks that no longer exists.

## Make it yours

The questions about jobs and projects are general, because the app doesn't know you. To add your own, create `content/private-me.txt` with a topic for each project, in the group "Your work":

```
@ myproject | Project: my project | Your work | - | all
^ My 30-second pitch.
% A number I should be able to explain.
? 1 | Why did you build it?
* The {problem} it solves
* Who {uses|needs} it
* What {changed|improved} because of it
```

Git ignores files named `content/private*.txt`, so your notes stay on your computer. To use a topic in mock interviews, add its ID to `ROLES` in `content/plan.js`.

## Add questions

Edit the `.txt` files in `content/` and reload the page. The first character of each line says what it is:

```
@ id | Title | Group | week or - | roles
> A note to know first
~ Link text | https://example.com
^ A 30-second pitch
% Something to check before the interview
? 2 | An open question, level 1 to 3
* A key point with a {main term|accepted synonym}
! A multiple-choice question
+ The right option
- A wrong option (three of these)
: Why it is right
```

Changing the wording of a question resets its history. Coding tasks are in `content/challenges.js`; the weekly plan, story prompts and interview line-ups are in `content/plan.js`. The app shows a message if a line has the wrong format. If you have Node.js, `npm test` checks the content more closely.

## How it is built

- `server.py` uses only Python's standard library. It listens on 127.0.0.1, refuses other host names, and needs a custom header for every change, so other websites can't read or change your progress.
- The pages are plain JavaScript modules with no framework and no build step.
- Your code and SQL run in Web Workers that are stopped after 5 seconds, so an endless loop can't freeze the page. SQL runs on SQLite, compiled to WebAssembly.
- Progress is written to a new file and then renamed, so a crash can't leave half a file. If two tabs are open, the second one is told to reload and doesn't overwrite the first.

Known limits: without Gemini, scoring matches words, not meaning. Go, Java and Python tasks use a checklist and don't run in the app. The automated tests check the content, the matching and Gemini scoring (`py -3 -m unittest discover test`), not the pages.

## Files

```
server.py      Local server, progress file, Gemini and Ollama connections
start.bat      Starts the app on Windows
content/       Questions, coding tasks and plan
public/        The app; vendor/ has sql.js (MIT), fonts/ has open-licence fonts
test/          Content checks (Node.js, optional)
data/          Your progress, created on first use
```

## Licence

MIT, see [LICENSE](LICENSE). sql.js and the fonts have their own licences, in `public/vendor/` and `public/fonts/`.
