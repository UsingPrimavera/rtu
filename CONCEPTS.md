# Concepts

> Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound and ce-compound-refresh process learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Transformation

### Transformation
The process of moving a project's resource assignments from an original resource to its mapped new resource while keeping the actual units already recorded against them.
*Avoid:* migration, swap run

A transformation is destructive and runs in stages: actuals are captured, cleared, the resource is changed, then actuals are restored. A project interrupted part-way is left with its captured data in place so it can be resumed.

### Dry-run
A mode that performs the reads needed to plan a transformation and prints a plan of what would change, without writing anything to P6 or to the local recovery store.
*Avoid:* plan mode, preview

A dry-run is only trustworthy if every write path is blocked, including writes that only happen when an optional setting is turned on. It runs the same startup checks as a real run, and its exit code reflects whether a real run would proceed: 1 when the startup checks, or unfinished projects in the local recovery store, would stop a real run; 2 when any project's plan has an error; 0 otherwise. Its plan is marked incomplete whenever that exit code is not 0.

### Period Actual
The actual units recorded against a resource assignment for one financial period.

Period actuals are deleted before a resource assignment can be transformed. Optionally they are updated first, because deleting them without that update can fail.

### Manual Actual Curve
A custom distribution of a resource assignment's actual units over time that cannot be read back from P6 once the actuals are cleared.

Because it would otherwise be lost, it is saved to the local recovery store before actuals are cleared and removed from that store once the project's transformation succeeds.
