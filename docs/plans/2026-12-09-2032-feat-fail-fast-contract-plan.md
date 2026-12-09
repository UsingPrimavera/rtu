---
title: Fail-Fast Contract - Plan
type: feat
date: 2026-12-09
topic: fail-fast-contract
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Fail-Fast Contract - Plan

## Goal Capsule

- **Objective:** Whoever starts an RTU run can trust the result, whether that is a person at a console or a scheduled job. Either the run stopped before touching P6 and says why, or it says exactly how far it got and what needs attention.
- **Means:** One set of startup checks shared by dry-run and real runs, an outcome-based exit code decided from the state left at the end of the run, and a single process-exit layer (KTD1, KTD2).
- **Product authority:** Barrie Callender, through the brainstorm and the plan-time synthesis. This plan covers Idea 3 in `docs/ideation/2026-04-24-open-ideation.md`.
- **Open blockers:** None. The P6 server is offline, so behaviour that depends on P6 (case handling of resource IDs, real login with the new boolean settings) is verified with mocks now and checked live later. See the Verification Contract.
- **Stop conditions:** Stop and ask if implementation shows that a requirement cannot hold without changing P6 data handling beyond `curves.json`, or that the saved-mapping change (R18) can't be read back by the version that writes it.
- **Execution profile:** Six units in dependency order. Each lands as its own commit with its tests. One implementer, no parallel streams.

---

## Product Contract

Product Contract preservation: changed: R11, R12, R13, R14 (exit 3 is now decided by unfinished projects left at the end of the run, not by when the error happened). Added R18–R23 (saved mapping on resume, credentials, dry-run sees unfinished projects, boolean settings, no marked projects, chains). All confirmed by the user in the plan-time synthesis.

### Summary

A single set of startup checks runs before any P6 change, in both dry-run and real runs. It checks the settings file, every old-to-new resource mapping, the Temp Actuals UDF type, and that P6 can be reached, lists every problem at once, and stops with nothing changed. Each run ends with an exit code based on outcome:

- 0: success
- 1: stopped before any change
- 2: finished, but some projects failed
- 3: projects left half-transformed

A run with no one present never waits for a prompt.

### Problem Frame

The RTU is run both by hand (often a dry-run first) and unattended, from Task Scheduler or a script. Today a run that hit trouble can look successful:

- When a project fails, the error is logged, the run carries on, and the process still exits 0. A scheduled job cannot tell that anything went wrong.
- Settings are never checked when loaded. Every value arrives as text, so true/false settings set to `false` are silently treated as true. A missing value only shows up as an error at the first P6 call.
- An old resource whose new-resource ID doesn't exactly match a P6 resource is dropped from the mapping with only a debug-level log entry. The existing count check stops the run when the number of resources found differs. But that same check also wrongly stops a valid setup where two old resources map to one new resource.
- A fatal error ends as an unhandled crash, not a controlled exit, and the final log lines can be lost.
- After a crash, the next run asks "Resume or Abort?". With no one there to answer, a scheduled run hangs or fails, and choosing Abort exits 0.

These gaps matter more than usual because the tool changes production project data in stages that can't be undone. An operator needs to know whether P6 was touched.

---

### Key Decisions

- **Stop the whole run on any bad mapping.** Changing nothing is safer than transforming some resources and leaving a project half-swapped. A partial-transform mode and an optional `--strict` switch were both considered and dropped. Governs R4, R5, R23.
- **Allow merges (many old resources to one new resource).** Consolidating resources is a real use case. Replace the current count comparison with a check of each mapping. Governs R6.
- **Exit codes describe the outcome, not the cause.** The question a scheduled job needs answered is "was P6 changed, and do I need to look?". The exact cause goes in the log. The ideation's five cause-based codes and a plain 0/1 were both considered. Governs R11, R12, R14.
- **Dry-run exit codes match the real run.** A script can use dry-run as a go/no-go check before the real run. Governs R13, R20.
- **An unattended run stops when there are unfinished projects.** A person decides whether to Resume. Auto-resume was rejected because an unknown crash cause would just repeat. Governs R16, R19.
- **Treat a case-only mismatch as a bad mapping.** It's unknown whether P6 treats resource IDs case-insensitively, so the safer reading stops the run and gives a hint. Governs R5.
- **The startup checks are shared by dry-run and real runs.** The plan and the real run can't disagree about whether a run is viable. Governs R1.
- **A resumed project keeps its original mapping.** Fixing a mapping after a crash must not strand zeroed actuals or move them to a different resource. Governs R18.

