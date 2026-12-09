---
date: 2026-04-25
topic: dry-run-plan-mode
---

# Dry-Run / Plan Mode

## Problem Frame

The P6 Resource Transformation Utility performs irreversible mutations — period actual deletion, actuals zeroing, and resource reassignment — with no way to preview what a run will change before executing it. A misconfigured resource ID or wrong project code filter can silently process the wrong projects or silently drop assignments with no warning. Operators running this tool against production P6 data need a way to confirm what would change before committing.

---

## Key Flows

- F1. **Dry-run invocation**
  - **Trigger:** Operator invokes the tool with the `dry-run` mode argument before a planned production run.
  - **Steps:**
    1. Tool reads and applies `settings.yaml`.
    2. Tool connects to P6 and runs all read operations: resolves UDF types, resolves resource ObjectIds, reads project code assignments, reads baselines, reads resource assignments and period actuals per project and baseline.
    3. Tool evaluates validation: flags any resource that fails to resolve and any project with zero applicable assignments.
    4. Tool prints a formatted plan to the console: configuration summary, validation results, per-project and per-baseline details, summary totals.
    5. Tool exits with code 0.
  - **Outcome:** Operator has a complete picture of what the real run would change, including any configuration problems, before any mutation is executed.
  - **Covered by:** R1–R12

---

## Requirements

**Invocation**

- R1. The tool supports a `dry-run` mode activated by passing `dry-run` as the third positional command-line argument (the same position as the existing `encrypt` keyword), e.g. `node build/build.cjs /path/to/settings.yaml dry-run`.
- R2. In dry-run mode, no P6 write operations are executed — no resource assignment updates, no period actual deletions, no UDF value creation or deletion, no writes to `curves.json`.

**Validation**

- R3. Dry-run validates that the configured Temp Actuals UDF type exists in P6 and is readable; a missing UDF type is reported as a warning in the plan output.
- R4. Dry-run resolves all configured resource IDs (from New Resource UDF values) to P6 ObjectIds; any resource that fails to resolve is flagged as a warning in the plan output, and its associated assignments are noted as unprocessable.
- R5. Dry-run flags any project (or baseline) that would be processed but has zero resource assignments for the configured old resource as a warning.

**Plan output**

- R6. Dry-run reads resource assignments for each project and baseline that the project code filter would select.
- R7. Dry-run reads period actuals for each project and baseline included in the plan.
- R8. The plan output includes, for each project and baseline: project name and ObjectId, resource swap (old resource ID → new resource ObjectId), resource assignment count, and period actuals count that would be deleted.
- R9. The plan output opens with a configuration summary: the configured UDF titles, project code filter, and validation results (UDF type found/missing, count of resources resolved vs unresolvable).
- R10. The plan output closes with a summary totals line: total projects, total baselines, total assignments that would be updated, total period actuals that would be deleted, and total warning count.
- R11. Warnings are visually distinguished from informational items in the plan output (e.g., a `⚠` prefix on warning lines).
- R12. Dry-run prints to the console (stdout) only; no separate output file is written.
- R13. Dry-run exits with code 0 regardless of warnings found; warnings are advisory only.

---

## Acceptance Examples

- AE1. **Covers R4, R11.** Given a resource ID in the New Resource UDF values that has no matching P6 Resource record, when dry-run runs, the plan output includes a `⚠` warning for that resource, notes its assignments as unprocessable, and continues processing the remaining resources.

- AE2. **Covers R5, R11.** Given a project matching the transform project code filter but with zero resource assignments for the configured old resource, when dry-run runs, the plan output includes a `⚠` warning for that project and still reports assignment count as 0.

- AE3. **Covers R2, R13.** Given a settings file that would cause mutations in 5 projects if run normally, when dry-run runs, no P6 write operations are executed, `curves.json` is unchanged, and the process exits with code 0.

- AE4. **Covers R8, R10.** Given 2 projects with 3 baselines between them, 47 assignments and 12 period actuals across all projects/baselines, when dry-run runs, the summary line reads: Projects: 2, Baselines: 3, Assignments to update: 47, Period actuals to delete: 12, Warnings: 0.

---

## Success Criteria

- An operator can run dry-run immediately before a production run and read a plan that shows exactly which projects and baselines would be transformed, how many assignments and period actuals would be affected, and any configuration problems that would cause silent failures.
- A planner reading this document can implement the feature without needing to decide what information is included in the output, what constitutes a warning, or how the flag is invoked.

---

## Scope Boundaries

- JSON output format — console output only in this version; JSON can be added if scripting use cases emerge.
- Exiting with a non-zero code when warnings are found — dry-run is advisory; run-blocking validation belongs in the Fail-Fast Contract (idea #3).
- Settings.yaml schema validation (Zod or equivalent) — that is idea #3's domain.
- Partial dry-run covering only a subset of projects.
- Any mutation to P6 or to `curves.json`.

---

## Key Decisions

- **Full detail over fast-and-cheap:** dry-run reads assignments and period actuals per project and baseline to show exact counts. This produces the same P6 read traffic as a real run but gives maximum confidence. A config-only fast mode was considered but rejected — the value of dry-run is knowing the scale of change, not just that the configuration parses.
- **Console output only:** the primary use case is an operator reviewing interactively before running. JSON output adds complexity before there is a known scripting use case.
- **Warnings only, exit 0:** validation problems are surfaced but do not prevent the run or produce a non-zero exit code. The operator decides whether to proceed. Coupling dry-run to run-blocking logic is idea #3's responsibility, not this feature's.
- **Positional flag (`dry-run`):** follows the existing CLI convention (the `encrypt` keyword uses the same positional slot). Avoids introducing a flag-parsing library.

---

## Dependencies / Assumptions

- The existing read WS modules (`readResourceAssignments`, `readResourceAssignmentPeriodActuals`, `readUDFValues`, `readUDFTypes`, `readProjectCodeAssignments`, `readBaselineProjects`, `readResources`) are sufficient — no new P6 API calls are needed.
- The `encrypt` and `dry-run` modes are mutually exclusive; the positional slot holds only one keyword at a time.

---

## Outstanding Questions

### Deferred to Planning

- [Affects R6, R7][Technical] Whether the dry-run execution path re-uses `handleProject` with a `isDryRun` flag, or a separate dry-run-specific orchestration function — the plan should decide based on how cleanly the two paths can share read logic without coupling.

---

## Next Steps

-> `/ce-plan` for structured implementation planning
