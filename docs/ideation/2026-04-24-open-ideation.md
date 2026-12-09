---
date: 2026-04-24
topic: open
focus: ""
mode: repo-grounded
---

# Ideation: P6 Resource Transformation Utility — Open Exploration

## Grounding Context

**Project shape**: P6 Resource Transformation Utility — Node.js/TypeScript ESM CLI tool that transforms resource assignments in Oracle Primavera P6 projects via SOAP Web Services. Swaps resources while preserving actual units, handling period actuals and manual curves. ~1,458 lines across 21 WS modules and 11 orchestration files.

**Key pipeline**: (1) read assignments, (2) save curves to curves.json, (3) delete period actuals, (4) create temp UDF values, (5) zero actuals on old resource, (6) update to new resource with restored actuals, (7) cleanup.

**Notable patterns**: splitCall (batches 1000 items, rewrites IN→OR, Bluebird parallel), curves.json (lowdb, partial saga log for curves), AppError (label+message), Winston logging, typed WS wrappers per P6 business object.

**Pain points**: No dry-run for irreversible mutations; crash mid-transform leaves data inconsistent with no stage tracking; silent resource drop at main.ts:109-114; no settings validation at startup; 5+ `istanbul ignore next` in handleProject.ts (Ramda+Jest/ESM); P6 batch all-or-nothing (one bad record discards entire batch); no SOAP call timeouts; UDF orphan accumulation from failed runs.

**External context**: P6 `ResourceObjectId` is read-only (multi-step approach is forced); P6 batch exceptions are all-or-nothing; saga pattern / Terraform plan/apply / Stripe idempotency keys all cited as applicable; node-soap ~40% TypeScript coverage; Oracle REST API doesn't cover period actuals yet.

**Institutional learnings applied**: Git workflow skills state-machine learning (multi-step stateful workflows need named stages with resume semantics); agent-friendly CLI principles (dry-run, idempotency, structured output); prefer-Python-for-pipelines (timeout handling on external calls is first-class).

---

## Ranked Ideas

### 1. Saga Log / Stage Tracking

**Description:** Extend `curves.json` (already a partial saga log) to record the named pipeline stage each project has reached: `CURVES_SAVED`, `PERIOD_ACTUALS_DELETED`, `TEMP_UDFS_CREATED`, `ACTUALS_ZEROED`, `NEW_RESOURCE_APPLIED`, `CLEANUP_DONE`. Before each destructive step, write the stage name plus relevant ObjectIds to the project's record. On startup, check for in-progress projects and offer resume or abort.

**Warrant:** `direct:` CLAUDE.md states "If the process fails mid-transformation, temporary UDF values and curve data remain for recovery" — but recovery is entirely manual with no tooling support. The curves.json infrastructure is already in place; this extends it. `external:` Git workflow skills institutional learning: multi-step stateful workflows need explicit named stage state to avoid whack-a-mole regression patterns.

**Rationale:** Six of six ideation frames independently surfaced this gap. A crash after step 5 (actuals zeroed) but before step 6 (resource updated) leaves a P6 project with no actuals on either resource and no automated recovery path. Stage tracking converts forensic manual recovery into a local file read. The intent-log write must happen *before* each mutation (not after) to be reliable on crash.

**Downsides:** Stage records must stay consistent with actual P6 execution — a write to curves.json that succeeds but the subsequent SOAP call fails creates a false "completed" stage. Each write must be an intent log (before mutation), not a confirmation log (after).

**Confidence:** 92%

**Complexity:** Medium — extends existing data model; no new dependencies

**Status:** Implemented (2026-04-25 — saga log + startup resume/abort prompt shipped on `main`)

---

### 2. Dry-Run / Plan Mode

**Description:** Add a `--dry-run` flag that runs all read operations, resolves all resource ObjectIds, validates UDF types exist in P6, counts assignments per project, and emits a structured plan showing what would be changed — projects affected, assignment counts, resources swapped, period actuals to be deleted. Exits before any write call. Output is human-readable table and/or machine-readable JSON.

**Warrant:** `direct:` "No dry-run for a tool that performs irreversible mutations (delete period actuals, zero actuals)" — the first-listed pain point in the grounding summary. `external:` Terraform plan/apply is the canonical model; the WS wrapper modules already separate reads from writes structurally, making this a flag-gating exercise rather than a redesign.

