# QA: Spaces and Notes, Mode A

**Revision:** `QA-SN-R1`, scenarios approved 2026-11-30.
**Plan approved:** 2026-11-30, Phase mode.
**Baseline:** `main` at `ba9e68656371f09bcadc8c9ff7d7bf7304f53e7b`.
**Status:** ACT steps 1-10 complete. Owner reported manual acceptance passed on 2026-12-02; initial backend/UI regression passed and all four planned guard mutations were detected. PR review findings have been addressed and the changed backend/frontend checks rerun.

## Objective and scope

Establish traceable QA coverage for approved Spaces and Notes behavior across the app, REST API, and MCP. Expose uncovered defects without silently changing requirements; the only product change is the authorized `SP-01` `inbox` reservation fix.

### Scenarios

**Spaces**

- `SP-01` Space creation follows canonical-name and reserved-name rules, including rejection of `inbox`.
- `SP-02` Rename preserves items, description, policy, cached brief, and links.
- `SP-03` Deletion is allowed only when empty and missing links dim.
- `SP-04` Filing policy controls automatic filing and persists across rename.
- `SP-05` Descriptions validate Unicode length, normalize lines, clear, and advance tokens.
- `SP-06` Concurrent description saves cannot overwrite each other; UI retains drafts.
- `SP-07` Space cards and note filters show correct data; wide and narrow navigation work.
- `SP-08` Space management works online and offline-unavailable actions are explicit.

**Notes**

- `NO-01` Direct notes are filed without classification or task fields; capture retained; MCP provenance recorded.
- `NO-02` MCP `add_note` without a space creates a normal classifier handoff.
- `NO-03` First line is the single visible title; markdown syntax is flattened in rows; stored text unchanged.
- `NO-04` Markdown renders safely: no raw HTML execution, no remote image loading, no unsafe link schemes.
- `NO-05` Checklist ticks change only the intended marker and never code; uppercase/nesting variants work.
- `NO-06` Editing or moving a note persists, rewrites title links, preserves capture, and refuses stale tokens.
- `NO-07` Note links resolve, dim, backlink, rewrite, and treat space links separately.
- `NO-08` Thoughts append, edit, delete, search, count, and do not stale an open editor.
- `NO-09` Offline note text and thoughts queue safely, merge correctly, replay once, and show `waiting to send`.
- `NO-10` Replayed stale note edits preserve words and require Reload theirs / Keep mine.
- `NO-11` Offline cached reading and editor-unavailable states are visible; online-only actions are explicit.
- `NO-12` Deleting a note removes item and thoughts, keeps capture, and Escape cancels.

### Approved sources

- `kis/intent/SPEC.md`: Capture and Item, Markdown, Offline, Editing, Screens §§3 and 5.
- `kis/knowledge/rules.md`: rules 1, 7, 8, and 9.
- `kis/intent/space-descriptions.md`: decisions and acceptance.
- `kis/intent/slice-25-offline.md`: decisions and verification.
- `kis/intent/slice-31-titles-and-modals.md`: decisions and acceptance.
- `kis/intent/slice-33-links.md`: decisions and acceptance.
- `kis/intent/slice-35-mcp.md` and `kis/intent/slice-37-edit-and-delete.md`: MCP and editing contracts.
- `kis/knowledge/technical.md`: API, MCP, frontend, and verification contracts.
- `SECURITY.md`: raw HTML and remote-content protection.

## Exclusions and unresolved points

- Tasks are a later QA slice. Task-only due dates, status, stars, reminders, and sessions are not covered here except insofar as a note must not acquire them.
- AI-quality checks, real Codex evals, classifier accuracy, space briefs, and Ask are deferred.
- Full space-page search across all text, thoughts, and more than 200 loaded items is backlogged as a separate product change.
- Space-name normalization is not asserted as an approved contract. Canonical names and invalid names are covered; no expected result is claimed for trimming or lowercasing noncanonical input.
- At the baseline revision, `SP-01` appeared to conflict with rule 7 because `inbox` was accepted; ACT confirmed and fixed the defect below.
- Production checks and writes are out of scope. Use a scratch target and credentials.
- Unrelated uncommitted worktree changes must remain untouched; use an isolated QA checkout.

