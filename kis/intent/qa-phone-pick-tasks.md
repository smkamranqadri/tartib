# QA Plan: MCP Pick and Tasks

**Status:** Non-phone checks executed 2026-12-03 on isolated revision
`f1b1688b47bab0eb8de51da7070931887077610d`. Phone checks remain deferred. The task-field save
confirmation finding was fixed with owner approval and verified; see below.
**Mode:** Standard QA planning; no product implementation is authorized by this plan.

## Objective and scope

Verify two gaps not covered by the completed Spaces and Notes QA cycle (`qa-spaces-notes.md`):

1. **MCP `pick` edge paths:** prove the three-task maximum and failure behavior on an isolated
   server. The prior slice 41 plan covers the intended contract; State says the real live check
   covered one task only, not three-task or failure paths.
2. **Task behavior deferred from the prior QA cycle:** filed task due dates, status, stars,
   reminders, and sessions. Cover their user-visible behavior and relevant persistence/API
   contracts, including Today and space task rows where they expose task state.

No feature changes, production writes, live `pick`, real-AI quality evaluation, or deployment.
Spaces and Notes scenarios already covered by `QA-SN-R1` are not repeated, except where needed to
prove a task-specific invariant. Phone exploratory acceptance is explicitly deferred because no
phone is available; it is not a blocker for executing the isolated MCP and task checks.

## Basis

- `kis/intent/qa-spaces-notes.md`, exclusions: task-only due dates, status, stars, reminders, and
  sessions deferred to a later QA slice.
- `kis/intent/SPEC.md`: task fields; offline behavior; editing; Home/Today; space rows; sessions
  and reminders.
- `kis/intent/slice-41-desk-tools.md`: `pick` outcomes, no-write-on-failure guarantee, maximum
  three picks, and previous proof.
- `kis/knowledge/technical.md`: API, storage, reminders, sessions, offline queue, and MCP
  contracts.
- `kis/knowledge/rules.md`: task and interaction constraints.

## Risks and priorities

| Priority | Risk | Evidence |
|---|---|---|
| High | A failed or unusable `pick` reply changes stars or thoughts, including stars from an earlier successful pick. | Isolated before/after database comparison for AI error, AI off, and invalid/empty reply. |
| High | A task status, date, or star action is lost, applied to the wrong task, or rendered inconsistently across Today, Inbox, and Spaces. | API/database readback plus browser acceptance on desktop and phone widths. |
| High | A reminder is missed, duplicated, or sent for an item whose reminder changed; session completion or outcome is inconsistent. | Deterministic clock/push/session tests with seeded state and captured writes; no live push. |
| Medium | Three-task `pick` exceeds the cap, includes an ineligible task, or writes the wrong reason/thought. | Fake AI and isolated database assertions for candidate mix and exact persisted rows. |
| Medium | Phone text editing feels unsafe or is undiscoverable, or fixed backgrounds/readability fail on iOS. | Owner exploratory check on an actual iOS device; record device/browser and outcomes. |

## Verification approach

- **Backend/component integration:** reuse pytest, SQLite, fake Codex, clock injection, and push
  test doubles. Add only missing deterministic cases after inspecting existing coverage.
- **MCP integration:** call `pick` through the local MCP server with a fake Codex; compare item
  and thought rows before/after each failure. Do not call the live tool.
- **Browser acceptance:** use the existing UI runner and scratch app/database. Exercise task
  creation/edit/status/star and the Today/space surfaces; inspect persistence after each action.
- **Regression:** focused tests first; at settled state run the backend suite, Ruff, frontend
  typecheck/build, and full UI runner using the project’s documented Linux Chromium setup.

## Scenario outline

### MCP `pick`

- Successful reply selects no more than three eligible open tasks, writes one
  `Picked for today:` thought per selected task, and reports exactly those rows.
- Mix valid and stale/ineligible candidate references; only currently valid candidates are
  starred.
- Exercise each documented failure class (AI error/unusable answer/no valid candidate and AI
  disabled). Verify earlier pick stars and all thought rows remain unchanged; allow only AI
  bookkeeping rows to differ.
- Verify empty/no-candidate outcomes return an empty list without unintended writes.

### Tasks

- Create/file a task and verify task fields and first-line title behavior.
- Edit due date, status, star, and reminder; verify persistence and correct display in Today,
  Inbox/stale, item page, and space list as applicable.
- Verify done/open transitions and that done tasks leave open-task views; verify star and due
  changes move Today membership/order according to the shared rule.
- Exercise reminder delivery deterministically: due reminder sends once, moved reminder is not
  swallowed, and failures do not create duplicate sends.
- Exercise session start, stop, outcome, Today session counts, and task completion on `done`;
  confirm item/session relationships and that offline-only actions are clearly unavailable.
- Verify offline-supported task changes (status, star, text) queue, merge/replay as specified,
  and preserve conflicts; verify reminder/session actions do not silently pretend to work offline.

## Selected checks

Run from `backend/` in the isolated checkout, using the existing primary-worktree virtualenv:

```sh
/home/mkamran/Repositories/side\ projects/tartib/backend/.venv/bin/python -m pytest -q \
  tests/test_pick.py tests/test_pick_tool.py tests/test_pick_disconnect.py \
  tests/test_direct.py tests/test_decisions.py tests/test_titles.py \
  tests/test_queries.py tests/test_reminders.py tests/test_sessions.py tests/test_mcp.py
/home/mkamran/Repositories/side\ projects/tartib/backend/.venv/bin/ruff check .
```

