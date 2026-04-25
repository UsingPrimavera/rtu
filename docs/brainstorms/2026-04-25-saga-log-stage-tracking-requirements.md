---
date: 2026-04-25
topic: saga-log-stage-tracking
---

# Saga Log / Stage Tracking

## Problem Frame

The P6 RTU performs irreversible mutations across a multi-step pipeline (delete period actuals, create temp UDFs, zero actuals, apply new resource). When a run crashes mid-transform, the operator has no local record of which pipeline stage each project reached. Recovery requires manually inspecting P6 state across multiple object types to determine what was done and what remains. This feature records the pipeline stage for each in-progress project in `curves.json` and, on startup, detects incomplete runs and prompts the operator to resume or abort.

---

## Actors

- A1. **Operator**: The person running the tool. Views the startup prompt, chooses resume or abort, and monitors execution output.

---

## Key Flows

- F1. **Normal run — no prior in-progress projects**
  - **Trigger:** Operator runs the tool; `curves.json` contains no project entries at startup.
  - **Actors:** A1
  - **Steps:** Tool starts normally. As each `proj` is processed, stage updates are written to `curves.json` before each key pipeline step. On successful completion, the project's entry is removed from `curves.json`.
  - **Outcome:** No change to the operator's visible experience. `curves.json` is empty after a clean run.
  - **Covered by:** R1, R2, R3

- F2. **Startup with in-progress projects — operator chooses resume**
  - **Trigger:** Operator runs the tool; `curves.json` contains one or more project entries with stage data from a prior crashed run.
  - **Actors:** A1
  - **Steps:** (1) Tool detects in-progress entries before any P6 calls. (2) Prompt lists each in-progress project with its ID, name, last stage, and baseline flag. (3) Operator selects "resume". (4) Tool re-runs `handleProject` from the beginning for each in-progress project, then continues the normal run for remaining projects.
  - **Outcome:** In-progress projects are re-processed. Idempotency guards (curves already in DB, temp UDFs already present in P6) prevent double-work for steps already completed.
  - **Covered by:** R4, R5, R6

- F3. **Startup with in-progress projects — operator chooses abort**
  - **Trigger:** Operator runs the tool; `curves.json` contains in-progress entries.
  - **Actors:** A1
  - **Steps:** (1) Tool detects in-progress entries. (2) Prompt lists in-progress projects. (3) Operator selects "abort". (4) Tool exits immediately.
  - **Outcome:** Tool exits cleanly. `curves.json` and P6 state are unchanged.
  - **Covered by:** R4, R7

---

## Requirements

**Stage recording**
- R1. Before each destructive or significant pipeline step, write the current stage name to the project's `curves.json` entry. Stages in order: `CURVES_SAVED`, `PERIOD_ACTUALS_DELETED`, `TEMP_UDFS_CREATED`, `ACTUALS_ZEROED`, `NEW_RESOURCE_APPLIED`.
- R2. Each stage entry includes: stage name and timestamp of the write.
- R3. On successful pipeline completion, remove the project entry from `curves.json` as currently — no terminal stage is persisted.

**Startup detection and prompt**
- R4. On startup, before any P6 calls, check `curves.json` for existing project entries. Any entry present = in-progress from a prior run.
- R5. When in-progress entries exist, display a prompt listing each in-progress project: project ID, project name, last stage reached, and whether it is a baseline. Offer two choices: resume or abort.
- R6. When the operator selects "resume", re-run `handleProject` from the beginning for each in-progress project, then continue the normal run for remaining projects (if any).
- R7. When the operator selects "abort", exit immediately leaving `curves.json` and P6 state unchanged.

**Project metadata in curves.json**
- R8. Store project name alongside the project entry in `curves.json` so it is available for display at startup without a P6 call.
- R9. Store whether a project entry is a baseline in `curves.json`.

---

## Acceptance Examples

- AE1. **Covers R4, R5.** Given `curves.json` contains one entry for project `PROJ-001` (a baseline) at stage `ACTUALS_ZEROED`, when the tool starts, the operator sees a prompt listing `PROJ-001 (baseline) — last stage: ACTUALS_ZEROED` with resume and abort options.

- AE2. **Covers R6.** Given the prompt from AE1, when the operator selects "resume", `handleProject` is called for `PROJ-001` from the beginning. Curves are already in `curves.json` so the curve-save step is skipped. Temp UDFs already exist in P6 so the create-UDF step skips already-present entries.

- AE3. **Covers R7.** Given the prompt from AE1, when the operator selects "abort", the tool exits cleanly. `curves.json` remains unchanged. No P6 calls are made.

---

## Success Criteria

- An operator who experiences a mid-transform crash can determine what pipeline stage each affected project reached from the startup prompt, without manually querying P6.
- Re-running the tool after a crash allows the operator to complete the transform for affected projects in one additional execution without data duplication or further corruption.

---

## Scope Boundaries

- Automatic resume without a prompt is out of scope.
- Deleting temp UDFs in P6 on abort is out of scope — deferred to the UDF Orphan Cleanup feature.
- Stage-aware skip-ahead (jumping directly to the failed step rather than re-running from the beginning) is out of scope.
- Tracking stages at the `projectCodeAssignment` level (outer loop) is out of scope — tracking is per `proj` since that is the unit `handleProject` processes.
- Crash recovery for the main startup sequence (before the project loop begins) is out of scope.

---

## Key Decisions

- **Intent log (write before)**: Stages are written before each destructive step. If the process crashes during the P6 call, the recorded stage reflects that the step was imminent rather than falsely claiming it completed. Since resume re-runs from the beginning anyway, the precise distinction between "started" and "completed" does not affect recovery behavior.
- **Resume re-runs from the beginning**: Rather than implementing stage-aware skip-ahead, resume calls `handleProject` from the start. The existing idempotency guards — curve-save check (`handleProject.ts` ln 71) and temp UDF dedup filter (ln 161) — prevent duplicated work for already-completed steps.
- **Abort is exit-only**: Temp UDF cleanup on abort is deferred to the UDF Orphan Cleanup feature, keeping this feature's scope bounded.

---

## Dependencies / Assumptions

- The existing idempotency guards in `handleProject.ts` are sufficient to prevent duplicate work when re-running from the beginning after a crash at any stage.
- The `inquirer` dependency (already present) is sufficient for the interactive resume/abort prompt.

---

## Outstanding Questions

### Resolve Before Planning

*(none)*

### Deferred to Planning

- [Affects R1, R2, R8, R9][Technical] How should `DataProject` be extended to carry stage, timestamp, project name, and baseline flag — a flat extension or a nested stage sub-object?
- [Affects R6][Technical] When `deleteResourceAssignmentPeriodActuals` is called with an empty array (period actuals already deleted on resume), does it no-op cleanly or require a guard?

---

## Next Steps

-> `/ce-plan` for structured implementation planning