## Risk-based strategy

| Priority | Risk | Scenarios | Evidence path |
|---|---|---|---|
| High | Offline edits are lost, duplicated, or overwrite newer text | NO-09, NO-10, NO-11 | Real offline browser, queue inspection, API readback, two-actor conflict |
| High | Note markdown executes HTML, loads remote content, or retains unsafe links | NO-04, NO-05 | DOM/network assertions and stored-text readback |
| High | Space operations corrupt contents, links, or reserved-name invariants | SP-01, SP-02, SP-03 | REST/MCP integration and UI management flows |
| Medium | Description or note edits overwrite newer versions | SP-05, SP-06, NO-06, NO-10 | CAS tests, concurrent writers, UI conflict flow |
| Medium | Note lifecycle works in APIs but is wrong or undiscoverable in app | NO-01, NO-03, NO-07, NO-08, NO-12 | App acceptance checks and targeted manual review |

## Test levels and check types

- Reuse existing FastAPI TestClient, SQLite, real subprocess fake Codex, and real MCP client integration tests.
- Add focused backend/MCP checks only for missing scenarios; preserve unchanged-state assertions.
- Add Playwright browser acceptance checks for visible UI, accessibility, responsive behavior, and real `context.setOffline`.
- Use targeted exploratory review on desktop and 390px phone for long-note readability, tap-to-edit discoverability, autosave confidence, modal focus, and offline messaging.
- Run targeted mutation checks for high-risk guards in a scratch copy; restore source byte-identical and rerun.
- Run final regression after all writers reconcile. No load/performance, live-AI, or production testing is selected.

## Existing coverage to reuse

Backend tests: `test_spaces_crud.py`, `test_spaces.py`, `test_space_descriptions.py`, `test_policy.py`, `test_queries.py`, `test_links.py`, `test_thoughts.py`, `test_titles.py`, `test_direct.py`, and relevant `test_mcp.py` cases.

Committed UI checks: `S22`, `S24`, `F1`, `F2`, `S31`, `S33`, `S37`, and `Space descriptions render and edit on desktop and 390px phone`.

New work is limited to uncovered observable behavior. No scenario is duplicated merely to increase counts.

## Ordered checklist

### 1. Readiness and isolation

- Record `git rev-parse HEAD` and `git status --short`.
- Use an isolated scratch checkout at `ba9e68656371f09bcadc8c9ff7d7bf7304f53e7b`, scratch database, local server, seeded spaces, fake/off classifier, scratch credentials, and Chromium.
- Confirm `GET /api/health`, correct UI origin, and non-production target.
- Select `test-automation` for test implementation, independent review for markdown/offline cases, and `test-execution` for final verification.
- Stop if revision, target, database, credentials, or cleanup are uncertain.
- **Proof 2026-11-30:** baseline `ba9e68656371f09bcadc8c9ff7d7bf7304f53e7b`; `uv sync --frozen` passed; localhost scratch health passed; unauthenticated `/mcp` returned `401`; AI disabled; no production target.
- **Notes UI proof 2026-12-01:** full runner via temporary Chromium, scratch server/DB and AI off; **34/34 passed**, exit `0`. Added `NO-01`, `NO-03`, `NO-04`, `NO-05`, `NO-08`, `NO-12` checks; existing S33 covers `NO-07`. `NO-04` confirmed literal HTML, no executable DOM, no unsafe href, and zero remote requests; `NO-08` confirmed thought search, count, and open-editor stability.
- **Offline proof 2026-12-01:** full runner using `context.setOffline(true)`, active service worker, CacheStorage/IndexedDB inspection, scratch server/DB, and a second authenticated browser context; **38/38 passed**, exit `0`. `NO-09` merged two text edits and replayed text then one thought once; `NO-10` retained second-device conflicts and exercised Reload theirs/Keep mine; `NO-11` showed cached note and offline state with editor chunk unavailable; `SP-08` showed policy failure and made no write.
- **Final regression 2026-12-02:** `uv run pytest -q`: **442 passed, 10 deselected, 1 warning**, exit `0`; `uv run ruff check .`: passed; `npm run typecheck`: passed; `npm run build`: passed with existing large-chunk warning; full UI runner **38/38 passed**, exit `0`.
- **Review-fix regression 2026-12-02:** `uv run pytest -q`: **444 passed, 10 deselected, 1 warning**, exit `0`; `uv run ruff check .`, `npm run typecheck`, and `npm run build` passed; full UI runner **38/38 passed**. Migration `0026` preserved existing capture fields and item references while permitting `source='mcp'`; focused migration/space/classifier/MCP tests passed **154/154**.
- **Second review follow-up 2026-12-02:** reserved-name normalization now calls the shared validator; UI cleanup tracks only spaces confirmed created by this run. Focused backend tests **117 passed**, Ruff, typecheck, build, full UI **38/38**, and `docker compose build` passed. The scratch server was stopped; no containers are running.
- **Mutation proof 2026-12-01:** in an isolated scratch copy, inbox mutant made both REST/MCP reserved-name tests fail; CAS mutant made stale-token and concurrent-writer tests fail; dropping offline conflict marking made `NO-10` fail; allowing unsafe URL schemes made `NO-04` fail. Mutated sources were restored byte-identically; baseline frontend rebuilt.
- **Manual acceptance:** owner passed desktop and 390px review on the localhost scratch target with AI disabled. Scratch credentials are not recorded in this committed plan; no production target was used.
- [done] Readiness and isolation: proof above.

