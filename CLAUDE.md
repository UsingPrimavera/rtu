# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is the P6 Resource Transformation Utility (RTU), a Node.js CLI application that transforms resource assignments in Oracle Primavera P6 projects via P6 Web Services. The tool swaps one resource for another while preserving actual units, handling period actuals, and maintaining manual actual curves.

Use the Compound Engineering plugin when working when working on this repository.

`docs/solutions/` — documented solutions to past problems (bugs, best practices, workflow patterns), organized by category with YAML frontmatter (`module`, `tags`, `problem_type`); relevant when implementing or debugging in documented areas.
`CONCEPTS.md` — shared domain vocabulary (transformation, dry-run, period actuals, manual actual curves); relevant when orienting to the codebase.

## Key Commands

### Development
```bash
npm test                    # Run all tests with Jest
npm run build              # Bundle application with esbuild to build/build.cjs
npm run package            # Create standalone Windows executable
npm start                  # Run application in development mode with ts-node
```

### Running the Application
```bash
# Standard run (uses settings.yaml in current directory)
node build/build.cjs

# Run with custom settings file
node build/build.cjs /path/to/settings.yaml

# Encrypt password in settings file
node build/build.cjs /path/to/settings.yaml encrypt
```

### Testing
```bash
# Run specific test file
node --experimental-vm-modules node_modules/jest/bin/jest src/handleProject.test.ts

# Run tests with coverage
npm test  # Coverage output in tests/coverage/
```

## Architecture

### Application Flow

1. **Entry Point** (`src/index.ts`): Loads settings from `settings.yaml`, initializes logger, and routes to either password encryption or main execution
2. **Main Orchestrator** (`src/main.ts`): Coordinates the entire transformation process:
   - Reads configuration UDFs and project codes from P6
   - Identifies projects to transform based on project code assignments
   - Iterates through projects and their baselines
3. **Project Handler** (`src/handleProject.ts`): Executes transformation for a single project:
   - Reads resource assignments with actuals
   - Saves manual actual curves to local DB (`curves.json`)
   - Deletes existing period actuals
   - Creates temporary UDF values to store actual units
   - Zeros out actuals on old resource assignments
   - Updates assignments to new resource with restored actuals

### Configuration System

The application uses a YAML settings file (`settings.yaml`) based on `settings - template.yaml`:

- **P6 Connection**: URL, credentials, database instance ID
- **Transform Settings**: UDF titles and project code filters that control which resources/projects are transformed
- **Logging**: File path, console output, and logging level (error/info/debug)
- **Optional Features**: `updatePeriods` flag to update period actuals before deletion

Passwords can be encrypted using `encrypt` mode with the `RES_PRIVATE_KEY` environment variable from `.env`.

### P6 Web Services Integration

The `src/ws/` directory contains modules for each P6 business object type:
- **Resource**: Read resources to get new resource ObjectIds
- **ResourceAssignment**: Read/update resource assignments during transformation
- **ResourceAssignmentPeriodActual**: Read/update/delete period actuals
- **UDFValue**: Create/read UDF values for temporary actual storage and resource mapping
- **UDFType**: Read UDF type metadata
- **BaselineProject**: Read baselines for each project
- **ProjectCodeAssignment**: Identify projects to transform

Each module has a `types.ts` file defining interfaces for P6 objects.

### Data Persistence

- **curves.json**: Local lowdb database storing manual actual curves for resource assignments. This preserves custom curve data that cannot be retrieved after actuals are zeroed. Projects are removed from this file after successful transformation.

### Utility Patterns

**splitCall** (`src/ws/splitCall.ts`): Critical utility for handling P6 Web Services limitations:
- Splits large arrays into batches (default 1000 items)
- Rewrites IN filters to handle >1000 values using OR clauses
- Uses Bluebird for parallel batch processing

**Error Handling**: Custom `AppError` class (src/AppError.ts) for structured error reporting with label and message.

**Logging**: Winston-based logger (src/createLogger.ts) with configurable levels and file/console output.

## Important Implementation Details

- **ES Modules**: Project uses ESM (`"type": "module"` in package.json). Import statements must include `.js` extensions even for `.ts` files.
- **TypeScript Config**: `noImplicitAny: false` is set, so type annotations may be loose in places. `strict: true` is enabled for other checks.
- **Jest Configuration**: Uses `ts-jest` with ESM preset. Tests require `--experimental-vm-modules` flag.
- **P6 Web Services**: SOAP-based API with configurable nonce/timestamp/created settings.
- **Functional Programming**: Uses Ramda and Lodash for data transformations (curry, splitEvery, flatten, etc.).

## Testing Strategy

- Test files use `.test.ts` suffix and are excluded from TypeScript compilation
- Tests use jest-extended matchers
- Coverage reporting enabled by default
- Some coverage gaps exist (marked with `istanbul ignore next`) due to Jest/ESM interaction issues
- Mock data and client mocking patterns are used for P6 Web Services calls

## Workflow Details

The transformation preserves data integrity by:
1. Storing actual units in temporary UDFs before modification
2. Storing manual curves in local DB (curves.json)
3. Zeroing actuals to allow resource changes
4. Applying new resource with restored actuals and curves
5. Cleaning up temporary data after success

If the process fails mid-transformation, temporary UDF values and curve data remain for recovery.