**Rationale:** Period actual deletion is irretrievable. A dry-run on real production data showing actual assignment counts and resource pairs is materially different from any test-environment proxy. Also surfaces the silent resource drop (see #3) before mutations begin.

**Downsides:** Dry-run output can give false confidence if P6 state changes between dry-run and actual run (another user modifies assignments). The plan is a snapshot, not a lock.

**Confidence:** 91%

**Complexity:** Low-Medium — flag threading through handleProject.ts; reads already separated from writes

**Status:** Implemented (2026-12-09 — dry-run plan mode merged to `main` in PR #1)

---

### 3. Fail-Fast Contract *(cross-cutting: settings validation + silent drop guard + exit codes)*

**Description:** Three inter-related improvements that together make the tool safe for scripted/CI use: **(a) Settings Validation** — Zod schema applied to `settings.yaml` on load before any P6 connection; all constraint violations enumerated in one error report; exits immediately. **(b) Silent Drop Guard** — before the first mutation, assert every configured resource resolves to a valid P6 ObjectId and every matched project has at least one assignment for the old resource; emit structured warning or hard error (configurable via `--strict`). **(c) Structured Exit Codes** — typed exit code enum (0 = success, 1 = config error, 2 = partial completion, 3 = connectivity failure, 4 = transform halted by missing resource) propagated from `AppError`.

**Warrant:** `direct:` Three separately documented pain points: (a) "Settings validation: none at startup — fails at first WS call" (b) "Silent resource drop: main.ts:109-114 drops pairs where new resource ObjectId not found, no warning" (c) Windows executable packaging implies scheduled/automated use requiring reliable exit code signals. `reasoned:` These three form a coherent safety contract: settings validate at load time, resource resolution validates before first mutation, exit codes communicate outcome to automation consumers.

**Rationale:** A misconfigured settings file currently causes a run that appears to start normally, produces a SOAP fault mid-pipeline (after destructive steps may have begun), and exits with an uncontrolled code. All three improvements eliminate different facets of the same silent-failure pattern.

**Downsides:** Zod adds a dependency. Full P6 connectivity validation at startup requires a network call before any mutations. `--strict` mode toggle could be misused.

**Confidence:** 88%

**Complexity:** Low (exit codes, silent drop guard) + Low-Medium (Zod validation schema)

**Status:** Implemented (2026-12-09 — fail-fast contract merged to `main` in PR #4)

---

### 4. SOAP Call Timeouts with Per-Phase Budget

**Description:** Wrap each P6 SOAP call in all `src/ws/` modules with a configurable timeout (`soapTimeoutMs` in settings.yaml, e.g., 30 seconds). On timeout, log the call name and parameters, emit a typed `AppError` distinguishing timeout from business-rule failure (critical for p-retry discrimination), and abort with structured cleanup. Optionally add a per-phase wall-clock budget that halts the entire pipeline if any phase overruns.

**Warrant:** `direct:` "No explicit SOAP call timeouts — hung process holds temp UDF values open indefinitely." `external:` p-retry with error-type discrimination is the standard pattern; the prefer-Python institutional learning explicitly identifies timeout handling on external calls as first-class. node-soap does not enforce request-level timeouts by default.

**Rationale:** A hung SOAP call holds live transient P6 state (temp UDFs). An indefinitely stalled process at 3am leaves an operator with no signal of whether it's working or hung, and orphaned UDF values until manual investigation.

**Downsides:** Timeout values are hard to calibrate — too short causes false-positive timeouts on large P6 databases. Discriminating timeout from business-rule errors requires inspection of the SOAP fault structure, which may be implementation-specific.

**Confidence:** 84%

**Complexity:** Low-Medium — wrapper per WS module; settings schema extension

**Status:** Unexplored

---

### 5. Batch Failure Isolation

**Description:** Extend `splitCall.ts` with a binary-search retry strategy on batch failure: when a batch of N items fails, split in half and retry each half independently; recurse until bad items are isolated to single-item batches. Quarantine isolated bad items to `quarantine.json` alongside `curves.json`. The remaining items proceed. Implementable as a higher-order wrapper around the existing `splitCall` function with no changes to callers.

**Warrant:** `direct:` "P6 batch all-or-nothing: one bad record in 1000-item batch silently discards all 999 valid updates." `external:` P6 batch exception documentation: exceptions identify offending item by index position; Oracle's recommended pattern is to remove failing items and retry the remainder. Binary search is the standard fault-isolation algorithm.

**Rationale:** A single malformed assignment currently causes an entire batch of 999 valid updates to silently fail. Binary-search isolation recovers those 999 records and surfaces exactly which assignment failed, converting a total-silent-failure into a partial-success with a logged residual.

**Downsides:** Binary search multiplies P6 SOAP calls in the worst case (~log2(N) rounds). For a 1000-item batch with 1 bad record: up to ~10 rounds of calls. Could add latency on large datasets with bad data.

**Confidence:** 82%

**Complexity:** Medium — wrapper logic in splitCall.ts; quarantine.json alongside curves.json

**Status:** Unexplored

---

### 6. UDF Orphan Cleanup Mode

**Description:** Add a `--cleanup-orphaned-udfs` CLI mode that reads all UDF values in P6 created by this tool (identifiable by UDF title pattern from settings.yaml), compares against known-completed projects from `curves.json`, and deletes any belonging to projects not in the completed set. Emits a structured report in dry-run mode; deletes with `--confirm`.

**Warrant:** `direct:` "UDF values are used as temporary storage but 'Temporary' is never enforced" — stale UDF values from failed runs accumulate in the shared P6 namespace with no TTL, no audit trail, and no cleanup utility. `reasoned:` UDF values are visible to all users of the P6 database. The cleanup query uses the same `ReadUDFValue` endpoint already implemented in `src/ws/UDFValue/`.

**Rationale:** In a production enterprise P6 environment, namespace contamination is a real concern. The cleanup mode also functions as a diagnostic — discovering unexpected orphaned UDFs reveals prior failed runs that may have left P6 in a partially-transformed state.

**Downsides:** The identification heuristic (UDF title pattern) could false-positive on UDFs created by other tools that share the same title. Requires UDF titles in settings.yaml to be unique to this tool.

**Confidence:** 78%

**Complexity:** Low — reads existing UDFValue endpoint; new CLI mode flag

**Status:** Unexplored

---

### 7. Structured Observability

**Description:** Two complementary improvements: **(a) Winston JSON format + correlation IDs** — swap Winston's plain-text transport to JSON format; add a per-project correlation ID (UUID set once in `handleProject.ts`, propagated through the logging context) to every log entry for that project's run. Enables filtering a single project's trace from a multi-project execution log via `jq`. **(b) Append-only mutation event log** — write a separate NDJSON file (`rtu-events.ndjson`) where each line records: timestamp, run ID, project ObjectId, operation type, entity ObjectId, before-value, after-value, outcome. Distinct from Winston: machine-readable audit trail, not human-readable narration.

**Warrant:** `reasoned:` Winston is already in place; the format swap is one line in `createLogger.ts`. Once logs are JSON-shaped and correlated, every new log statement inherits searchability and filterability. The mutation event log enables post-run verification ("were all 47 assignments in project X actually transformed?") that is currently impossible without cross-referencing P6 state with log text. Both compound with the saga log (#1).

**Rationale:** As the number of projects per run grows, unstructured plain-text logs become progressively harder to reason about. The correlation ID is the minimum viable tracing primitive. The mutation event log makes the tool's actions independently verifiable — important for a tool that modifies production project data.

**Downsides:** AsyncLocalStorage for correlation ID propagation in ESM may have edge cases with existing Bluebird batching patterns. Mutation event log grows unbounded without rotation/retention policy.

**Confidence:** 72%

**Complexity:** Low (JSON logging) + Medium (mutation event log + correlation IDs)

**Status:** Unexplored

---

## Rejection Summary

| # | Idea | Reason Rejected |
|---|------|-----------------|
| 1 | Circuit breaker | Duplicates protective intent of timeouts + batch isolation; added complexity without clear additional value |
| 2 | noImplicitAny standalone | Below ambition floor; better as part of a type-safety brainstorm |
| 3 | Blue/green data (invert mutation order) | P6 may not permit dual simultaneous assignments; speculative implementation path |
| 4 | SOAP filter string testing | Below ambition floor standalone; covered by broader type-safety work |
| 5 | OS keystore integration | Lower priority than reliability improvements |
| 6 | Single-assignment smoke test | Still mutates P6; partial duplicate of dry-run with added irreversible risk |
| 7 | curves.json resilience (vague) | Incorporated into Saga Log (#1) |
| 8 | P6-agnostic adapter interface | High strategic value but high complexity; better as brainstorm topic |
| 9 | WSDL-to-TypeScript codegen | High complexity; narrow benefit given node-soap maintenance mode |
| 10 | Result envelope types | Good engineering improvement but narrow scope; better as part of type-safety brainstorm |
| 11 | Multi-mapping configuration | Good feature expansion but lower priority than reliability items |
| 12 | Controlled project parallelism | Premature without reliability foundation in place |
| 13 | Full rollback ledger | Substantially overlaps saga log (#1); incremental extension after stage tracking |
| 14 | Run history / operator console | Depends on saga log (#1); incremental, not independent |
| 15 | Idempotency keys | Substantially covered by saga log stage tracking |
| 16 | Risk-ordered processing | Below ambition floor as standalone |
| 17 | Append-only mutation event log | Incorporated into Structured Observability (#7) |
| 18 | curves.json distributed resilience | Niche scenario; incorporated into saga log approach |
| 19 | noImplicitAny + WSDL codegen + Result envelopes (Type-Safe WS Layer) | High-value combination but high complexity; better as a dedicated brainstorm |
