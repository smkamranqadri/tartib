# Current

- Local server, SSH, domain, secrets, and Codex-runbook details are in gitignored
  `kis/state/private.md`; never publish them.
- Branch: `main`, one local KIS-only commit ahead of `origin/main`; sole primary worktree remains.
  Preserve unrelated `.gitignore`, `.agents/skills/`, and `.opencode/` changes. The save-confirmation
  fix is uncommitted in `ItemEditor.tsx`, `ItemPage.tsx`, and `frontend/tools/ui/check.mjs`.
- **Live: `v2.10`**, deployed by the owner on 2026-11-09; release records: `../intent/history.md`.
  Public check: health `{"ok":true,"ai":true}`, HTTP redirects to HTTPS, `/mcp` and `/api/today`
  require auth. Image digest: `sha256:dda390bdd5e80937744ab14739009d2ec9c624238f55f3d1e9f5b20381c91f03`.
  Live MCP check at 13:13Z: initialize/tools/list and today passed, 24 tools, 7 items,
  `truncated=false`; unauthenticated request returned 401.
  **Pick called once at 13:24Z:** one task, 6.2s, thought written; it already had an earlier pick
  thought. Not checked live: three-task and failure paths. Rollback to `v2.9` is clean.
- **Codex login redone on the server, 2026-11-09:** device auth succeeded and `codex exec` answered.
  Not checked: classify through the app's API.
- **QA PR #1 closed unmerged, 2026-12-02.** Its branch was deleted; code is not on `main` and
  nothing deployed. Record: `https://github.com/smkamranqadri/tartib/pull/1`. Branch proof:
  backend **444 passed, 10 deselected**, follow-up **117 passed**, Ruff/typecheck/build, UI **38/38**,
  Docker build. Scratch server/image removed; primary worktree retained local changes.
- **Last task: MCP `pick` and deferred task QA, plus save-confirmation fix, completed 2026-12-03**
  on isolated revision `f1b1688b47bab0eb8de51da7070931887077610d`; proof:
  `../intent/qa-phone-pick-tasks.md`. Backend **439 passed, 10 deselected**, Ruff, typecheck/build,
  UI **27/27**, and `git diff --check` passed. The 390px task-page check passed with 0px overflow.
  The missing task-field `Saved` cue was fixed with owner approval and a UI regression check.
  No backend files changed; scratch worktrees, databases, and servers were removed. Phone-only
  acceptance remains deferred until a phone is available.
- **Previous feature: slice 41, `today` and `pick` over MCP**, released in `v2.10`;
  plan `../intent/slice-41-desk-tools.md`. Backend **439 passed, 10 deselected**, Ruff clean;
  review defects fixed and mutation-checked; a real MCP client read both tool replies on a
  throwaway server. Docs and SPEC are complete; no slice 41 work remains in progress.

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
3. **The backlog** (`kis/intent/backlog.md`): nothing in it is ordered yet.
4. **Judge the duplicate verdicts** once enough real captures carry them, then decide whether to
   switch parking on.
5. **Answer the four questions** under Known gaps, on the live version.

## Commands

- Verify: commands and eval caveats are in `../knowledge/technical.md`, Verification commands.
  Backend reference: **439 passed, 10 deselected**; UI: **27/27** (last run 2026-12-03).
  Evals call Codex; S33 is flaky. Linux Chromium instructions are in Verification commands.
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
