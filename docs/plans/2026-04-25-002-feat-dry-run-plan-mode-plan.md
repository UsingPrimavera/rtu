---
title: "feat: Add dry-run / plan mode"
type: feat
status: completed
date: 2026-04-25
origin: docs/brainstorms/2026-04-25-dry-run-plan-mode-requirements.md
---

# feat: Add dry-run / plan mode

## Overview

Add a `dry-run` CLI mode that runs all P6 read operations, validates configuration, and prints a formatted plan to the console — without executing any write or mutation calls. Gives operators a full preview of what a real run would change before committing to irreversible operations.

---

## Problem Frame

The tool performs irreversible mutations (period actual deletion, actuals zeroing, resource reassignment) with no preview mechanism. A misconfigured settings file or wrong project code filter can silently process wrong projects or silently drop assignments. Operators need a safe way to verify scope before a production run. (See origin: `docs/brainstorms/2026-04-25-dry-run-plan-mode-requirements.md`)

---

## Requirements Trace

- R1. `dry-run` positional argument at argv[3] activates dry-run mode
- R2. No P6 write operations execute in dry-run mode; no writes to `curves.json`
- R3. Temp Actuals UDF type existence validated; missing UDF flagged as warning
- R4. Configured resources resolved to P6 ObjectIds; unresolvable resources flagged as warnings
- R5. Projects with zero resource assignments flagged as warnings
- R6. Resource assignments read per project and baseline
- R7. Period actuals read per project and baseline
- R8. Per-project/baseline output: resource swap, assignment count, period actuals count
- R9. Output opens with configuration summary and validation results
- R10. Output closes with summary totals
- R11. Warnings visually distinguished (⚠ prefix)
- R12. Output to console only; no separate output file
- R13. Exits with code 0 regardless of warnings

**Origin flows:** F1 (Dry-run invocation)
**Origin acceptance examples:** AE1 (covers R4, R11), AE2 (covers R5, R11), AE3 (covers R2, R13), AE4 (covers R8, R10)

---

## Scope Boundaries

- JSON output format — console only in this version
- Exit with non-zero code when warnings are found — dry-run exits 0 regardless; run-blocking validation belongs in idea #3
- Settings.yaml schema validation (Zod/equivalent) — idea #3 in the ideation doc
- Partial dry-run covering only a subset of projects
- Any mutation to P6 or `curves.json`

---

## Context & Research

### Relevant Code and Patterns

- `src/index.ts` — entry point; `argv[2]` = settings path, `argv[3]` = mode keyword (`"encrypt"` today). Dry-run follows the same positional pattern.
- `src/main.ts` — orchestrator; `main(logger, settings)` signature. The `isBaseline` precedent (added in saga log work) shows how a boolean flag threads through the call stack.
- `src/handleProject.ts` — reads resource assignments (line 47), filters those with actuals (line 61), saves curves to db (line 88), reads period actuals (line 108), then executes five write operations. Dry-run branches after the reads, before any write.
- `src/checkForResume.ts` — startup prompt; skipped entirely in dry-run (no saga state involvement).
- `src/ws/ResourceAssignment/readResourceAssignments.ts` — provides assignment count.
- `src/ws/ResourceAssignmentPeriodActual/readResourceAssignmentPeriodActuals.ts` — provides period actuals count.
- `src/types/types.ts` — home for the new `DryRunProjectReport` type, following `DataProject` and `SagaStage` pattern.

### Institutional Learnings

- Agent-friendly CLI learning: dry-run + structured output is the canonical safe-preview primitive for mutation pipelines.
- Saga log work precedent: `isBaseline: boolean` was added as the eighth parameter to `handleProject` — `isDryRun` follows the same pattern as the ninth.

---

## Key Technical Decisions

