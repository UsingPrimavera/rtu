---
title: "feat: Add saga log and startup resume prompt"
type: feat
status: completed
date: 2026-04-25
origin: docs/brainstorms/2026-04-25-saga-log-stage-tracking-requirements.md
---

# feat: Add saga log and startup resume prompt

## Overview

The P6 RTU performs irreversible mutations across a multi-step pipeline. When a run crashes mid-transform, the operator has no local record of which pipeline stage each affected project reached. This feature writes an intent-log entry to `curves.json` before each destructive pipeline step, adds project name and baseline flag to each entry, and on startup detects incomplete entries and prompts the operator to resume or abort before any P6 calls are made.

---

## Problem Frame

The existing tool has no crash-recovery visibility. `curves.json` already persists project entries through a run (for curve data), but contains no stage, timestamp, project name, or baseline flag. After a crash, the operator must manually query P6 state across several object types to determine what was done. This feature extends `curves.json` as a saga log and adds a startup prompt so the operator can recover in one additional execution.

See origin doc for full problem context (see origin: `docs/brainstorms/2026-04-25-saga-log-stage-tracking-requirements.md`).

---

## Requirements Trace

- R1. Before each destructive pipeline step, write the current stage name to the project's `curves.json` entry. Stages: `CURVES_SAVED`, `PERIOD_ACTUALS_DELETED`, `TEMP_UDFS_CREATED`, `ACTUALS_ZEROED`, `NEW_RESOURCE_APPLIED`.
- R2. Each stage entry includes stage name and timestamp.
- R3. On successful pipeline completion, remove the project entry from `curves.json` — unchanged from current behavior.
- R4. On startup, before any P6 calls, check `curves.json` for existing project entries.
- R5. When in-progress entries exist, display a prompt listing each: project string ID, project name, last stage, and baseline flag. Offer resume or abort.
- R6. On resume: re-run `handleProject` from the beginning for each in-progress project, then continue the normal run for remaining (non-resumed) projects.
- R7. On abort: exit immediately; no P6 calls made, `curves.json` unchanged.
- R8. Store project name in each `curves.json` entry.
- R9. Store whether the entry is a baseline in each `curves.json` entry.

**Origin actors:** A1 (Operator)
**Origin flows:** F1 (normal run), F2 (startup with in-progress — resume), F3 (startup with in-progress — abort)
**Origin acceptance examples:** AE1 (covers R4, R5), AE2 (covers R6), AE3 (covers R7)

---

## Scope Boundaries

- Automatic resume without a prompt is out of scope.
- Deleting temp UDFs in P6 on abort is out of scope — deferred to the UDF Orphan Cleanup feature.
- Stage-aware skip-ahead (jumping directly to the failed step) is out of scope; resume re-runs from the beginning.
- Tracking stages at the `projectCodeAssignment` level (outer loop) is out of scope.
- Crash recovery for the main startup sequence (before the project loop begins) is out of scope.

---

## Context & Research

### Relevant Code and Patterns