---

### Requirements

**Startup checks**

- R1. Before any change to P6 or `curves.json`, both real runs and dry-runs run the same startup checks: R2–R10, R19 and R23. Dry-run also applies R20. All problems found are reported together, not one at a time.
- R2. If any startup check fails, a real run stops with no change to P6 or `curves.json` and exits 1. The report names every problem and what to fix.
- R3. The settings file is checked as soon as it is loaded, before any connection to P6 and before logging starts. Each required setting must be present and the right kind: a number, true/false, a known logging level, a URL, or a writable log folder.
- R4. Every old resource that has a New Resource UDF value must map to an existing P6 resource. Each failure lists the old resource, the UDF value, and the reason.
- R5. A UDF value that matches a P6 resource ID only when upper/lower case or surrounding spaces are ignored counts as a failed mapping. Its message includes a "did you mean" hint naming the P6 resource.
- R6. Two or more old resources mapping to the same new resource is valid and not reported as a problem.
- R7. Finding no resources at all with a New Resource UDF value is a startup failure.
- R8. A missing Temp Actuals UDF type is a startup failure in both modes.
- R9. If P6 can't be reached or login fails during the startup checks, that is a startup failure. The message says which of the two happened, and flags an empty decrypted password as a likely key problem.
- R10. A setting name the tool doesn't recognise, such as a misspelling, produces a warning naming it, not a failure.

**Exit codes and run outcome**

- R11. Every run ends with one of these exit codes:

  | Code | Meaning |
  |---|---|
  | 0 | Success: every project processed |
  | 1 | Stopped before any P6 change (startup checks, unattended resume stop, Abort, or Ctrl+C at a prompt) |
  | 2 | Finished, but one or more projects or baselines failed before any P6 change was made to them |
  | 3 | Finished or stopped with at least one project left part-way transformed: P6 is partly changed, so run again to resume |

- R12. A real run that gets past the startup checks and the Resume/Abort step has its exit code decided from what is left when it ends. Stops before that point exit 1, per R2, R16 and R17. If unfinished projects remain in `curves.json` it exits 3, otherwise 2 if any project or baseline failed, otherwise 0. It ends with a summary listing each failed project, its baselines, and the stage each one reached.
- R13. Dry-run uses the same codes. It exits 1 when the startup checks would stop a real run, 2 when any project's plan has an error, and 0 otherwise. When P6 can't be reached it prints only the configuration and problems; otherwise it prints its plan. The "incomplete" banner appears only when the exit code is not 0.
- R14. An unexpected error that ends the run is mapped by the R12 rule, so a crash after a project started its P6 changes exits 3.
- R15. Every error that ends a run is written to the log, and the log is flushed before the process exits. An error before logging can start is printed to the console instead. No run ends as an unhandled crash.

**Prompts and people**

- R16. When unfinished projects are found and no person is present to answer Resume/Abort, the run lists them, makes no changes, and exits 1. The message says P6 is already partly changed by the earlier run and must be resumed by hand.
- R17. When a person chooses Abort, the run exits 1.
- R19. Blank username or password in the settings file means "ask for them" when a person is present. With nobody present it is a startup failure. Encrypt mode refuses to run with nobody present.

**Resume safety**

- R18. A project resumed after a crash uses the old-to-new resource mapping it started with, not the current one.

**Additional checks**