- **`isDryRun` flag in `handleProject` (not a separate function):** `handleProject` already performs the reads needed for the report (resource assignments, period actuals). Duplicating those reads in a separate `dryRunProject` function would create two code paths to maintain. Passing `isDryRun: boolean` and branching to an early return after the reads is cheaper and keeps the read logic in one place.
- **Early return in `handleProject` after reads:** When `isDryRun=true`, `handleProject` reads assignments and period actuals, then returns a `DryRunProjectReport` immediately — before any write operation. No `writeStage`, no `db.write()`, no SOAP mutation calls are reached.
- **Skip `compareResourceCount` in dry-run mode:** `compareResourceCount` throws on count mismatch. In dry-run, mismatches are surfaced as warnings in the validation section. Main.ts computes unresolved resources separately and skips the throw.
- **Skip `checkForResume` / `openDB` saga logic in dry-run:** curves.json is not read for resume state, and no saga stages are written. `openDB` is still called (its `db.read()` call is safe — no `db.write()` follows in dry-run mode) but `db.write()` is never called.
- **Empty `resourceMap` guard:** If all resources are unresolvable, `resourceMap` is empty and calling `readResourceAssignments` with `IN ()` would produce an invalid SOAP filter. When `resourceMap` is empty in dry-run mode, skip `handleProject` calls for all projects and report the issue in the validation section.
- **Console output via `console.log`:** The formatted plan is printed with `console.log` (not the Winston logger) to keep it distinct from operational log lines. Note: when `logToConsole: true` is set in settings, Winston's Console transport also writes to `process.stdout` — the plan output may interleave with Winston log lines. For clean dry-run output, set `logToConsole: false` in settings.
- **Positional flag (`"dry-run"` at argv[3]):** Consistent with the existing `"encrypt"` convention. No new CLI parsing library needed.

---

## Open Questions

### Resolved During Planning

- **`isDryRun` flag vs separate function:** Resolved — flag on `handleProject` (see Key Technical Decisions).
- **`compareResourceCount` in dry-run:** Resolved — skip the throw; compute unresolved resources explicitly and warn.
- **Empty resourceMap guard:** Resolved — guard before handleProject loop; add an advisory warning when no resources resolved.

### Deferred to Implementation

- **Period actuals count when `resourceAssignments.length = 0`:** `handleProject` only reads period actuals inside the `if (resourceAssignments.length > 0)` branch. When no assignments exist, `periodActualsCount` in the report will be 0. Implementer should confirm this is the intended behavior (no period actuals possible if no assignments match) or adjust the guard.
- **Test coverage for happy path:** Full happy-path testing (successful reads producing a populated report) requires either a live P6 connection or mocking at the WS module level. The gate for unblocking this is **WS module mocks via `jest.mock()`** — no live P6 connection is required once those mocks exist. A happy-path test should verify: `handleProject(..., isDryRun=true)` with a mocked `readResourceAssignments` (returning N assignments) and `readResourceAssignmentPeriodActuals` (returning M period actuals) returns a `DryRunProjectReport` with `assignmentCount === N` and `periodActualsCount === M`. Tests can currently cover error paths and routing; happy-path coverage is deferred until WS mocks are introduced.

---

## High-Level Technical Design

> *This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce.*

**Execution path comparison — Normal Run vs Dry-Run:**

| Step | Normal run | Dry-run |
|------|-----------|---------|
| `index.ts` dispatch | `main(logger, settings)` | `main(logger, settings, true)` |
| `openDB` | Open + resume check | Open only (no writes) |
| `checkForResume` | Runs (may prompt) | **Skipped** |
| P6 reads in `main.ts` | readUDFValues, readUDFTypeByTitle, readResources, readProjectCodeAssignments | Same |
| `compareResourceCount` | Throws on mismatch | **Skipped** — unresolved resources reported as warnings |
| `getBaselines` (per project) | Retrieves baseline list | Same — called for each project; must request `ObjectId` field |
| `handleProject` call | Full mutation pipeline | `isDryRun=true` → reads only → returns `DryRunProjectReport` |
| Writes in `handleProject` | 5 SOAP writes + 3 `db.write()` | **All skipped** |
| Output | Winston log only | Winston log + formatted plan via `console.log` |
| Exit | Normal | After plan output, code 0 |