- `src/types/types.ts` — `DataProject` type (2 fields currently: `ProjectId: number`, `ResourceAssignments[]`). `ProjectId` stores the numeric P6 ObjectId (confusingly named; the field predates this feature).
- `src/openDB.ts` — lowdb async `JSONFile` adapter, `new Low(adapter, { projects: [] })` + `db.read()` + `db.data ||= { projects: [] }`. DB instance is created once in `main.ts:18` and threaded through all `handleProject` calls. No auto-persist — every write is explicit `await db.write()`.
- `src/handleProject.ts:71` — idempotency guard 1: `none((project) => project.ProjectId == pOId)(db.data!.projects)` — push only if no entry exists. On resume the entry exists; push is skipped. The project entry is the natural insertion point for all new saga fields.
- `src/handleProject.ts:161` — idempotency guard 2: `filteredTempActuals` excludes RA ObjectIds whose temp UDFs already exist in P6. Safe on resume.
- `src/handleProject.ts:84` — `if (resourceAssignments.length > 0)` wraps the period-actuals deletion path (lines 84–139). Stage write for `PERIOD_ACTUALS_DELETED` must be placed inside this block, before line 138.
- `src/handleProject.ts:138` — `deleteResourceAssignmentPeriodActuals` call. On resume, `raPeriodActualsToDelete` may be empty; traced through `splitFn` → `splitEvery(1000,[])` → `[]` → `Bluebird.map([],...)` → `[]` → `lodash.every([])` = `true`. Clean no-op with no SOAP call.
- `src/getCreds.ts` / `src/getCreds.test.ts` — inquirer usage pattern: `import inquirer from "inquirer"`, `await inquirer.prompt([...])`. Test mock pattern: `jest.mock("inquirer")` then `inquirer.prompt = jest.fn().mockResolvedValue(...)`.
- `src/main.ts:121–146` — project loop: outer `for (const project of projectCodeAssignments)`, inner `for (const proj of projects)`. `proj` shape: `{ ObjectId: number, Id: string, Name: string }`.
- `src/main.ts:127–131` — `projects` array construction: baselines from `getBaselines` concatenated with the original project. `isBaseline` can be determined here (baseline entries come from `getBaselines`; original project entry has `ObjectId === project.ProjectObjectId`).

### Institutional Learnings

- `docs/solutions/` does not yet exist in this repo. This feature would be a strong candidate for `/ce-compound` once landed (intent-log / write-before-mutate pattern, lowdb as saga log store).

### External References

- Not required. Both lowdb and inquirer patterns are well-established locally.

---

## Key Technical Decisions

- **Flat `DataProject` extension**: Add `Stage`, `StageTimestamp`, `ProjectName`, `IsBaseline`, and `ProjectStringId` as required fields on the existing flat struct, consistent with its current two-field shape. A nested `stage` sub-object would add null-check complexity for what are always-present fields.
- **`SagaStage` string union**: Define `type SagaStage = "CURVES_SAVED" | "PERIOD_ACTUALS_DELETED" | "TEMP_UDFS_CREATED" | "ACTUALS_ZEROED" | "NEW_RESOURCE_APPLIED"` in `types/types.ts` for type-safe stage assignment.
- **Intent log (write before)**: Stages are written before the destructive SOAP call. If the process crashes during the call, the recorded stage reflects imminent intent. Re-runs from the beginning via idempotency guards still produce correct behavior (see origin: `docs/brainstorms/2026-04-25-saga-log-stage-tracking-requirements.md` Key Decisions).
- **`isBaseline` parameter on `handleProject`**: Thread `isBaseline: boolean` as an additional parameter rather than computing it inside `handleProject`. The function has no other way to determine this — `proj` is a normalized object constructed in `main.ts` that loses the baseline/original distinction.
- **`ProjectStringId` field**: Store `proj.Id` (the P6 string project code, e.g. `"PROJ-001"`) separately from the existing `ProjectId: number` (numeric ObjectId). Needed to reconstruct a valid `proj` argument during the resume loop without a P6 call.
- **Resume loop uses ObjectId set to skip in normal loop**: After the resume loop completes, the ObjectIds of resumed projects are tracked. The skip check runs in the inner `for (const proj of projects)` loop, comparing `proj.ObjectId` against the set. This correctly handles both baseline and parent entries regardless of outer-loop project identity, since `proj.ObjectId` is the individual numeric ObjectId stored in `DataProject.ProjectId`.
- **`NEW_RESOURCE_APPLIED` entries are terminal**: If a project's last stage is `NEW_RESOURCE_APPLIED`, the resource swap was already completed in P6 before the process crashed (the stage is written before the SOAP call; the crash happened between the SOAP call succeeding and the cleanup `db.write()` at line 278–279). Re-running `handleProject` for such a project could corrupt the already-applied resource assignments via orphaned temp UDFs. The resume loop must detect this terminal stage and clean up the `curves.json` entry directly (remove entry + `db.write()`) without calling `handleProject`.
- **`checkForResume` returns early on empty `db.data!.projects`**: For normal runs (no in-progress entries), `checkForResume` returns immediately without showing any prompt — preserving F1 behavior with no operator-visible change.