### 2. Close backend and MCP gaps

- [done] Add `SP-01` `inbox` rejection through REST and MCP; product repair authorized and verified.
- [done] Spaces UI acceptance: `QA-SN-R1 SP-01`, `SP-02`, `SP-03`, `SP-04`, `SP-07`; 30/30 UI checks passed in scratch run.
- [done] Added `SP-06` UI stale-description coverage: concurrent write returns stale, local draft remains, and “Use latest version” loads the other writer's value; verified in final 38/38 UI run.
- [done] Verify `NO-02` `add_note` without a space creates a classifier handoff; the focused MCP test passed.
- Reuse existing tests for `SP-02`, `SP-03`, `SP-04`, `SP-05`, `SP-06`, `NO-01`, `NO-03`, `NO-06`, `NO-07`, `NO-08`, and `NO-12`.
- Files: `backend/tests/test_spaces_crud.py`, `backend/tests/test_mcp.py`; possibly `backend/tests/test_direct.py`.
- Run exactly:

```sh
cd backend
uv run pytest -q \
  tests/test_spaces_crud.py tests/test_spaces.py \
  tests/test_space_descriptions.py tests/test_policy.py \
  tests/test_queries.py tests/test_links.py \
  tests/test_thoughts.py tests/test_titles.py \
  tests/test_direct.py tests/test_mcp.py
```

- Expected evidence: named results, no-change assertions, exact command and exit status. `inbox` failure is a candidate product defect, not hidden.
- **Focused run 2026-11-30:** exact approved command; **3 failed, 138 passed, 1 warning in 61.43s**; exit `1`. Failures: `SP-01` REST `test_spaces_crud.py::test_inbox_space_is_reserved` expected `422`, got `201`; `SP-01` MCP `test_mcp.py::test_inbox_space_is_reserved`, `create_space("inbox")` returned no error; `NO-02` test-only `source` assertion expected `mcp`, actual `api`. The assertion was removed pending source-contract disposition; the classifier-handoff test then passed **1 passed, 1 warning in 1.23s**.
- **Confirmed product defect `SP-01`, repaired with explicit user authorization:** current `spaces.clean_name` accepted `inbox`, contrary to approved `RULES` rule 7; REST creation returned `201` and MCP `create_space` returned no error. Minimal fix `spaces.clean_name` rejects normalized `inbox` with `HTTPException(422, "inbox is reserved")`; shared REST/MCP creation path is covered. Original failure preserved above.
- **MCP provenance correction:** `add_note` captures now record `source='mcp'`, consistent with slice 35; `NO-02` asserts the source on the classifier handoff.
- Original test additions were developed in an isolated scratch worktree; the verified patch was applied to the PR branch. Changed `backend/tests/test_spaces_crud.py`, `backend/tests/test_mcp.py`, `backend/tartib/spaces.py`.
- **After `SP-01` repair:** focused approved command **141 passed, 1 warning in 59.96s**, exit `0`; `uv run ruff check .` passed; impacted `tests/test_classify.py` **64 passed, 1 warning in 17.12s**.