- R20. Dry-run reads `curves.json` without ever changing it. It reports unfinished projects, and exits 1 when they would stop an unattended real run.
- R21. True/false settings (`nonce`, `timestamp`, `created`, `logToConsole`, `updatePeriods`) take effect as written, and dry-run shows the values in effect.
- R22. Finding no projects marked for transformation is a warning, and the run exits 0.
- R23. A mapping chain (one resource is both an old and a new resource) or a resource mapped to itself is a startup failure.

---

### Acceptance Examples

- AE1. **Covers R1, R2, R4.** Given two UDF values that name non-existent resources and one settings value of the wrong kind, when a real run starts, then all three problems appear in one report, P6 is unchanged, and the exit code is 1.
- AE2. **Covers R5.** Given a UDF value `Elec-New-01` and a P6 resource `ELEC-NEW-01`, when the startup checks run, then the run stops with a mapping failure whose message suggests `ELEC-NEW-01`.
- AE3. **Covers R6.** Given OLD-ELEC-01 and OLD-ELEC-02 both mapped to NEW-ELEC, which exists, when a real run starts, then the startup checks pass and both are transformed to NEW-ELEC.
- AE4. **Covers R12.** Given five projects where one fails while reading its assignments, before any P6 change, when the run ends, then the other four are transformed, the summary names the failed project, and the exit code is 2.
- AE5. **Covers R13.** Given a missing Temp Actuals UDF type, when dry-run runs, then it prints its plan marked incomplete and exits 1.
- AE6. **Covers R16.** Given a `curves.json` entry left at stage ACTUALS_ZEROED by a crashed run, when a scheduled run starts with no interactive console, then it lists the project, changes nothing, and exits 1.
- AE7. **Covers R10.** Given `updatePeriod: true` (a misspelling of `updatePeriods`), when the settings are loaded, then a warning names `updatePeriod` and the run continues.
- AE8. **Covers R12, R14.** Given a project that fails after its temporary UDF values were created, when the run ends, then that project is still listed in `curves.json`, the summary shows its stage, and the exit code is 3.
- AE9. **Covers R18.** Given a project that crashed at ACTUALS_ZEROED while OLD-A mapped to NEW-A, and the UDF was then changed to map OLD-A to NEW-B, when a person resumes, then the project's assignments move to NEW-A.
- AE10. **Covers R19.** Given a blank password and no interactive console, when a run starts, then it stops at startup with exit 1 and never waits for input.
- AE11. **Covers R20.** Given an unfinished `curves.json` entry, when dry-run runs, then it lists the entry, `curves.json` is byte-for-byte unchanged, and the exit code is 1.

---

### Success Criteria

- From the exit code alone, a scheduled job can tell four cases apart: "this run changed nothing; fix what the log says and rerun" (1), "check the log for failed projects" (2), "P6 is partly changed, resume needed" (3), and success (0).
- No misconfiguration covered by R3–R9, R19 or R23 reaches the first P6 write.

---

### Scope Boundaries

- Deferred for later: SOAP call timeouts (Idea 4), machine-readable JSON output, automatic resume for unattended runs, and a lock against two runs sharing `curves.json` at once.
- Not included: a `--strict` switch or any mode that transforms only the good mappings.
- Not included: retrying failed projects within the same run.
- Considered and not built: special handling when Task Scheduler kills the process. A killed process can't set its own exit code, and `curves.json` already records where it stopped. Revisit only if operators misread killed runs.

### Deferred to Follow-Up Work

- Fix the `.env` path at `src/index.ts:9`. It builds `<settings path>/settings.yaml/.env`, which can't exist, so `RES_PRIVATE_KEY` probably never loads. This is a probable existing bug, untested, and should be fixed on its own. R9's message is designed to point at it.
- Live smoke test against the upgraded P6 server once it is back online (see the Verification Contract).

---

### Dependencies / Assumptions