---

## Open Questions

### Resolved During Planning

- **Empty-array `deleteResourceAssignmentPeriodActuals` (deferred from brainstorm, affects R6)**: Safe no-op. `splitFn` calls `splitEvery(1000, [])` → `[]` → `Bluebird.map([], ...)` → `[]` → `lodash.every([])` → `true`. No SOAP call is made. No guard is needed at line 138 for the resume path.
- **Flat vs nested `DataProject` extension (deferred from brainstorm, affects R1/R2/R8/R9)**: Flat extension chosen. See Key Technical Decisions.

### Deferred to Implementation

- **`inquirer` list-prompt answer field name for resume/abort choice**: The exact `name` key in the prompt config (used for `answer.choice` or similar) is a minor implementation detail.
- **`StageTimestamp` format**: ISO 8601 string via `new Date().toISOString()` is the obvious choice; confirm at implementation time if any logging or display formatting requires a different format.

---

## Implementation Units

- U1. **Extend `DataProject` type with saga fields**

**Goal:** Define the `SagaStage` string union and extend `DataProject` with five new required fields so all downstream code has type-safe access to saga state.

**Requirements:** R1, R2, R8, R9

**Dependencies:** None

**Files:**
- Modify: `src/types/types.ts`

**Approach:**
- Add `type SagaStage = "CURVES_SAVED" | "PERIOD_ACTUALS_DELETED" | "TEMP_UDFS_CREATED" | "ACTUALS_ZEROED" | "NEW_RESOURCE_APPLIED"` as an exported named type.
- Extend `DataProject` with: `ProjectStringId: string`, `ProjectName: string`, `IsBaseline: boolean`, `Stage: SagaStage`, `StageTimestamp: string`.
- All new fields are required (not optional). They are always set at push time in `handleProject`. TypeScript will surface any push sites that need updating.
- `openDB.ts` default value `{ projects: [] }` does not change — the empty array default is still valid; the new fields are per-element, not top-level.

**Patterns to follow:**
- `src/types/types.ts` existing flat struct style.

**Test scenarios:**
- Test expectation: none — pure type-level change. TypeScript compilation (`npm run build`) is the verification gate; no runtime behavior changes.

**Verification:**
- `npm run build` compiles without errors after this unit. All existing code referencing `DataProject` that does not yet set the new fields will produce type errors, signaling the locations to update in U2 and U4.

---

- U2. **Add `isBaseline` parameter to `handleProject` and write saga stages**

**Goal:** Thread `isBaseline` into `handleProject`, include all new `DataProject` fields in the curve-save push, and write stage updates before each destructive pipeline step.

**Requirements:** R1, R2, R8, R9

**Dependencies:** U1

**Files:**
- Modify: `src/handleProject.ts`
- Modify: `src/handleProject.test.ts`

**Approach:**
- Add `isBaseline: boolean` as the last parameter to `handleProject`.
- Update the curve-save push at line ~78 to include all six fields: existing `ProjectId` and `ResourceAssignments`, plus `ProjectStringId: proj.Id`, `ProjectName: proj.Name`, `IsBaseline: isBaseline`, `Stage: "CURVES_SAVED"`, `StageTimestamp: new Date().toISOString()`.
- Add a private `writeStage` helper (inner function or module-level) that takes `(db, pOId, stage)`, finds the entry by `pOId`, mutates `Stage` and `StageTimestamp`, and calls `await db.write()`.
- Insert `await writeStage(db, pOId, "PERIOD_ACTUALS_DELETED")` inside the `if (resourceAssignments.length > 0)` block, before `deleteResourceAssignmentPeriodActuals` at line ~138.
- Insert `await writeStage(db, pOId, "TEMP_UDFS_CREATED")` before `createUDFValues` at line ~180.
- Insert `await writeStage(db, pOId, "ACTUALS_ZEROED")` before the zero-actuals `updateResourceAssignments` at line ~223.
- Insert `await writeStage(db, pOId, "NEW_RESOURCE_APPLIED")` before the new-resource `updateResourceAssignments` at line ~275.
- No stage write is added before the optional `updateResourceAssignmentPeriodActuals` at line ~119 — it is not listed in R1's stage sequence.

