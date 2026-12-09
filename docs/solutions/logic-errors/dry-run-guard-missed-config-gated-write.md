---
last_updated: 2026-12-09
title: Dry-run early return missed a settings-gated P6 write in handleProject
date: 2026-12-09
category: logic-errors
module: handleProject / dry-run mode
problem_type: logic_error
component: service_layer
symptoms:
  - With updatePeriods set to true, a dry-run called updateResourceAssignmentPeriodActuals against P6
  - A clean dry-run plan said "No changes made" while one SOAP write had already run
  - Dry-run aborted when curves.json could not be opened, although dry-run never needs it
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [dry-run, write-guard, handleproject, update-periods, p6-web-services, curves-json]
---

# Dry-run early return missed a settings-gated P6 write in handleProject

## Problem

Dry-run mode must not write to P6 or to `curves.json`. The design put one early `return` in `handleProject` after the reads and before the first write. But one P6 write ran before that return whenever `settings.updatePeriods` was `"true"`. In that case a dry-run changed live P6 data. If the plan had no warnings or errors, it still reported that nothing had changed.

## Symptoms

- With `updatePeriods: true` in `settings.yaml`, running `node build/build.cjs <settings-path> dry-run` called `updateResourceAssignmentPeriodActuals`. That is a P6 write.
- If the plan had no warnings or errors, the printout still ended with "No changes made".
- A related problem: `main` opened `curves.json` with `openDB` before branching on dry-run. If the file was missing or unwritable, the dry-run failed, although a dry-run never uses curve data.

## What Didn't Work

- **Planning the guard by counting write calls.** The plan said `handleProject` had "5 SOAP writes + 3 `db.write()`", all skipped (`docs/plans/2026-04-25-002-feat-dry-run-plan-mode-plan.md:115`). The update of period actuals sits between the read of period actuals and the planned return, and only runs when a setting is on. The count missed it. The default `updatePeriods: false` (`settings - template.yaml:20`) also hid it from tests.
- **Assuming `openDB` was harmless in dry-run.** The plan reasoned that `db.read()` is safe because no `db.write()` follows (plan lines 78 and 260). That is true, but opening the file can still throw, so a dry-run depended on local state it never needed. The code review that followed found this (finding R2).

## Solution

There are two guards and two early returns in `handleProject`, plus a dry-run path in `main` that has no way to write `curves.json`:

1. Saving curves is wrapped in `if (!isDryRun)` (`src/handleProject.ts:95`). It cannot sit after the early return because the period-actuals read comes later.
2. The settings-gated write needs its own condition (`src/handleProject.ts:154`):

   ```ts
   // before (PR #1)
   if (settings.updatePeriods == "true") {
   // after PR #1
   if (settings.updatePeriods == "true" && !isDryRun) {
   // current, now that settings are validated into real booleans (PR #4)
   if (settings.updatePeriods && !isDryRun) {
   ```

3. Early return with the report, after the period-actuals read and before `writeStage` and the delete (`src/handleProject.ts:172`).
4. A second early return for projects with no matching assignments (`src/handleProject.ts:197`). These projects skip the `if (resourceAssignments.length > 0)` block, so without this return they would run the later SOAP writes.

In `main`, a dry-run branches into its own function before `openDB` is ever called (`src/main.ts:41`, `dryRun` at `src/main.ts:252`). It reads unfinished `curves.json` entries with `readProjectsReadOnly` (`src/openDB.ts`), a plain file read with no write path, and passes `handleProject` an in-memory stub `db` (`src/main.ts:277`):

```ts
const db = { data: { projects: [] }, write: async () => {} } as any;
```

The fixes were merged to `main` in PR #1 (https://github.com/UsingPrimavera/rtu/pull/1) on 2026-12-09. PR #4 (https://github.com/UsingPrimavera/rtu/pull/4) later added the read-only `curves.json` read and the boolean settings.

## Why This Works

`handleProject` mixes reads and writes in one function. One early return protects only the writes that come after it. Any write that runs before the return, including one that only runs when a setting is on, needs its own `!isDryRun` check. The `updatePeriods` write has to come before the delete: the code comment says deleting period actuals can fail if they aren't updated first. So it can't simply be moved after the return.

`updatePeriods` is a real boolean. `getSettings` still parses YAML with the `failsafe` schema, which returns every value as a string (`src/Settings.ts:52`), but `validateSettings` converts it before any run starts (`src/validateSettings.ts:41`). A string `"false"` reaching this check would be truthy, so code that calls `handleProject` must pass validated settings.

A dry-run only reads `curves.json`, through a function with no write path, and gives `handleProject` a stub `db` whose `write` does nothing. Even if a guard is missed later, the dry-run cannot change local recovery data.

## Prevention

- **When you add or move any write in `handleProject`**, check whether it runs before the dry-run return at `src/handleProject.ts:172` or on the no-assignments path before `:197`. If it does, give it its own `!isDryRun` check. Writes include `create*`, `update*` and `delete*` calls under `src/ws/`, plus `db.write()` and `writeStage`. The failure-path cleanup that removes a project's `curves.json` entry (`src/handleProject.ts:357`) is one such write, and is guarded the same way.
- **Check every settings-gated branch with the setting turned on.** The default settings won't reach them.
- **Keep the dry-run no-write tests passing.** `src/main.test.ts` runs dry-runs with `updatePeriods: true` and the `src/ws/` modules mocked, and asserts that no create, update or delete call is made, `db.write` is never called, and `curves.json` is byte-for-byte unchanged. Add any new write function to that test's list of write mocks.
- **Don't give dry-run access to real state.** Pass it a stub or read-only object rather than the real one plus a promise not to write.

## Related Issues

- Plan: `docs/plans/2026-04-25-002-feat-dry-run-plan-mode-plan.md`
- Requirements: `docs/brainstorms/2026-04-25-dry-run-plan-mode-requirements.md` (R2: no writes in dry-run)
- Saga-log stages (`writeStage`) come from the earlier saga-log feature. In a dry-run they are skipped by the same early return.
