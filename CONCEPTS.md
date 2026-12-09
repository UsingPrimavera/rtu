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

A dry-run is only trustworthy if every write path is blocked, including writes that only happen when an optional setting is turned on. It runs the same Startup Checks as a real run, and its exit code reflects whether a real run would proceed: it distinguishes a run that would be stopped (by the Startup Checks or by unfinished projects in the Local Recovery Store), a plan with errors for some projects, and a clean plan. The plan is marked incomplete whenever the result is anything other than clean.

### Startup Checks
The checks every run makes before any change to P6, in both a dry-run and a real transformation: that the settings and credentials are usable, that P6 can be reached, that the required user-defined fields exist, and that every original resource maps to a real new resource.

All problems found are reported together, and any problem stops a real run before it changes anything. Several original resources may map to one new resource, but a mapping that chains through another mapped resource, or maps a resource to itself, is a problem.

### Local Recovery Store
The file, kept beside the settings, that records each project a transformation has started but not finished: the stage it reached, its Manual Actual Curves, and the resource mapping it started with.

A project leaves the store only when its transformation succeeds, or when it fails before anything in P6 changed. A run that finds projects in the store offers to resume them using their saved mapping, or stops when nobody is present to decide.

### Period Actual
The actual units recorded against a resource assignment for one financial period.

Period actuals are deleted before a resource assignment can be transformed. Optionally they are updated first, because deleting them without that update can fail.

### Manual Actual Curve
A custom distribution of a resource assignment's actual units over time that cannot be read back from P6 once the actuals are cleared.

Because it would otherwise be lost, it is saved to the local recovery store before actuals are cleared and removed from that store once the project's transformation succeeds.