**Patterns to follow:**
- Existing `db.data!.projects.filter(...)` / `db.write()` mutation-then-write pattern (`src/handleProject.ts:278–279`).
- `// istanbul ignore next` on branches that cannot be reached in Jest/ESM coverage (`src/handleProject.ts` existing comments).

**Test scenarios:**
- Happy path: given a db with no prior entry for `pOId`, calling `handleProject` with a mocked p6Client pushes an entry with all six fields including `Stage: "CURVES_SAVED"`, `ProjectName`, `IsBaseline`, `ProjectStringId`.
- Happy path: given `isBaseline: true`, the pushed entry has `IsBaseline: true`.
- Error path: existing `handleProject` error test (`handleProject.test.ts:14`) must be updated to pass the new `isBaseline` argument (can be `false`); test should still reject.
- Edge case: if the db already contains an entry for `pOId` (resume scenario), the curve-save push is skipped and no duplicate entry is created.

**Verification:**
- `npm test` passes (updated handleProject.test.ts passes, no other tests regress).
- `curves.json` written during a test run includes `Stage`, `StageTimestamp`, `ProjectName`, `IsBaseline`, `ProjectStringId` fields on each entry.

---

- U3. **Create `checkForResume` module**

**Goal:** Implement a standalone module that reads in-progress entries from `db.data!.projects`, and when any exist, displays an inquirer list prompt listing each project and returns the operator's choice.

**Requirements:** R4, R5, R7

**Dependencies:** U1

**Files:**
- Create: `src/checkForResume.ts`
- Create: `src/checkForResume.test.ts`

**Approach:**
- Function signature: `async function checkForResume(db: Low<Data>): Promise<'resume' | 'abort' | 'none'>`.
- If `db.data!.projects` is empty, return `'none'` immediately (no prompt shown).
- When entries exist, display an `inquirer.prompt` with `type: 'list'` presenting the in-progress projects. Each line in the prompt message should show: `${entry.ProjectStringId} — ${entry.ProjectName}${entry.IsBaseline ? ' (baseline)' : ''} — last stage: ${entry.Stage}`.
- Present two choices: `'resume'` and `'abort'`.
- Return the operator's selection as `'resume'` or `'abort'`.
- Export `checkForResume` as a named export.

**Patterns to follow:**
- `src/getCreds.ts` — inquirer default import, `inquirer.prompt([...])` usage.
- `src/getCreds.test.ts` — `jest.mock("inquirer")`, `inquirer.prompt = jest.fn().mockResolvedValue(...)` test mock pattern.