**`DryRunProjectReport` shape (directional):**

```
{
  projectObjectId: number
  projectId: string
  projectName: string
  isBaseline: boolean
  assignmentCount: number        // resourceAssignments.length
  periodActualsCount: number     // existingRAPeriodActuals.length (0 if no assignments)
  warnings: string[]             // e.g. "No resource assignments found"
  error?: string                 // set if a read-phase SOAP call fails; errors propagate and abort dry-run
}
```

**Formatted plan output structure (directional):**

```
=== P6 Resource Transformation Utility — Dry-Run Plan ===

Configuration:
  New Resource UDF Title : <value>
  Transform Project Code : <title> = <value>
  Temp Actuals UDF Title : <value>

Validation:
  ✓ Temp Actuals UDF Type found (ObjectId: NNN)
  ✓ N of N resources resolved to P6 ObjectIds
  ⚠ Resource "ID" has no matching P6 Resource — will be skipped

Projects to process: N (+ N baselines)

───────────────────────────────────────────────
PROJECT: ID — Name (ObjectId: N)
  Assignments to update  : N
  Period actuals to delete: N
  [⚠ No resource assignments found — would be skipped]

  BASELINE: ID — Name (ObjectId: N)
  Assignments to update  : N
  Period actuals to delete: N

SUMMARY
  Projects        : N
  Baselines       : N
  Assignments     : N
  Period actuals  : N
  Warnings        : N

No changes made. Review the plan above before running without dry-run.
```

---

## Implementation Units

- U1. **DryRunProjectReport type**

**Goal:** Define the type returned by `handleProject` when `isDryRun=true`, so U2 and U3 share a stable contract.

**Requirements:** R2, R6, R7, R8, R11

**Dependencies:** None

**Files:**
- Modify: `src/types/types.ts`

**Approach:**
- Add `DryRunProjectReport` as an exported type alongside `DataProject` and `SagaStage`.
- Fields: `projectObjectId`, `projectId`, `projectName`, `isBaseline`, `assignmentCount`, `periodActualsCount`, `warnings` (string array), `error` (optional string — set when a read-phase call fails; errors propagate and abort the dry-run rather than being silently swallowed).

**Patterns to follow:**
- `DataProject` type in `src/types/types.ts` — same file, same export style.

**Test scenarios:**
- Test expectation: none — type definition only, no behavioral change.

**Verification:**
- `npx tsc --noEmit` passes with the new type exported.

---

- U2. **handleProject dry-run mode**

**Goal:** When called with `isDryRun=true`, `handleProject` reads resource assignments and period actuals, skips all write operations and saga stage writes, and returns a `DryRunProjectReport`.

**Requirements:** R2, R5, R6, R7, R8, R11

**Dependencies:** U1

**Files:**
- Modify: `src/handleProject.ts`
- Test: `src/handleProject.test.ts`