Then run `npm run typecheck`, `npm run build`, and the full UI runner via a throwaway copy
(`node tools/ui/check-linux.mjs`, only Chromium launch configuration changed) against the local
scratch server. Finish with the full backend suite using the same absolute Python path and
`-m pytest -q` (configured to exclude real-AI evals). Existing pick, task, reminder, session, and
MCP coverage is reused; no test code is added unless an observed coverage gap is approved.

## Execution evidence

Target: detached worktree at the revision above, local SQLite scratch database, local-only password,
AI disabled, spaces `work,home`, Chromium at `/usr/bin/chromium`. No live endpoint or production
data used. Temporary worktree, database, server, and Linux-specific UI script were removed after
the run.

- Focused backend command listed above: **169 passed, 1 warning**, exit `0` (56.62s).
- `python -m ruff check .`: passed, exit `0`.
- `npm run typecheck`: passed, exit `0`.
- `npm run build`: passed, exit `0`; Vite emitted its existing >500 kB chunk advisory.
- Full UI runner, throwaway copy with only Chromium launch configuration changed to
  `executablePath: "/usr/bin/chromium"`: **26/26 passed**, exit `0`. It ran against the scratch
  server with AI off and exercised the committed phone-width UI checks.
- Targeted task-page acceptance at 390px: edited due date and reminder persisted; Mark done,
  Reopen, and Star persisted; horizontal overflow was **0px**. The created task was deleted.
- Full backend command `python -m pytest -q`: **439 passed, 10 deselected, 1 warning**, exit `0`
  (102.50s). The deselected tests are real-AI evals per project configuration.
- **Observed UI defect:** task details returned `PATCH 200` and readback confirmed due and reminder
  changes, but the edit form still showed `Save` rather than its implemented `Saved` confirmation.
  No data was lost; this can leave the owner unsure whether a field edit completed. The SPEC does
  not promise this confirmation; it was reported for owner disposition.
- No test or product code changed during the QA run; the separately authorized fix is documented
  below.

Procedure notes: an initial server launch used a one-second timeout and was stopped before its
health check; the server was restarted with a scratch-only database and passed health. Early
manual attempts had test-procedure issues (passing `remind_at` to create, response serialization,
case-sensitive text, and an exact locator that omitted the accordion arrow); those were corrected.
The task edit then reproducibly saved to the API without showing `Saved`. A separate 120-second
server timeout interrupted a follow-up attempt; the completed UI suite itself passed.

## Deferred / not run

- Phone-only acceptance remains deferred: long-note readability at 14px, fixed backgrounds on
  iOS, tap-to-edit discovery including the title, and autosave confidence.
- No real-AI evals, live MCP `pick`, production writes, live push, or deployment.
- The missing `Saved` cue was not repaired as part of the QA run; it was fixed separately after
  owner approval, with regression proof below.

## Authorized fix and regression proof

The owner authorized the task-field save confirmation fix on 2026-12-03. `ItemPage` now retains
the successful field-save version across the editor's refresh/remount; stale or rejected writes do
not show success. The UI runner adds **“Task field edits keep their Saved confirmation”**, checking
that the cue remains visible and the due date and reminder persisted.

- `npm run typecheck`: passed, exit `0`.
- `npm run build`: passed, exit `0` (existing Vite large-chunk advisory).
- Full Linux UI runner after the fix: **27/27 passed**, exit `0`.
- First run of the new check was **26/27** because its timestamp assertion compared UTC strings
  with different millisecond formatting; the persisted instant was correct. The test now compares
  parsed instants, and the settled runner passed.
- No backend source changed; the full backend proof above remains valid for this frontend-only fix.
- The temporary server, scratch database, and Linux runner copy were removed.

## Explicit deferral

Phone exploratory checks are deferred until a phone is available: long-note readability at 14px,
fixed backgrounds on iOS, tap-to-edit discoverability including the first-line title, and whether
debounced autosave feels safe without a Save button. A 390px emulator may catch layout regressions
but does not answer these device-specific questions. Record the outcome in State when a phone is
available and the checks are scheduled.

Scenario IDs and exact expected values will be finalized against the approved SPEC and existing
tests before execution. Any contradiction between behavior and the written contract is a stop
and clarification, not an invitation to change product behavior.

## Entry and exit criteria

**Entry**

- Exact revision and clean isolated scratch checkout recorded.
- Scratch database, fake/off AI configuration, local credentials, and browser target confirmed.
- No production credentials or live mutation tools are used.
- Existing task, reminder, session, pick, and UI tests inspected so coverage is not duplicated.

**Exit**

- Every approved scenario is passed, failed, blocked, or not run with evidence and reason.
- Phone questions remain deferred and are reported separately from execution results.
- No unresolved high-priority failure or silent data-loss risk.
- Focused and final regression commands, exit statuses, and logs recorded.
- Changes, if any, are limited to approved test coverage or separately authorized product fixes.
- KIS State records execution truth; this plan records durable scope and evidence.

**Stop conditions:** production target or credentials; uncertain test isolation; data loss or
cross-item mutation; inability to observe the outcome; real AI/push side effects; or a requirement
ambiguity that changes expected behavior.
