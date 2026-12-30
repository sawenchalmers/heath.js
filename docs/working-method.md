# Working method

How heath.js is developed: one developer working with an AI coding assistant (Claude Code). It covers planning, issues, reviews and taking changes through pull requests. It grew out of the work on heath.js from October 2026 and is versioned, so the way of working can be traced over time and reused as a starting point in other projects.

Most of it is project-neutral. Parts specific to heath.js are marked as such.

**Version 20** (29 December 2026). History at the end.

## The core

The rules that matter most, and that have slipped before. The sections below give the details.

1. **Questions are answered, not acted on.** Changes need a direct instruction.
2. **A go-ahead covers what it names.** Anything beyond it is asked about first.
3. **Stop uncommitted.** Every commit waits for the developer's diff check and, where behaviour changes, an app check.
4. **The handover is short:** the changed files, one line each, plus test steps. Explanations only when asked.
5. **The type check, the linter and the tests for the touched code run before every handover; the full test suite once before each pull request.**
6. **An independent review before every pull request,** and a short further review of its fixes when they are fixed again.
7. **A manual test of the whole branch before the pull request,** rerun after the review's fixes.
8. **The pull request's text is shown and approved before anything is pushed or opened.**
9. **An issue before every pull request:** if it warrants a pull request, it warrants an issue to check the pull request against.
10. **One task at a time, in small pieces:** build, check, commit, then the next. What's found on the way waits.
11. **An app check pauses the work.** What the developer types during it is a to-do list, and nothing changes until they have agreed on that list.

## Working together

- **Questions are questions.** A question ("can we…", "is there…", "how does…") gets an answer and, where useful, a proposal. Files, commits, config and remotes change only on a direct instruction. Read-only checks to answer a question are fine.
- **Explain before doing.** Describe the plan in a line or two and ask.
- **A go-ahead names its scope.** "Shall I do steps 1–3?" covers steps 1–3 and nothing more. Anything new that comes up on the way is asked about first, not reported afterwards. Answering clarifying questions is not a go-ahead.
- **Stop uncommitted.** "Do b" means implement b, not commit it. A delegated decision ("fix as you see fit") covers the choices, not the commit, and work done while the developer is away stops uncommitted. How the review works: "Reviewing a change before committing".
- **The simplest thing that works.** No helper, script or abstraction unless it earns its place. When a change looks over-engineered, say so and simplify. When fixes keep patching the same kind of hole, stop and ask whether the structure is the problem, and record it as an issue.
- **Look up current versions** before pinning any action, image, package or tool; never pin from memory.
- **Explain in plain words when something is unclear,** before going on, and especially for back-end and infrastructure work (servers, proxies, certificates, containers), where the developer is less at home: an everyday picture (e.g. a request as a letter passing several receptions, a certificate as an ID card with a stamp), or an explainer page when there are several moving parts.
- **Plain Markdown in replies,** no HTML tags.
- **When something doesn't work in the developer's app and the assistant can't see it,** give a short check to run there (e.g. one line for the browser console) instead of guessing at causes.

## Planning layers

Each kind of information has one home; the others link to it.