**Approach:**
- Add `isDryRun?: boolean` as the ninth parameter (after `isBaseline`).
- **Two-part dry-run guard** — the curves-save block and the SOAP write gates require separate guards:
  1. **Curves-save block (lines 81–98):** wrap with `if (!isDryRun)` so `db.write()` at line 98 is skipped in dry-run. The early-return cannot go before this block — period actuals (needed for the report) are read later inside the if-block at line 108.
  2. **Inside the if-block, after line 108:** after `readResourceAssignmentPeriodActuals` and **before** `writeStage` at line 147 (an additional `db.write()` call — the plan's other write trap), insert `if (isDryRun)` that builds and returns a `DryRunProjectReport` with `assignmentCount`, `periodActualsCount`, and any warnings. This ensures `writeStage`, all subsequent `db.write()` calls, and all SOAP write calls are never reached.
  3. **Zero-assignment early-return:** immediately after the `if (resourceAssignments.length > 0)` block ends (~line 159), add `if (isDryRun) { return DryRunProjectReport with zero counts; }`. Zero-assignment projects skip the if-block entirely and would otherwise fall through to the unconditional SOAP write at line 202 — this guard prevents that.
- When `isDryRun=false` (or undefined), the function behaves identically to today.
- Change return type from `Promise<void>` to `Promise<DryRunProjectReport | void>`.
- SOAP read errors in dry-run mode propagate as `AppError` (same as normal mode) — the dry-run does not catch per-project errors silently.

**Patterns to follow:**
- `isBaseline: boolean` parameter added in the saga log work — same position pattern.
- `writeStage` helper in `handleProject.ts` — shows how to guard a write.

**Test scenarios:**
- Error path: `handleProject(..., isDryRun=true)` with an unreachable P6 client (`settings-invalid.yaml`) still rejects with an error — verifies the flag does not suppress read-phase errors.
- Note: Happy-path coverage (successful reads returning a populated report) requires a live P6 connection or WS module mocks. Deferred per Open Questions.

**Verification:**
- Existing `handleProject.test.ts` error test still passes (unchanged behaviour when `isDryRun` is omitted).
- New error-path dry-run test passes.
- `npx tsc --noEmit` shows no type errors.

---

- U3. **Entry point flag, main.ts dry-run branch, and plan output**

**Goal:** Wire the `dry-run` keyword at `argv[3]` through `index.ts` → `main()`. In `main()`, when `isDryRun=true`: skip resume/saga logic, identify unresolvable resources, call `handleProject` with `isDryRun=true` for every project and baseline, collect `DryRunProjectReport` objects, format and print the plan to the console, and return.

**Requirements:** R1–R13 (all)

**Dependencies:** U1, U2

**Files:**
- Modify: `src/index.ts`
- Modify: `src/main.ts`
- Test: `src/main.test.ts`

**Approach:**

*`src/index.ts`:*
- Detect `process.argv[3] === "dry-run"` alongside `=== "encrypt"`.
- Call `main(logger, settings, true)` instead of `main(logger, settings)`.

*`src/main.ts`:*
- Add `isDryRun?: boolean` as a third parameter.
- When `isDryRun=true`:
  - Still call `openDB` (its `db.read()` is safe — no `db.write()` follows in dry-run mode).
  - **Skip** `checkForResume` entirely.
  - Run the normal P6 reads: `getP6Settings`, `createP6Client`, `readUDFValues`, `readUDFTypeByTitle`, `readResources`, `readProjectCodeAssignments`.
  - **Guard** `originalResources.length == 0` (main.ts lines 62–64): in dry-run, instead of throwing `AppError`, add a "no resources found" entry to `validationWarnings` and continue.
  - **Skip** `compareResourceCount` — compute `unresolvedResources` (items in `originalResources` whose `Text` is not in any `newResources[].Id`) and add each to a `validationWarnings` array.
  - **Guard** the `handleProject` loop: if `resourceMap` is empty, skip all project calls and add an advisory warning to `validationWarnings`.
  - For each project: call `getBaselines` (update `getBaselines.ts` to request `'ObjectId'` in addition to `'Id'` and `'Name'` — baseline `projectObjectId` depends on it); for each project and each baseline, call `handleProject(..., isBaseline, isDryRun=true)` and push the returned `DryRunProjectReport` to a `reports` array.
  - After the loop: call `printDryRunPlan(reports, validationWarnings, p6Settings)` (defined in `main.ts`) that formats and `console.log`s the output per R8–R13.
  - Return without entering the resume or normal-project-loop sections.

*Output helper (`printDryRunPlan`):*
- Defined in `main.ts` (extraction to `src/dryRunPlan.ts` is a future cleanup if `main.ts` grows, not a decision for this unit).
- Prints header, configuration summary, validation section (✓/⚠), per-project/baseline sections, summary totals line, and closing note.
- Uses `console.log` directly (not the Winston logger). See the `logToConsole` interleaving caveat in Key Technical Decisions.

*`src/main.test.ts`:*
- Add `jest.mock("inquirer")` is already present; that covers the checkForResume guard.

**Patterns to follow:**
- `main.test.ts` abort test pattern: set `process.argv[2]` to a fixture, spy on process behaviour, call `main()`, catch any subsequent errors.
- `checkForResume.test.ts` `inquirer.prompt` mock pattern for verifying the prompt is skipped.

**Test scenarios:**
- Covers AE3. `dry-run` argument detected and routed: when `argv[3] = "dry-run"`, `main` is called with `isDryRun=true` and no mutations reach P6 or `curves.json`.
- Covers AE3. dry-run does not call `inquirer.prompt`: when `argv[3] = "dry-run"` and `curves.json` has an in-progress entry, `inquirer.prompt` is never called.
- Error path: dry-run with an unreachable P6 host still rejects with `AppError` (reads fail; same as normal mode behaviour).
- Note: Full happy-path coverage (successful reads, populated report, formatted output) requires live P6. Deferred per Open Questions.

**Verification:**
- Existing `main.test.ts` tests all pass.
- New dry-run tests pass.
- `npx tsc --noEmit` passes.
- Running `node build/build.cjs /path/to/settings.yaml dry-run` with a reachable P6 produces the formatted plan and exits 0 (manual verification when P6 is available).

---

## System-Wide Impact

- **Interaction graph:** `handleProject` is also called in the resume loop in `main.ts`. That loop is skipped entirely in dry-run mode (resume check is not run), so the new `isDryRun` parameter has no effect on the resume code path. The return type widening to `Promise<DryRunProjectReport | void>` is visible at the resume-loop call sites (main.ts lines 143 and 173), but those callers discard the return value — this is intentional and type-safe; no changes are needed at those call sites.
- **Error propagation:** AppError from P6 reads in dry-run propagates through `handleProject` → `main.ts` catch block → re-throws as AppError. Identical to normal mode.
- **State lifecycle risks:** No state mutations in dry-run. `db.write()` is never called. P6 SOAP writes are never called. curves.json format is unchanged.
- **API surface parity:** `main()` and `handleProject()` signatures change. Both are internal; the only external contract is the CLI (new `dry-run` keyword at argv[3]).
- **Integration coverage:** The dry-run path exercises the same P6 read path as the normal run up to the first write gate. End-to-end integration testing requires a live P6 instance.
- **Unchanged invariants:** Normal run behaviour (when `isDryRun` is omitted or false) is unchanged. Resume logic, saga stages, and curves.json write behaviour are all unchanged for normal runs.

---

## Risks & Dependencies

| Risk | Mitigation |
|------|------------|
| Empty `resourceMap` causes invalid SOAP filter `IN ()` in `handleProject` | Guard: when `resourceMap` is empty in dry-run, skip `handleProject` calls entirely and add an advisory warning |
| Period actuals count is always 0 when `resourceAssignments.length = 0` | Correct by design — no assignments means no period actuals to delete. Documented as deferred implementation check. |
| Ninth parameter position in `handleProject` grows unwieldy | Parameter exists in one call site (`main.ts`). Acceptable for now; refactoring to an options object is a future cleanup, not a blocker. |
| Test coverage limited without P6 | Acknowledged. Error-path and routing tests provide confidence for the wiring; happy-path is deferred to live-P6 validation. |

---

## Documentation / Operational Notes

- CLAUDE.md "Key Commands" section should note the `dry-run` invocation form: `node build/build.cjs [/path/to/settings.yaml] dry-run`. Update as part of this work or as a follow-up.
- **Interpreting warnings:** Warnings are advisory — the operator should review each warning before proceeding with a real run, but the dry-run exits 0 regardless. Common warnings (unresolvable resource, zero-assignment project) indicate configuration problems that would cause silent failures in a real run and should be investigated before proceeding.

---

## Sources & References

- **Origin document:** [docs/brainstorms/2026-04-25-dry-run-plan-mode-requirements.md](docs/brainstorms/2026-04-25-dry-run-plan-mode-requirements.md)
- Related code: `src/index.ts`, `src/main.ts`, `src/handleProject.ts`, `src/types/types.ts`
- Ideation source: `docs/ideation/2026-04-24-open-ideation.md` idea #2