- "A person is present" means both the console's input and output are interactive (KTD4).
- Task Scheduler reports a process's exit code as the task's "Last Run Result". The tool is packaged as a Windows x64 executable on Node 16 (`package.json:12`).
- How P6 treats case in resource IDs can't be checked while the server is offline (R5). The design works either way (KTD6).
- Honouring `nonce`/`timestamp`/`created` = `false` may change how some sites log in (R21). Dry-run shows the values in effect so the change is visible before a real run.

---

### Sources / Research

- `docs/ideation/2026-04-24-open-ideation.md`: Idea 3, Fail-Fast Contract.
- `docs/plans/2026-04-25-002-feat-dry-run-plan-mode-plan.md`: the dry-run validation this work builds on.
- `docs/solutions/logic-errors/dry-run-guard-missed-config-gated-write.md`: dry-run must not write to P6 or `curves.json`. This shapes how dry-run reads `curves.json` in U4.
- `src/Settings.ts:39`: settings are parsed with the YAML `failsafe` schema, so every value arrives as a string and blank values arrive as `""`.
- `src/getP6Settings.ts:9`: the blank-credentials prompt checks for `null`, so it never fires.
- `src/createP6Client.ts`: `nonce`/`timestamp`/`created` are passed straight to soap's `WSSecurity`, which treats any non-empty string as true.
- `src/createLogger.ts`: both transports set `handleExceptions: true`. With winston 3.17's default `exitOnError`, that ends the process with exit 1 after an uncaught exception.
- `src/main.ts`: the dry-run branch's validation is the start point for the startup checks. The other relevant parts are:
  - `compareResourceCount`, which blocks merges
  - the silent `resourceMap` filter
  - the per-project and resume-loop catch blocks
  - the `process.exit(0)` on Abort
- `src/handleProject.ts`: saga stages are written before each P6 write, and an entry is removed only when the project succeeds.
- `src/index.ts:14-21`: settings and the logger are created at top level with no error handling, and `main()` is called without `await`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Decide the exit code once, at the end, from the run's state.** A run-outcome record collects startup problems, failed projects, and whether a prompt stopped the run. The mapping checks in this order:
  1. A startup problem, a stop at a prompt, or a dry-run outcome is decided first: 1, or 2/0 for a clean dry-run per R13.
  2. Only after that, for a real run that reached transformation, is `curves.json` checked for unfinished entries, and the R12 rule maps the record to 3, 2 or 0. Picking codes at each error site would repeat the bug the spec-flow check found, where a half-swapped project reported 2.