**Test scenarios:**
- Happy path: given an empty `db.data!.projects`, `checkForResume` returns `'none'` without calling `inquirer.prompt`. Covers F1.
- Happy path: given one in-progress entry with `Stage: "ACTUALS_ZEROED"`, `IsBaseline: false`, when operator selects resume, returns `'resume'`. Covers AE1, AE2.
- Happy path: given one in-progress entry (baseline), when operator selects abort, returns `'abort'`. Covers AE1, AE3.
- Happy path: given multiple in-progress entries, all are listed in the prompt message (verify `inquirer.prompt` was called with a message containing each project's string ID).
- Edge case: given one entry with `IsBaseline: true`, the prompt message includes `(baseline)`. Covers AE1.
- Error path: if `inquirer.prompt` throws, the error propagates to the caller.

**Verification:**
- `src/checkForResume.test.ts` all scenarios pass via `npm test`.

---

- U4. **Wire resume detection and resume loop into `main.ts`**

**Goal:** Call `checkForResume` after `openDB` (before any P6 calls), handle abort by exiting, handle resume by running `handleProject` for each in-progress project before the normal loop, and thread `isBaseline` to all `handleProject` calls.

**Requirements:** R4, R5, R6, R7

**Dependencies:** U2, U3

**Files:**
- Modify: `src/main.ts`
- Modify: `src/main.test.ts`

**Approach:**

The resume flow has two phases because `checkForResume` (prompt) must run before any P6 calls, while the resume loop (re-running `handleProject`) requires `p6Client`, `resourceMap`, and other P6-setup values that are produced by code running between `openDB` and the project loop.

Phase 1 — before P6 setup:
- Immediately after `openDB` (line 18), call `result = await checkForResume(db)`.
- If `result === 'abort'`: call `process.exit(0)` immediately. No P6 calls are made. `curves.json` is unchanged. Covers R7/F3/AE3.
- If `result === 'none'` or `result === 'resume'`: snapshot `db.data!.projects` (copy the array reference before any mutations may alter it). Then continue — P6 setup code from line 18 to 121 runs unchanged in all three cases.

Phase 2 — after P6 setup, if `result === 'resume'`:
- After P6 setup is complete (i.e., after `resourceMap` is constructed around line 119 and before the `projectCodeAssignments` loop at line 121), iterate the snapshot:
  ```
  for each entry in inProgressSnapshot:
    if entry.Stage === 'NEW_RESOURCE_APPLIED':
      // Resource swap already completed in P6; crash was between line 275 SOAP call and cleanup write.
      // Re-running handleProject would corrupt already-applied assignments via orphaned temp UDFs.
      db.data!.projects = db.data!.projects.filter(p => p.ProjectId !== entry.ProjectId)
      await db.write()
      add entry.ProjectId to resumedObjectIds set
      continue
    proj = { ObjectId: entry.ProjectId, Id: entry.ProjectStringId, Name: entry.ProjectName }
    try: await handleProject(..., proj, entry.IsBaseline)
    catch: logger.error(...)
    add entry.ProjectId to resumedObjectIds set
  ```
- In the normal project loop, skip at the inner `for (const proj of projects)` level: skip any `proj` where `resumedObjectIds.has(proj.ObjectId)`. Checking at the inner level (individual `proj.ObjectId`, not outer `project.ProjectObjectId`) correctly handles both baseline entries and parent project entries regardless of how the outer loop is structured. This implements the "remaining projects" clause of R6/F2 and prevents wasteful re-execution of already-resumed projects.
- Thread `isBaseline` to all existing `handleProject` calls in the normal project loop. A `proj` is a baseline when its `ObjectId` does not equal the outer `project.ProjectObjectId`. Compute: `const isBaseline = proj.ObjectId !== project.ProjectObjectId`.

**Patterns to follow:**
- Existing try/catch structure in `main.ts` inner and outer loops (`src/main.ts:122–146`).
- `logger.error({ label: ..., message: ... })` for per-project error logging.

**Test scenarios:**
- Happy path: given a db with no in-progress entries, `checkForResume` returns `'none'`, no resume loop runs, normal P6 loop executes as before. Covers F1.
- Happy path: given a db with one in-progress entry, `checkForResume` returns `'resume'`, `handleProject` is called for that entry before the normal loop. Covers F2/AE2.
- Happy path: resumed project ObjectId is in `resumedObjectIds`; normal loop skips it. Covers R6.
- Happy path: given `checkForResume` returns `'abort'`, `process.exit(0)` is called before any P6 client calls. Covers R7/F3/AE3.
- Edge case: resume loop `handleProject` throws for one in-progress project; error is logged and the resume loop continues to remaining in-progress entries.
- Edge case: given an in-progress entry with `Stage: "NEW_RESOURCE_APPLIED"`, the resume loop removes the entry from db and adds its ObjectId to `resumedObjectIds` without calling `handleProject`. The normal loop skips that project's `proj` entries.
- Integration: `isBaseline` is `true` for baseline `proj` entries and `false` for the original project entry in the normal loop.
- Integration: skip check in the inner `for (const proj of projects)` loop correctly skips a resumed baseline `proj` (matching by `proj.ObjectId`) without skipping the outer parent project iteration.

**Verification:**
- `npm test` passes (existing main tests still pass; new test scenarios pass).
- On a real run with a pre-populated `curves.json` entry, the startup prompt appears with correct project details and the chosen flow executes as expected.

---

## System-Wide Impact

- **Interaction graph:** Only `main.ts` and `handleProject.ts` are mutated. `checkForResume.ts` is new. No callbacks, observers, or middleware are affected.
- **Error propagation:** `checkForResume` propagates inquirer errors to `main.ts`'s outer catch block. `handleProject` error propagation is unchanged — errors in the resume loop are caught per-project and logged, matching the normal loop behavior.
- **State lifecycle risks:** The curve-save push now writes five additional fields. Any `curves.json` file written before this feature ships (with only two fields) will produce TypeScript-valid reads with `undefined` for the new fields at runtime — but such entries would incorrectly trigger the resume prompt. Since `curves.json` is ephemeral (cleared on success), the risk is only for files that persisted across a crash before this feature shipped. Document this as a one-time migration note: operators should delete or clear `curves.json` before upgrading if a prior crash left entries.
- **API surface parity:** `handleProject` gains an `isBaseline` parameter. All three call sites — normal loop, resume loop, and the existing test — must be updated.
- **Integration coverage:** The resume loop synthesizes `proj` from stored `DataProject` fields without a P6 call. If `ProjectStringId` or `ProjectName` were incorrectly stored (e.g., empty string), the resume would use wrong metadata. The curve-save push in U2 is the single write path for these fields; test coverage there is the safeguard.
- **Unchanged invariants:** The existing behavior for runs with no in-progress entries (F1) is unchanged — `checkForResume` returns `'none'` immediately and control flows to the existing P6 setup without operator interaction.

---

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Pre-existing `curves.json` entries (written before this feature) lack new fields; at runtime they'd have `undefined` for stage/name/baseline, triggering a confusing resume prompt | Document as a one-time operator note: clear `curves.json` before upgrading if a prior crash left entries |
| `inquirer@12` is ESM-only; Jest ESM mocking requires `jest.mock("inquirer")` at the module level, consistent with the existing `getCreds.test.ts` pattern — but if the mock pattern breaks under a future Jest update, tests could silently pass with no prompt shown | Follow `getCreds.test.ts` exactly; the pattern is proven in this repo |
| Resume loop in `main.ts` needs to run after P6 setup (needs `p6Client`, `resourceMap`, etc.) but `checkForResume` (abort path) must run before any P6 calls — these are two different moments in `main.ts` | Design handles this cleanly: `checkForResume` runs right after `openDB` and returns a token; the resume loop runs later using the token, after P6 setup |
| If resume loop fails partway (some in-progress projects error), the remaining ones are skipped if error handling breaks the loop | Wrap each resume call in try/catch inside the loop, matching the per-project error handling in the normal loop |
| Crash between `NEW_RESOURCE_APPLIED` stage write and cleanup `db.write()` leaves a "complete but dirty" entry in `curves.json`; re-running `handleProject` for it could zero the new resource's actuals via orphaned temp UDFs | Resume loop checks `entry.Stage === 'NEW_RESOURCE_APPLIED'` and cleans up the entry without calling `handleProject` |

---

## Documentation / Operational Notes

- `settings - template.yaml` requires no changes — no new settings.
- `curves.json` schema version: no formal versioning exists. Operators with pre-upgrade crash entries should delete or clear `curves.json` once before deploying.
- The `UDF Orphan Cleanup` feature (referenced in Scope Boundaries) remains unaffected by this plan.

---

## Sources & References

- **Origin document:** [docs/brainstorms/2026-04-25-saga-log-stage-tracking-requirements.md](docs/brainstorms/2026-04-25-saga-log-stage-tracking-requirements.md)
- Related code: `src/handleProject.ts` (pipeline), `src/types/types.ts` (DataProject), `src/main.ts` (orchestration), `src/getCreds.ts` (inquirer pattern)