### 3. Spaces UI acceptance

- Extend `frontend/tools/ui/check.mjs`.
- Cover `SP-01`, `SP-02`, `SP-03`, `SP-04`, `SP-07`, `SP-08`.
- Use real controls; API may establish state. Verify persistence, DOM, modal behavior, phone/desktop, and no writes when offline.
- Run focused UI checks, then full `npm run ui` because the runner has no filter.
- Expected evidence: check IDs, screenshots where relevant, API readback, exact command, exit status, logs.

### 4. Notes UI acceptance

- Extend `frontend/tools/ui/check.mjs`.
- Cover `NO-01`, `NO-03`, `NO-04`, `NO-05`, `NO-07`, `NO-08`, `NO-12`.
- For markdown, assert no remote image request and no executable HTML or unsafe href.
- Run full `npm run ui`.
- Expected evidence: rendered DOM, stored raw text, network counts, phone/desktop checks, exact command, exit status, logs.
- [done] `NO-01`, `NO-03`, `NO-04`, `NO-05`, `NO-08`, `NO-12` added to the full UI runner; existing S33 check covers `NO-07`.
- [done] Full UI runner: **34/34 passed**, exit `0`; localhost scratch server/DB, AI off, temporary Chromium runner.

### 5. Real offline acceptance

- Use `context.setOffline(true)`, real service worker/cache state, and queue inspection.
- Cover `NO-09`, `NO-10`, `NO-11`, `SP-08`.
- Scenarios: two text edits, thought creation, edit merge, reconnect order, one-time replay, second-device update, retained conflict, Reload theirs / Keep mine, cold cache, editor chunk unavailable, and online-only actions.
- Expected evidence: `waiting to send`, final API state, queue drain, screenshots, exact command, exit status, logs.
- [done] Added UI checks for `NO-09`, `NO-10`, `NO-11`, and `SP-08`; actual service worker cache, IndexedDB queue, and independent online browser used.
- [done] Full runner **38/38 passed**, exit `0`, scratch target and temporary Chromium runner.

### 6. Focused run and triage

- Run focused backend checks, then `npm run ui`.
- Classify failure as product, test, environment, or requirement.
- Stop affected lane for data loss, cross-space corruption, unsafe content loading, or no observable oracle.
- Rerun known-flaky `S33` once per project policy before classifying it red.
- Product defects are handed off; QA does not silently weaken cases or edit product code in this lane.
- [done] Exact focused backend command from step 2: **141 passed, 1 warning in 39.97s**, exit `0`; `uv run ruff check .` passed.
- [done] Settled full UI runner **38/38 passed**, exit `0`; test changes after the prior S33 timeout now select the linked target by exact item href.
- [done] Final regression at settled revision after reviewer cleanup: backend **442 passed, 10 deselected**, Ruff/typecheck/build passed; full UI **38/38 passed**, including SP-02 cleanup and SP-06 stale draft. Evidence in the final-regression logs above.

### 7. Verify fixes and test strength

- Re-run affected focused checks after every approved fix.
- Mutation-check `inbox`, CAS, offline replay/conflict, and markdown safety guards in a scratch copy.
- Prove the test fails without the guard, restore byte-identical source, and prove it passes with the real source.
- Require independent review for nontrivial test and product changes.
- [done] All four planned mutations were detected by their approved oracles; each source restored byte-identically and the baseline frontend rebuilt.

### 8. Targeted manual acceptance