| Layer | Where (in heath.js) | Holds |
|---|---|---|
| Goal | A release issue (#94 "Release 1.0") | The why and when: dates, workstreams with criticality and key issues, requests to others with needed-by dates |
| Order | A pinned work plan issue (#31) | What's next: every open issue, in order by tier (see "Scoping a release"), each marked with its workstream |
| Work | The issues | Details: requirements, decisions, steps |
| Later | An ideas issue (#92) | Ideas that don't need an issue yet |
| Progress | A milestone ("1.0") | Every must-have issue; GitHub shows the progress |
| Picture | A snapshot page (optional) | The plan as a timeline, with a progress chart; updated at milestones and at the end of each working day |
| Evidence | `docs/audits/` and `docs/user-testing/` | Reviews: the assistant's checks in `docs/audits/`, sessions with people in `docs/user-testing/`; what was found, and which issue each finding became |

- Every new issue goes into the work plan right away, under its workstream, and gets the milestone if it's a must-have.
- When a workstream of "do if time" work starts, the ideas issue is reviewed too, and prioritised with it.
- **Issues done in practice are closed.** At each zoom-out and after each release, check the plan's open issues for ones that are done in practice; move what's left of them to other issues, then close them, so the plan shows the real state.
- **Zoom out before the next issue.** Before starting a new issue or workstream, check the priorities against the release plan: where we are against its dates, what is on the critical path, and what the next deadline actually needs. Propose any re-ordering, then update the plan; don't just take the next item in line.
- No separate tool (e.g. a Trello board) alongside GitHub: one place for planning.
- **A feature freeze stops features, not fixes.** Features are merged before it; fixes can still come after it, up to the release.

### Scoping a release

When the work left exceeds the time before a release, the milestone's issues are walked through one at a time:

1. The assistant says briefly what the issue is about, from the issue itself, without reading the code.
2. The developer answers with how critical it is and what its **low-hanging version** is; the **full version** is the rest.
3. The issues are grouped in **tiers** (critical features, critical fixes, the release candidate period, do if time, after the release); tiers can change along the way.
4. At the end of each tier, the assistant lists the filing and asks for a go-ahead: a "1.0 scope" section on each issue, with the full version under "Later"; a split into a new issue when the full version is substantial or clearly after the release; issues moved in or out of the milestone, each with a note why.
5. The work plan is reordered by tier. The low-hanging versions are done tier by tier, then the full versions if time.

Something the developer puts in a low-hanging version (e.g. "investigate what it would take") is part of the scope, not an instruction to start it now.

## Issues

- Every issue written by the assistant starts with a note that it was AI-generated and may need checking. When the assistant fills in a placeholder's requirements (rather than recording decisions), the note says they are a draft that needs careful checking.
- Every issue gets a label at creation (bug, enhancement, documentation, question, refactor for the code's structure, review for a review of a whole part).
- Steps are numbered issue.step.part.item (e.g. 13.5.5.a; items are letters), kept in a steps comment and updated as plans change.
- New problems found along the way become new issues or comments, not growth of the current pull request.
- When the solution is open, the issue lists options and says that the choice is open.
- **An issue is a clear-cut action from our side.** An ongoing routine ("keep up with upstream") is neither an issue nor a rule here: it becomes an automatic check that speaks up when there's something to do (e.g. a scheduled workflow that fails), or a step in a procedure that already exists (e.g. a release checklist).

## Triage: findings, reviews, plans

- **Notes from the developer's own testing** go to the issue they belong to (a finding or a comment). If none fits, the assistant asks whether to create one. They are never folded into the pull request in progress, and a note says nothing about its priority.
- Findings are presented **one at a time**, briefly; the developer answers each with an action: an issue, part of an issue, an idea for the ideas issue, "investigate", or nothing.
- Then the developer's answers are **cross-checked** against the assistant's own proposal, naming real disagreements (not just differences in scope).
- The same works for planning: workstreams one by one, each answered with how critical it is and when; for issues before a release, see "Scoping a release".
- **A review issue's concrete findings become their own issues;** the review issue keeps the holistic review and the hunches, and usually moves after the release. A review never feels done, while each change can be built, tested and closed on its own.

## Reviews

- **Independent review before a pull request:** a separate agent, without the conversation, reviews the whole branch diff, including whether every new or changed name says what it holds or does without its comment. Every finding is verified, then the confirmed ones are put to the developer as one list, most severe first, each with options and a recommendation (one at a time only when a finding needs discussion); the answer is a fix in this pull request, an issue or comment, or nothing. The developer may instead delegate the decisions ("fix as you see fit"); the assistant then reports what it fixed, and what it didn't and why. The fixes can then be reviewed together in one round, in the diff, listing the ones that change behaviour with test steps; each fix gets its own commit where the fixes separate cleanly; fixes that don't (e.g. a rename running through the others) share one commit whose message lists each. A pull request that brings only code already reviewed (e.g. merging `main` back into `dev`, with at most a version bump) needs no new review.
- **A short further review when fixes are fixed again:** if the developer's check or the second review below changes a fix, a fresh agent looks at just that change before the pull request.
- **A second review of the fixes, when they touch security, deployment or data safety** (certificates, keys, timeouts, anything that runs on a server; anything that could lose a user's work or put results in the wrong place): a fresh agent checks just the fixes before the pull request, since they are new code nobody independent has seen. Ordinary changes need only the one review.
- **A proportion review** when the developer doubts a change's size: is it over-engineered for what it does?
- **A finding about an edge case** (e.g. a server down at one moment and back the next, or results from an older run that lack a figure): before fixing it, look for a design that rules the case out (e.g. a control that is disabled where the case would arise), rather than handling it specially and adding a test for that handling. Patches for edge cases pile up and bring bugs of their own; tests for the main behaviour stay.
- **Plans get an independent review too:** consistency between the planning layers, dependencies and order, feasibility, gaps. Bookkeeping fixes are made directly; decisions go to the developer one by one.
- **UX reviews can be run by the assistant:** drive the app in a real browser (Playwright, on the real GPU) as a first-time user, compare with earlier reviews, and file the result in `docs/audits/<date>-<topic>/` with an outcome table and only the screenshots it cites, scaled down.
- **User tests with people** are planned on their issue (e.g. #57) and kept in `docs/user-testing/`: a versioned feedback template, and one folder per round saying which template version was used and, afterwards, an anonymised summary. Filled-in templates, recordings and notes with names stay outside the repository.

## Taking a change through a pull request

**Per change**
- An issue first: summary, how it works today, requirements as checkboxes, related issues; the branch is named after it. A small change agreed in the chat can ride along in a pull request without one, but anything that could grow gets its own issue. When unsure, ask whether it should have one.
- **Vague wording about a design** ("more subtle", "cleaner"): agree on what and where before building, e.g. with two or three described options.
- **New colours are proposed, not picked:** a few options with their hex values and any clashes with colours already in use, and the developer chooses.
- For anything that runs somewhere else (a server, CI, another service), inspect the target environment early, with read-only checks, before designing what depends on it.
- Changes on a server are made by the developer, one step at a time: the assistant gives each step's commands with what they do and why, starting with a backup and naming the way back, and checks the output before giving the next step.
- Anything installed on a server by hand gets its lasting version in a pull request to the server's set-up repository right away, merged before that repository is next deployed; otherwise the deploy removes it.

**Branch**
- One short-lived branch per pull request, named after the issue (e.g. `40-deploy`). `main` and `dev` only change through pull requests.
- **In heath.js, features start from the latest `dev` and go back to `dev`; fixes start from `main` and go to `main`** (#161). `main` is what's live: every merge into it deploys within minutes. `dev` collects features, tested by CI but not published, until a release.
- The branch being worked on is checked out (`git checkout -b`), so the developer's editor shows it.
- No tiny pull requests: small documentation changes ride along with a larger one, unless there's a stated reason.

**Code**
- Real logic goes in small, tested functions, with test fixtures that break assumptions on purpose (target not first, several neighbours, a deleted item). Trivial glue is tested through the real set-up instead.
- Descriptive names, and a one-line comment on each function. Comments are short and factual: no plain-word explanations or metaphors in the code (those belong in the chat); a name that explains is better than a comment that does.
- **A component doesn't know about others.** When two parts must work together (e.g. a dialog closing when another opens), the part that owns both coordinates them.
- **Interfaces between parts that are deployed separately** (e.g. the app and its backend, which the server updates independently) stay backward-compatible: add the new first and keep the old until a later release ("expand, then contract"); the same for a database's shape.

**One task at a time**
- Start one task, hand it over in pieces small enough to check in one go, commit, and only then start the next clear task. A large pile of uncommitted work is a sign that the pieces are too big.
- An idea, a bug or a wish that comes up on the way goes to a later commit or an issue, not into the piece being checked.
- "Commit everything" means: first confirm which diff and app checks are approved, then commit step by step.

**Reviewing a change before committing**
1. **The handover:** the assistant stops with the change uncommitted and gives a short list of the changed files, one line each, as links to the changed places, plus test steps where the change affects behaviour. No pasted diffs, and no explanations unless asked. Before it: the type check, the linter and the tests for the touched code.
2. **The review:** in VS Code's Source Control panel, clicking a changed file opens the red/green diff against the last commit. It's set to show inline rather than side by side (`"diffEditor.renderSideBySide": false`). Questions about a change are asked in the chat, pointing at the line.
3. **The app check:** in the app, following the given numbered steps. It has a name like a branch, the issue number and a few words (`110-custom-constructions`), and a repeat gets a number (`110-custom-constructions-2`).
   - The assistant pauses. Everything the developer types is noted as a to-do point; a direct question gets a short answer, but nothing is built, filed or changed.
   - When the developer says the check is done, the assistant shows the list with a suggestion for each point: now, a later commit, or an issue. Work starts when the developer has agreed on the list.
   - Fixes get a new, short check of only what changed.
4. **The go-ahead:** the developer says when to commit, and whether the assistant may choose the split. When part of an uncommitted change was already reviewed, it can be committed first, so the rest shows on its own.

**No review comments in the code** (dropped in version 9): versions 5 to 8 put a temporary `// REVIEW:` comment above each change of a larger diff, saying what changed and why, and removed them all before committing. In practice the diff and the handover's list carried most of that, while the comments cost work on every change: stripping them before each commit, rewriting the ones that ran over several lines so no half sentence was left, and edits failing because the text they were anchored to had just been stripped. Small changes, which are most of them, gained little. A comment that explains the code for good is written as an ordinary comment instead.

**Tests while working:** the tests an edit affects. The type check, the linter and the touched code's tests before every handover and every commit. The full suite runs once per pull request, before it's opened, and again in CI; also earlier when a change reaches widely (shared services, types).

**Commits**
- Only on the developer's word (see the go-ahead above); one commit per item; in the repository's own style (in heath.js, Conventional Commits: `type(scope): summary`, imperative, lowercase, no trailing period).
- The subject is checked against that style before committing: commits aren't reworded afterwards, so a subject that missed it stays as it is.
- The developer may delegate the split ("commit as you see fit"). Check what's staged before each commit.

**Before the pull request**
- A manual test of the whole branch, with written steps so it can be repeated; rerun after the review fixes.
- A version bump on every pull request, by semver, and CI checks it. In heath.js (#161): a pull request to `dev` bumps the pre-release number towards the next release (`npm version prerelease --preid dev --no-git-tag-version`: 0.4.0-dev.1, 0.4.0-dev.2…); a fix to `main` bumps the patch (0.3.5); a release sets the release version (`npm version minor --no-git-tag-version` turns 0.4.0-dev.n into 0.4.0; before 1.0, a release is a minor version). On `dev`, CI requires a pre-release above both `dev`'s version and the latest release. Any `npm version …` also updates `CITATION.cff`, and CI checks both. In heath-engine, versions are release tags made when a release is deployed (its `FORK_README.md`), not bumps on every pull request.
- If a new AI model was used, add it to the README's "Use of AI".
- The independent review (above).

**The pull request**
- Draft the description (summary, contents, testing, what's next, the AI note, attribution) and show it in full in the chat, before pushing or opening anything.
- Open the pull request only after the developer has approved that text, together with the go-ahead to push and open it. If the text changes after approval, show it again.
- **Every pull request carries the AI note,** as a sign that pull requests in this repository are always checked by a person; the tool's own attribution line doesn't say that. The note says what actually happened: "Written with Claude (AI), checked by <developer>" only after an explicit approval of the text; otherwise "Written with Claude (AI), not yet checked by the developer". Never write "checked" on the assistant's own initiative.
- "Closes #n" only takes effect on the default branch (in heath.js, `dev`). An issue fixed by a pull request to `main` is closed by hand after the merge, or gets a comment saying what the fix covered and what's still open.
- Use "Closes #n" only when the issue should close. ("Closes #68's first steps" closed #68 by accident.) Parts of the issue left for later move to their own issue first, so they aren't buried in a closed one.
- CI must be green. Merge with a merge commit, only on the developer's explicit go-ahead. In a repository without CI, "merge when CI is green" means merging once the pull request is open, and saying that there were no checks.
- **A release** is a branch from `dev` named after the version (e.g. `release-0.4.0`) that only sets the release version, and a pull request from it to `main`: a summary of what it brings with links to the pull requests it gathers, and a check of the whole app on `dev` first.
- **The engine goes first.** A release that needs engine changes names the heath-engine version it needs in its summary, and before merging it into `main`, check that the deployed engine has that version (until heath-engine#5 reports it: that the engine's `/openapi.json` lists the new fields). Engine changes are additions only, so a newer engine also works with the live app; the engine changes for a release wait on heath-engine's `main` and are deployed together, as one tagged engine release, before the app release goes live. A new app on an old engine fails quietly: the engine ignores fields it doesn't know.
- **One change in both the app and the engine:** try it in both together locally, since the app often shows what the engine needs. Then finish the engine first, in its own issue and pull request, and compare it with the previous engine version: the same requests must give the same results, apart from what the change is meant to do. Then finish the app against the merged engine.
- **During a user test, only fixes go to `main`, no releases.** Features keep merging into `dev`.

**After the merge**
- In heath.js, CI publishes the image and tags the version, and the deployed app updates itself.
- Pull the branch the pull request went to, and delete the local branch (GitHub deletes its copy when the pull request is merged); tick finished items, update the work plan.
- **After a fix or a release to `main`, merge `main` into `dev`** by a pull request: a branch from `dev` with `main` merged in. The version lines conflict (`package.json`, `package-lock.json`, `CITATION.cff`): after a fix, keep `dev`'s version and bump the pre-release (`npm version prerelease --preid dev --no-git-tag-version`); after a release, take `main`'s and start the next line (`npm version preminor --preid dev --no-git-tag-version`: 0.4.0 becomes 0.5.0-dev.0). If `dev` has nothing `main` lacks, the merge is a fast-forward with no conflicts; if `dev` has no pre-release yet, start one (`npm version preminor --preid dev --no-git-tag-version`: 0.3.5 becomes 0.4.0-dev.0). Without the merge, the next release would undo the fix, or conflict.
- Compare how the pull request went against this file (see below).

**End of the day** (the "end-of-day ritual")
- After a merged pull request, its steps above come first.
- Update the snapshot page: the day's counts in the progress chart, what changed, the tiers.
- A conversation map of the day: a page that draws each of the developer's messages, git-log style, on the thread of work it was about, to show where the attention went.

## Working with other people

- Mention people only neutrally ("for reference"). Never ask anyone for input, feedback or action unless the developer says so.
- Public text never claims someone's review or approval ("checked by …", "approved by …") unless that person has actually given it in this session.
- Public repositories hold no server details: no hostnames, addresses, user names or keys in issues, commits or files.
- Secrets never pass through the chat: keys go from machine to machine at hidden prompts (`read -s`), and checks print names or `<hidden>` instead of values.
- Messages to others: the plain first draft is usually best, and short: what it's about, the facts the reader needs, and numbered questions.

## Keeping this file up to date

After each pull request, and after a planning session that changes the method, compare how it went against this file, with two questions: **what was new** (a step added, dropped, reordered, or done differently and kept), and **which rules weren't followed**, and why. New practice becomes a new version: update the text, add a line to the history below, and say so. A rule that keeps being skipped is either moved into the core list or dropped, rather than restated. If nothing changed, say that.

## History

- **Version 20** (29 December 2026, during #110 and heath-engine#16): a change in both the app and the engine is tried together, then finished engine first, in its own pull request, with a comparison against the previous engine version (from #110, where changing both at once made it hard to see whether existing results were safe). One task at a time, in small pieces, and an app check pauses the work, has a name and ends in a to-do list that is agreed on before anything changes (from the same day, when every remark during the app check was built right away, so new changes needed checking before the first check was finished).
- **Version 19** (21 December 2026, after PR #231): every pull request carries the AI note, which is part of the drafted description (it had slipped in PRs #221 and #231, where only the tool's attribution line was left); the end of the day gets its steps (the "end-of-day ritual": the snapshot page and a conversation map), and the snapshot page is updated then as well as at milestones. Review findings go to the developer as one ranked list, edge cases are designed away rather than handled specially with a test of their own, and review fixes get one commit each where they separate cleanly (from PR #231's review, where the findings were answered in one message and the separable fixes first shared a commit).
- **Version 18** (21 December 2026, during #184): the full test suite runs once per pull request, before it's opened (and in CI), not before every handover and commit, which run the type check, the linter and the touched code's tests; the full suite had become too slow to run that often.
- **Version 17** (14 December 2026, during #3 and heath-engine#10, the first engine change since the `dev` branch): the engine goes first: a release names the engine version it needs and checks that it's deployed before merging into `main`; engine changes are additions, held on heath-engine's `main` and deployed together before the app release. heath-engine's commits use Conventional Commits too, and its own notes move from `HEATH.md` to `FORK_README.md`, linked from the top of its README.
- **Version 16** (14 December 2026, the zoom-out and the 1.0 walk-through after test batch 1's check-ins): scoping a release issue by issue, with a low-hanging and a full version, tiers, filing at the end of each tier, and the work plan in tier order; a feature freeze stops features, not fixes; a review issue's concrete findings become their own issues; messages to others short. Not followed in this round: asked for #178's low-hanging version, the developer said "investigate what it would take", and the assistant started reading the engine's code: the investigation was part of the scope, not an instruction (now written down above).
- **Version 15** (8 December 2026, after PR #170, 0.3.5, the merge back into `dev`, PR #171, and ace-apps PR #11): issues fixed through `main` are closed by hand, since "Closes" only works on the default branch; new colours are proposed with options and chosen by the developer; the merge back into `dev` can be a fast-forward, starts a pre-release line if `dev` has none, and needs no new review when it brings only reviewed code; a repository without CI is merged once its pull request is open. Not followed in this round: ace-apps PR #11's text wasn't shown before it was opened (the go-ahead covered pushing and merging, but the text should still have been shown), and ace-apps PR #11 (one changed sentence) had no independent review.
- **Version 14** (4 December 2026, #161): a `dev` branch in heath.js. Features go to `dev` with a pre-release bump (0.4.0-dev.n); fixes go to `main` with a patch bump and are merged back into `dev`; a release is a branch from `dev` that sets the release version, with a pull request to `main`; after a fix or a release, `main` is merged back into `dev`. CI checks every bump with `scripts/check-version.ts`. During a user test, no releases.
- **Version 13** (4 December 2026, preparing test batch 1, #57): user tests with people get their own place, `docs/user-testing/`, apart from the assistant's checks in `docs/audits/`; during a user test only fixes are merged to `main`.
- **Version 12** (3 December 2026, after PR #155, 0.3.0, and heath-engine's PRs #7 and #9): the review checks names; commit subjects are checked before committing, since commits aren't reworded afterwards; the working branch is checked out where the developer sees it; an issue is a clear-cut action, and ongoing routines become automatic checks or steps of an existing procedure; issues done in practice are closed at each zoom-out and release; GitHub deletes merged branches by itself; a component doesn't know about others, the owner coordinates; a short check for the developer to run when a problem can't be seen; heath-engine versions are release tags. Not followed in this round: four commit subjects weren't imperative (hence the check before committing), merged branches weren't deleted (now automatic), and one branch was created without checking it out.
- **Version 11** (2 December 2026, after PR #150, the project database, #56): before fixing a finding about a very rare case, ask whether it can be ruled out by design; vague design wording is agreed on before building; code comments short and factual, names that explain; interfaces between separately deployed parts stay backward-compatible; an issue before every pull request (a small change agreed in the chat may ride along; anything that could grow gets an issue), in the core list; commits in each repository's own style. Not followed in #150, and why: acting on an ambiguous "more subtle" before asking, and handovers longer than one line per file.
- **Version 10** (1 December 2026, after PR #147, draft nodes, #125, and the engine warning, #148): a short core list at the top; fixes that can't be separated share a commit listing each; a short further review when fixes are fixed again; the full test suite before every handover; a handover of one line per file; the comparison after a pull request also asks which rules weren't followed; something installed on a server by hand gets its lasting pull request right away. Repeated rules merged.

- **Version 9** (30 November 2026, after PR #144, snapshots, #85): a delegated decision doesn't cover the commit, and work done while the developer is away stops uncommitted; the developer may delegate the review's findings; a second review also for data-safety fixes; an already-reviewed part may be committed first; tests while working; deferred parts get their own issue before "Closes #n"; recurring patches prompt a look at the structure (#141); the refactor and review labels. Temporary `// REVIEW:` comments dropped (1 December 2026, during #125): they cost more than they gave, see "No review comments in the code".
- **Version 8** (24 November 2026, after PR #115): notes from the developer's own testing go to their issues, not into the pull request in progress, and say nothing about priority.
- **Version 7** (24 November 2026, after PR #112 and connecting the engine, #59): a second independent review of the fixes when they touch security or deployment; server changes one step at a time, each explained, with a backup and a way back; secrets never through the chat. Plain-language explanations when something is unclear.
- **Version 6** (24 November 2026, after PR #111): the review's findings are decided one at a time, and the fixes reviewed together in one round. Zoom out before the next issue.
- **Version 5** (23 November 2026, during #25): temporary `// REVIEW:` comments on each change of a larger diff, removed before committing.
- **Version 4** (19 November 2026): planning layers (release issue, work plan by workstream, ideas issue, milestone, snapshot page); triage one by one, then a cross-check; independent reviews of plans; self-run UX reviews; issue notes for drafts; no unrequested asks; checking what's staged; care with "Closes #n". Moved into the repository so other projects can use it as a starting point.
- **Version 3** (19 November 2026, after PR #72): the version bump also updates `CITATION.cff`; new AI models go into the README.
- **Version 2** (18 November 2026, after PR #48): the simplest solution first, unit tests only for real logic; the whole-branch manual test rerun after review fixes; non-behavioural fixes may share a review round; merging from the terminal; inspect target environments early; no tiny pull requests.
- **Version 1** (18 November 2026): the method as practised in #13 and #40: issue first, numbered steps, explain before doing, stop uncommitted, review before the pull request, one commit per item, version bump, merge on the go-ahead.