- KTD2. **One process-exit layer in `src/index.ts`.** `main()` is awaited inside a single top-level handler. That handler also covers `unhandledRejection` and `uncaughtException`, maps through KTD1, sets `process.exitCode`, and ends the logger, waiting for it to flush. Winston's `exitOnError` is turned off so the library no longer ends the process. Today's `process.exit(0)` on Abort becomes a normal return with outcome 1.
- KTD3. **Hand-written settings validation, no new dependency.** About 15 fixed fields need specific messages. That includes the R10 unknown-name warnings and the R19 blank-credentials rule, which depends on whether a person is present. A small validator that turns the failsafe strings into correctly typed values costs less than adding Zod to the esbuild bundle and the Node 16 pkg executable. Validation returns typed settings plus lists of problems and warnings. Warnings are kept until the logger exists.
- KTD4. **One `isInteractive()` check guards every prompt.** It is true only when both stdin and stdout are TTYs. `checkForResume`, `getCreds` and `doEncrypt` consult it before prompting. Ctrl+C at a prompt (inquirer's `ExitPromptError`) maps to outcome 1.
- KTD5. **Startup checks are one module returning a report, used by both modes.** Order: settings (before logging), then unfinished `curves.json` entries, then P6 login, then UDF values, Temp Actuals UDF type, resources and mappings. Everything found is reported together. Dry-run reads `curves.json` with a read-only open that has no write path. It does not swap in the in-memory stub when it reads, which keeps the learning-doc invariant. The Resume/Abort question is asked only after the checks pass.
- KTD6. **Resolve mappings in two passes so the R5 hint works whatever P6 does with case.** The exact `Id IN (...)` read stays as the primary lookup, and matching in code is exact. Any UDF value left unmatched gets a second, bounded lookup to find near-matches that differ only in case or surrounding spaces. How that lookup is filtered is decided in U4 against the P6 filter grammar. UDF values containing a quote are reported as mapping problems before any filter string is built.
- KTD7. **Saga entries save their mapping.** The `curves.json` project entry gains the old-to-new ObjectId pairs relevant to that project, written with the CURVES_SAVED stage. A resume uses the saved pairs. An entry with no saved mapping (written by an older version) resumes with the current mapping and logs a warning, which is today's behaviour. A project that fails while still at CURVES_SAVED has its entry removed, because no P6 change was made.

### High-Level Technical Design

Run flow and exit-code decision. The diagram is a reading aid; the R-IDs and KTDs carry the rules.

```mermaid
flowchart TB
  A[Start: load settings file] --> B{Settings valid? R3 R10 R19 R21}
  B -->|no| X1[Print problems to console<br/>exit 1]
  B -->|yes| C[Create logger, flush buffered warnings]
  C --> D[Startup checks KTD5:<br/>unfinished entries, login,<br/>UDFs, mappings R4-R9 R23]
  D -->|problems, real run| X2[Report all, exit 1]
  D -->|problems, dry-run| P1[Print plan or config only R13, exit 1]
  D -->|ok, dry-run| P2[Print plan, exit 0 or 2]
  D -->|ok, real run| E{Unfinished entries?}
  E -->|none| G[Transform projects]
  E -->|yes, nobody present| X3[List them, exit 1 R16]
  E -->|yes, person present| F{Resume or Abort}
  F -->|Abort / Ctrl+C| X4[exit 1 R17]
  F -->|Resume, saved mapping R18| G
  G --> H[Run outcome at end KTD1]
  H --> I{Unfinished entries left?}
  I -->|yes| X5[Summary, exit 3]
  I -->|no| J{Any failures?}
  J -->|yes| X6[Summary, exit 2]
  J -->|no| X7[exit 0]
```

### Assumptions

- ESM Jest needs `jest.unstable_mockModule` with dynamic imports to mock `src/ws/` modules. No existing test mocks P6 calls this way, so U4 and U6 set up the pattern.
- Existing tests that call the real P6 server (`src/main.test.ts` "index test", `src/handleProject.test.ts`) will fail while the server is offline. They are not counted against this work, and no new test depends on a live server.

---

## Implementation Units

### U1. Run outcome and process-exit layer

**Goal:** Every run ends through one handler that logs, flushes, and sets an exit code from the run's outcome.

**Requirements:** R11, R12, R14, R15, R17; KTD1, KTD2.

**Dependencies:** None.

**Files:**
- `src/runOutcome.ts` (new)
- `src/runOutcome.test.ts` (new)
- `src/index.ts`
- `src/createLogger.ts`
- `src/main.ts`
- `src/main.test.ts`

**Approach:**
1. Add a run-outcome record (startup problems, failed projects with stage reached, stopped-by-prompt, dry-run) and a pure function that applies KTD1's ordering. Stops and dry-run are decided before the unfinished-entries check.
2. In `src/index.ts`, await `main()` inside one handler. Register `unhandledRejection`/`uncaughtException` handlers that route through the same mapping. Set `process.exitCode`, then end the logger and wait for it to finish.
3. Set `exitOnError: false` on the winston logger.
4. `main` returns its outcome instead of only throwing. Replace `process.exit(0)` on Abort with returning outcome 1.

**Patterns to follow:** `AppError` for labelled errors. Keep the outer catch's logging in `main.ts`.

**Test scenarios:**
- No failures and no unfinished entries map to 0.
- One failed project and no unfinished entries map to 2.
- Any unfinished entry left maps to 3, even when the failure list is empty, as after a crash.
- A startup-problem outcome maps to 1.
- A stopped-by-prompt outcome maps to 1.
- A stopped-by-prompt outcome with unfinished entries present still maps to 1, not 3.
- A dry-run outcome that hits a thrown error while unfinished entries exist maps to 1.
- Covers R17: with Abort chosen (mocked prompt), `main` returns outcome 1 and makes no P6 calls. This replaces the current `process.exit(0)` test.
- A thrown error from `main` is logged and produces a non-zero mapped code rather than an unhandled rejection.

**Verification:** The process never calls `process.exit` directly, and every exit path goes through the mapping function.

---

### U2. Settings validation

**Goal:** Bad settings are reported all at once before logging or any P6 connection, and good settings arrive correctly typed.

**Requirements:** R3, R10, R19 (the settings side), R21; KTD3.

**Dependencies:** U1.

**Files:**
- `src/validateSettings.ts` (new)
- `src/validateSettings.test.ts` (new)
- `src/Settings.ts`
- `src/index.ts`
- `src/getP6Settings.ts`
- `src/createLogger.ts`
- `tests/` settings fixtures (new invalid variants)

**Approach:**
1. Validate the parsed failsafe object against the known shape. Check required presence, numbers, true/false, logging level, URL form, and that the log folder exists or can be created and written to. Convert values to real types.
2. Collect unknown setting names as warnings, kept until the logger exists, then logged.
3. Blank username/password become "prompt needed". The R19 decision depends on `isInteractive()` from U3, so the result carries that flag and `src/index.ts` applies it once U3 lands.
4. On problems, print them to the console and end with outcome 1 through U1, before `createLogger` runs.
5. Replace the `=== null` check in `src/getP6Settings.ts` with the "prompt needed" flag.
6. Pass real booleans into `createP6Client`, and compare `logToConsole`/`updatePeriods` as booleans.

**Patterns to follow:** `getSettings` keeps parsing. Validation is a separate pure function so it can be tested without files.

**Test scenarios:**
- Covers AE7: an unknown key `updatePeriod` gives one warning naming it and no problem.
- Every required P6 key missing gives one problem per key, in a single result.
- `databaseInstanceId: abc` gives a "must be a number" problem.
- `nonce: false` arrives as boolean `false`; `nonce: maybe` is a problem.
- `loggingLevel: verbose` is a problem naming the allowed values.
- A blank password yields "prompt needed", not a problem.
- An unwritable log folder is a problem.
- The template settings file validates with no problems.

**Verification:** `src/index.ts` creates the logger only from validated settings, and the encrypt path still works on a valid file.

---

### U3. Interactivity guard for prompts

**Goal:** No prompt can wait for input when nobody is present.

**Requirements:** R16, R17, R19; KTD4.

**Dependencies:** U1, U2.

**Files:**
- `src/isInteractive.ts` (new)
- `src/isInteractive.test.ts` (new)
- `src/checkForResume.ts`
- `src/checkForResume.test.ts`
- `src/getCreds.ts`
- `src/getCreds.test.ts`
- `src/encryption.ts`
- `src/encryption.test.ts`
- `src/index.ts`

**Approach:**
1. `isInteractive()` returns true only when both stdin and stdout are TTYs.
2. `checkForResume` returns a new "unattended-stop" result when entries exist and nobody is present, and its message names each project, its stage, and that P6 is partly changed. `main` maps that result to outcome 1.
3. Blank credentials with nobody present become a startup problem (R19). With a person present, `getCreds` prompts as today.
4. Encrypt mode with nobody present ends with outcome 1 and a message.
5. An inquirer `ExitPromptError` (Ctrl+C) at any prompt maps to outcome 1.

**Patterns to follow:** The existing `jest.mock("inquirer")` usage in `src/main.test.ts` and `src/checkForResume.test.ts`.

**Test scenarios:**
- Covers AE6: with entries present and `isInteractive()` false, `checkForResume` returns unattended-stop and inquirer is never called.
- With entries present and `isInteractive()` true, the prompt is shown as today.
- Covers AE10: with a blank password and nobody present, startup reports a problem and `getCreds` is never called.
- Encrypt with nobody present returns outcome 1 without prompting.
- A prompt rejecting with `ExitPromptError` gives outcome 1.

**Verification:** No path to an inquirer call skips `isInteractive()`.

---

### U4. Shared startup checks

**Goal:** Both modes run one set of checks that finds every pre-flight problem before any P6 change.

**Requirements:** R1, R2, R4, R5, R6, R7, R8, R9, R13, R20, R22, R23; KTD5, KTD6.

**Dependencies:** U1, U2, U3.

**Files:**
- `src/startupChecks.ts` (new)
- `src/startupChecks.test.ts` (new)
- `src/openDB.ts` (read-only open)
- `src/main.ts`
- `src/main.test.ts`
- `CONCEPTS.md`

**Approach:**
1. Move the dry-run branch's resource and UDF validation into a startup-check function that returns a report: problems, warnings, the resolved resource map, and the Temp Actuals UDF ObjectId.
2. Check unfinished `curves.json` entries first. A real run uses the normal db. Dry-run uses a read-only open that offers no write (per `docs/solutions/logic-errors/dry-run-guard-missed-config-gated-write.md`). The plan and report list the entries.
3. Login and reachability: the first P6 read doubles as the reachability check. Its failure is classified as unreachable, login rejected, or empty decrypted password (R9).
4. Mappings:
   - Exact resolve.
   - KTD6 near-match pass for anything unmatched.
   - Quote-containing values rejected before building filters.
   - Chains and self-maps rejected (R23).
   - Merges allowed (R6).
   - Remove `compareResourceCount`.
5. No projects marked for transformation is a warning (R22).
6. Real run: stop with outcome 1 on any problem; otherwise ask Resume/Abort, then transform. Dry-run: print the configuration and problems. When login succeeded, also plan per project. Then set outcome 1, 2 or 0 (R13).
7. Align the "PLAN INCOMPLETE" banner with a non-zero code, and show the true/false settings in effect (R21).
8. Update the Dry-run entry in `CONCEPTS.md` to say its exit code reflects whether a real run would proceed.

**Execution note:** Start with a failing test for AE1 (several problems in one report) before moving the dry-run validation, so the move can't silently drop a check.

**Patterns to follow:** The current dry-run validation lines and `printDryRunPlan` layout in `src/main.ts`. Mock `src/ws/` modules with `jest.unstable_mockModule`.

**Test scenarios:**
- Covers AE1: two bad mappings plus a missing Temp Actuals UDF type give one report with three problems and no write calls.
- Covers AE2: UDF `Elec-New-01` with P6 resource `ELEC-NEW-01` gives a problem whose text includes `ELEC-NEW-01`.
- Covers AE3: two old resources mapped to one existing new resource give no problem, and the map has two entries.
- UDF value `NEW-A ` (trailing space) gives a near-match problem.
- A→B with B→C gives a chain problem; A→A gives a self-map problem.
- A UDF value containing `'` gives a mapping problem and no SOAP call with that value.
- No UDF values at all give an R7 problem and skip the resource lookup.
- A login rejection and an unreachable URL produce different messages.
- Covers AE5: dry-run with a missing Temp Actuals UDF type still prints per-project plans and ends with outcome 1.
- Dry-run with P6 unreachable prints configuration and problems only, with outcome 1.
- Covers AE11: dry-run with an unfinished entry lists it, outcome 1, and the `curves.json` file is unchanged byte-for-byte.
- No marked projects give a warning and outcome 0.

**Verification:** A real run with any startup problem reaches no `create*`, `update*` or `delete*` call and no `db.write()`.

---

### U5. Saved mapping on resume

**Goal:** A resumed project moves assignments to the resources it started with.

**Requirements:** R18, R12 (CURVES_SAVED cleanup); KTD7.

**Dependencies:** U1.

**Files:**
- `src/types/types.ts`
- `src/handleProject.ts`
- `src/handleProject.test.ts`
- `src/main.ts`

**Approach:**
1. Add an optional saved-mapping field to the project entry and write it with the CURVES_SAVED stage.
2. On resume, `main` passes the entry's saved mapping to `handleProject`. Entries without one fall back to the current mapping with a logged warning.
3. When `handleProject` fails while its entry is still at CURVES_SAVED, remove the entry before rethrowing, since nothing in P6 changed.

**Patterns to follow:** `writeStage` and the existing entry push in `src/handleProject.ts`. Keep the dry-run guards described in the learning doc untouched.

**Test scenarios:**
- A new entry written at CURVES_SAVED includes the mapping pairs for the run.
- Covers AE9: resuming an entry whose saved map says OLD-A→NEW-A, while the current map says OLD-A→NEW-B, updates assignments to NEW-A (mocked `updateResourceAssignments` receives NEW-A's ObjectId).
- An entry with no saved map resumes with the current map and logs a warning.
- A failure at CURVES_SAVED removes the entry; a failure after PERIOD_ACTUALS_DELETED leaves it.
- Dry-run never writes the new field (no `db.write()` in dry-run).

**Verification:** An existing `curves.json` written by the current version still loads and resumes.

---

### U6. Failure tracking and end-of-run summary

**Goal:** A real run knows which projects failed and how far they got, and ends with a summary and the right code.

**Requirements:** R12, R14, R11; KTD1.

**Dependencies:** U1, U4, U5.

**Files:**
- `src/main.ts`
- `src/main.test.ts`

**Approach:**
1. In the resume loop, the per-project loop, and the per-baseline loop, record each failure in the run outcome: project, baseline-of, error, and last stage read from `curves.json`.
2. At the end, read the remaining unfinished entries and apply the U1 mapping.
3. Log a summary that nests baseline failures under their project and states the exit code's meaning.

**Patterns to follow:** The existing catch blocks keep logging and continuing; they now also record.

**Test scenarios:**
- Covers AE4: with five mocked projects where one read fails before CURVES_SAVED, outcome is 2 and the summary names it.
- Covers AE8: a project failing after TEMP_UDFS_CREATED leaves its entry, and outcome is 3 with the stage in the summary.
- A failed baseline with a successful parent project shows nested under the parent, and outcome is 2.
- A failure in the resume loop is counted like any other.
- All projects succeed: outcome 0 and the summary says so.

**Verification:** Every catch block in the transform loops records to the run outcome.

---

## Verification Contract

| Check | Command or action | Applies to |
|---|---|---|
| Unit and integration tests | `npm test` | All units. Tests that need a live P6 server (the existing "index test" and the `handleProject` error tests) are expected to fail while it is offline. New tests must not need it. |
| Type check and bundle | `npm run build` | All units |
| Packaged executable starts | `npm run package`, then run the exe with an invalid settings file and check that it exits 1 with a console message | U1, U2 |
| Exit codes under Task Scheduler | Manual: schedule the packaged exe against an invalid settings file and read "Last Run Result" | U1, U3 (once on Windows) |
| Live P6 smoke | Once the server is back: dry-run, then real run, on a test project. Check case handling (R5) and login with the true/false settings (R21). | U4, U2. Follow-up, not required for done. |

---

## Definition of Done

- Every unit's test scenarios exist and pass under `npm test`, except tests that need a live P6 server.
- `npm run build` succeeds, and the packaged executable exits 1 with a console message on an invalid settings file.
- No direct `process.exit` call remains in `src/`, and every inquirer call is guarded by `isInteractive()`.
- `compareResourceCount` is removed, and nothing in a real run drops a mapping silently.
- Dry-run still never writes to P6 or `curves.json`.
- Code from abandoned approaches is removed from the diff.
- `CONCEPTS.md` Dry-run entry updated to mention that its exit code reflects whether a real run would proceed.