- Desktop and 390px phone.
- Long-note readability, tap-to-edit discoverability, autosave feel, stale-save modal, focus trap/Escape, 44px targets, no horizontal overflow, and offline messaging.
- Record evidence against `NO-03`, `NO-09`, `NO-10`, `NO-11`, and known phone-only questions in KIS.
- No visual redesign is part of this QA slice.
- [done] Owner reported pass on 2026-12-02 for the requested desktop and 390px manual acceptance: long-note readability, tap-to-edit, autosave feedback, stale-save choices, offline messaging, and responsive behavior. Automated modal/escape and 44px checks also passed; scratch target was localhost-only with AI disabled.

### 9. Final reconciliation and regression

- Reconcile every writer and inspect diffs for unrelated changes.
- Use `test-execution` once at the settled state.
- Exact commands:

```sh
cd backend
uv run pytest -q
uv run ruff check .

cd frontend
npm run typecheck
npm run build
TARTIB_PASSWORD='<scratch-password>' npm run ui
```

- On this Linux machine, use a temporary UI runner copy that changes only Chromium launch configuration to `executablePath: "/usr/bin/chromium"`, run it, then delete it.
- Expected reference is current **439 backend tests** and **26 UI checks** plus new cases. Record actual totals, exit statuses, and logs; do not infer pass from a prior run.
- Expected regression reference: **439 passed, 10 deselected** backend and **26/26** UI at prior revision, not a guaranteed result.
- [done] Review found one Minor SP-02 test-cleanup leak; after verifying the rename, the check now deletes its note before deleting the renamed space. The code reviewer was read-only; correction was applied directly and validated by the final full UI run.
- [done] Full backend: **442 passed, 10 deselected, 1 warning**, exit `0`; Ruff clean. Frontend typecheck/build passed; full UI **38/38**, exit `0`. Scratch-only run, no production testing.

### 10. Report and synchronize

- Produce coverage-versus-execution report with scope, revision, commands, evidence, defects, blocked items, residual risks, and next decision.
- Separate passed, failed, skipped, blocked, not run, and unimplemented.
- Verify product changed files and no `kis/` writes by specialists.
- Synchronize Knowledge only for durable facts; keep approval and execution status in State; update this plan only with outcomes.
- [done] Coverage: all approved Spaces (`SP-01`–`SP-08`) and Notes (`NO-01`–`NO-12`) have execution evidence from focused/full backend tests, MCP tests, UI checks, offline acceptance, or owner manual acceptance. Out of scope remains Tasks, AI quality, production checks, and full space-page search.
- [done] Defect disposition: reserved `inbox` is rejected by user creation, initial seeding, and classifier proposals; MCP captures record `source='mcp'`. The UI regression check now verifies filters, waits for checklist saves, restores descriptions, and cleans only spaces confirmed created by this run.
- Knowledge records the MCP source contract and migration 0026; State and Intent are synchronized. Implementation and review fixes are on `qa/spaces-notes-r1`, PR #1.

## Entry and exit criteria

**Entry:** Approved `QA-SN-R1`, clean scratch target, exact revision, local dependencies, scratch DB/credentials, no production access, existing test inspection complete.

**Exit:** Every approved scenario has evidence or explicitly accepted deferral; no unresolved high-risk failure; focused and final checks pass; defects verified or clearly open; evidence is reproducible; KIS has no contradictions.

**Stop conditions:** Production target; uncertain baseline; data loss; cross-space corruption; unsafe remote content; no observable oracle; unapproved requirement change; missing cleanup; unable to run real offline UI checks; test cannot distinguish correct behavior from plausible regression.

## KIS writes

- **Knowledge:** None until durable stable facts are established.
- **Intent:** This plan; backlog entry for full space-page search.
- **State:** Mode A QA complete 2026-12-02; execution proof is recorded above and in `kis/state/current.md`.

## Specialists

- `test-automation`: implement approved checks.
- Independent reviewer: markdown/offline/nontrivial changes.
- `test-execution`: final evidence and report after all writers reconcile.
- Implementer: product defect fix only after explicit handoff/approval.
