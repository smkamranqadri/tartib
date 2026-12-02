# Current

- Local detail (the server, SSH, the domain, where secrets live, the Codex login runbook, how
  this machine reaches `/mcp`) lives in `kis/state/private.md`, gitignored and never published.
  This file points there. It is per machine: the Linux workstation's copy was rewritten
  2026-11-09.
- Branch: `qa/spaces-notes-r1`, based on `main` at `ba9e68656371f09bcadc8c9ff7d7bf7304f53e7b`;
  sanitized PR head `5ac8996` pushed; PR #1 is open.
- **Live: `v2.10`**, deployed by the owner in CapRover on 2026-11-09, `main` and the `v2.10` tag
  pushed at `d4214a8`, GitHub release created. Checked from outside at 2026-11-09T12:55Z against the
  public domain (`private.md`): health `{"ok":true,"ai":true}`; `http://` 302 to `https://`;
  `/mcp` and `/api/today` require auth; live MCP `initialize`, `today`, and `pick` passed on
  2026-11-09 with 24 tools. `pick` was called once. Not checked live: a pick returning three
  tasks or its failure path.
  Live image digest:
  `sha256:dda390bdd5e80937744ab14739009d2ec9c624238f55f3d1e9f5b20381c91f03`. Rollback to `v2.9`
  is clean (no migration); release records are in `../intent/history.md`.
- **Codex login redone on the server, 2026-11-09:** the container had restarted with "Not
  logged in". `codex login --device-auth` ran inside it; `codex login status` then said "Logged in
  using ChatGPT", and one `codex exec` with the app's model and flags answered. Not checked: a
  classify through the app's own API (needs the password).
- **Previous feature: slice 41, `today` and `pick` over MCP**, released in `v2.10`; plan and proof
  `../intent/slice-41-desk-tools.md`.
- **Slice 41 proof:** backend **439 passed, 10 deselected**, Ruff clean; reviewed and mutation-checked.
  Details: `../intent/slice-41-desk-tools.md`.
- **Last task: Mode A QA, Spaces then Notes, `QA-SN-R1`, complete 2026-12-02.** Approved scope,
  coverage, manual pass, and proof: `../intent/qa-spaces-notes.md`. Review-fix regression: **444 passed,
  10 deselected**, Ruff/typecheck/build passed, UI **38/38**. Product fix: reject reserved `inbox`.
  QA PR: `https://github.com/smkamranqadri/tartib/pull/1`; unrelated local changes remain untouched.
- **Mode/blocker/next:** Phase; two fresh AI review findings are being fixed locally; focused backend
  and full UI checks pass, Docker image builds. Next: commit/push fixes, update new threads, then
  follow the owner's direction on closing PR #1 and cleanup.

## Open

- **Cloudflare still overrides the browser cache on `sw.js`** (`max-age=14400` where the app
  sends `no-cache`; Knowledge, Deploy). Until Browser Cache TTL is set to Respect Existing
  Headers, a new version can take four hours to reach the phone, or a delete and re-add.
- **Real data is accumulating on the live database, to be read later.** `ai_calls` records what
  was in each prompt (migration 0017, cannot be backfilled), and `TARTIB_DUPLICATE_PARK` is
  **off**, so duplicate verdicts are recorded while nothing is held back. It should answer
  whether the prompt grows with the database, whether examples are real corrections rather than
  padding, and a real false-positive rate for duplicates. House rules (four) are set since
  2026-09-22, so compare accuracy before and after that date.
- **No scheduled backups** of the deployed database, only a copy before a release with a
  migration, the newest before `v2.4` (`private.md`, Backups). Scheduled ones are in the backlog.

## Next

1. **Slice 40, routines** (planned 2026-11-09, Phase mode, five steps, revised after a Sol plan
   review; not built): `../intent/slice-40-routines.md`. Decisions 7 and 8 are confirmed.
2. **Switch `TARTIB_LINK_PROPOSALS` on** once the backlog prerequisites are done -- and first fix "Tell it why" on a
   `linked` item, which ignores the link hold (slice 33's plan, Known).
3. **The backlog** (`kis/intent/backlog.md`): nothing else in it is ordered yet; full space-page
   search is queued separately.
4. **Judge the duplicate verdicts** once enough real captures carry them, then decide whether to
   switch parking on.
5. **Answer the four questions** under Known gaps, on the live version.

## Commands

- Verify: full list and eval details are in `../knowledge/technical.md`, Verification commands.
  Current baseline: **444 passed, 10 deselected** and UI **38/38** (`QA-SN-R1`, 2026-12-02);
  evals call Codex, and S33 is flaky.
- Deploy: `./deploy.sh vX.Y`, then CapRover's Deployment tab, "Deploy via ImageName" (version
  numbering: `../knowledge/technical.md`, Deploy). `SW_VERSION` in `sw.js` is bumped by hand on every release that changes the bundle;
  it is at `2026-10-15.1`.
- Push keys: `cd backend && uv run python -m tartib.vapid`. Regenerating invalidates every
  subscription; Settings re-mints on the next open.
- Local development: `docker compose up -d --build` against http://localhost:8000.

## Known gaps

Designed offline behaviour is in `../intent/SPEC.md`, Offline.

- **Four phone-only questions remain:** mono at 14px for long notes; fixed background on iOS;
  whether tapping text (including the first-line title) makes editing discoverable; and whether
  debounced autosave feels safe without a Save button. Autosave is judgeable from `v2.1` onward;
  before `c91fbf9`, saves reloaded the split view and never showed "Saved". Details:
  `../intent/slice-26-retrieval.md`.
- What the committed UI suite covers, and what it leaves out, is `../knowledge/technical.md`,
  "Settled in slice 26".

Browser and device limits deploying will not change: `../knowledge/technical.md`, "What browsers do to this app".
