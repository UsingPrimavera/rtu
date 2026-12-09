import { AppError } from "./AppError.js";
import { checkForResume } from "./checkForResume.js";
import { getBaselines } from "./getBaselines.js";
import { handleProject, resumeResourceMap } from "./handleProject.js";
import { isExitPromptError } from "./isInteractive.js";
import { openDB, readProjectsReadOnly } from "./openDB.js";
import { createRunOutcome, EXIT_CODE_MEANINGS, exitCodeFor, FailedProject, RunOutcome } from "./runOutcome.js";
import { Settings } from "./Settings.js";
import { runStartupChecks, StartupReport } from "./startupChecks.js";
import { Data, DataProject, DryRunProjectReport } from "./types/types.js";

type PlanGroup = { project: DryRunProjectReport; baselines: DryRunProjectReport[] };

/**
 * Runs the transformation (or the dry-run plan) and returns the run outcome the exit code is decided from.
 * Pass `outcome` to keep a reference to it if main throws.
 */
export async function main(
  logger,
  settings,
  isDryRun?: boolean,
  outcome: RunOutcome = createRunOutcome(!!isDryRun)
): Promise<RunOutcome> {
  // kept outside the try so the summary in finally can read what is left in curves.json
  let summaryDb: { data: Data | null } | undefined;
  try {
    logger.info({ label: "main", message: "Started" });
    logger.info({
      label: "main",
      message: `values parsed from settings file:
      tempActualsUDFTitle: ${settings.P6.tempActualsUDFTitle}
      transformProjectCodeTitle: ${settings.P6.transformProjectCodeTitle}
      transformProjectCodeValue: ${settings.P6.transformProjectCodeValue}
      newResourceUDFTitle: ${settings.P6.newResourceUDFTitle}
      `
    });
    const curvesPath = `${process.argv[2] || process.cwd()}/curves.json`;

    if (isDryRun) {
      return await dryRun(logger, settings, curvesPath, outcome);
    }

    const db = await openDB(curvesPath);
    summaryDb = db;

    // Startup checks (R1, R2): everything is checked and reported together before anything changes.
    const report = await runStartupChecks({ settings, logger, unfinished: [...db.data!.projects] });
    report.warnings.forEach((warning) => logger.warn({ label: "startupChecks", message: warning }));
    if (report.problems.length > 0) {
      outcome.startupProblems.push(...report.problems);
      const unfinishedNote =
        report.unfinished.length > 0
          ? `\n\ncurves.json also lists ${report.unfinished.length} unfinished project(s) from an earlier run. ` +
            "Once these problems are fixed, run RTU from a console and choose Resume."
          : "";
      logger.error({
        label: "startupChecks",
        message:
          "RTU stopped before changing anything in P6 or curves.json. Fix these problems and run again:\n" +
          report.problems.map((problem) => `  - ${problem}`).join("\n") +
          unfinishedNote
      });
      return outcome;
    }
    const p6Client = report.p6Client!;
    const tempActualUDFTypeObjectId = report.tempActualUDFTypeObjectId!;
    const resourceMap = report.resourceMap;
    const projectCodeAssignments = report.projects;
    logger.debug({ label: "resourceMap", message: JSON.stringify(resourceMap) });

    // Resume/Abort is asked only after the checks pass (KTD5).
    const resumeResult = await checkForResume(db, logger);
    if (resumeResult === "abort") {
      logger.info({ label: "main", message: "Abort chosen — no changes made" });
      outcome.stoppedByPrompt = true;
      return outcome;
    }
    if (resumeResult === "unattended-stop") {
      // checkForResume has listed the unfinished projects; nobody was there to choose (R16)
      outcome.stoppedByPrompt = true;
      return outcome;
    }
    const inProgressSnapshot = resumeResult === "resume" ? [...db.data!.projects] : [];

    // From here on P6 may be changed, so the exit code depends on what is left in curves.json.
    outcome.reachedTransformation = true;

    // Phase 2: if resuming, re-run handleProject for each in-progress project.
    // NEW_RESOURCE_APPLIED entries are terminal (swap already done); clean up db entry only.
    const resumedObjectIds = new Set<number>();
    if (resumeResult === "resume") {
      for (const entry of inProgressSnapshot) {
        if (entry.Stage === "NEW_RESOURCE_APPLIED") {
          db.data!.projects = db.data!.projects.filter((p) => p.ProjectId !== entry.ProjectId);
          await db.write();
          resumedObjectIds.add(entry.ProjectId);
          logger.info({ label: `${entry.ProjectStringId}`, message: "Resume: terminal stage NEW_RESOURCE_APPLIED — cleaned up db entry" });
          continue;
        }
        const proj = { ObjectId: entry.ProjectId, Id: entry.ProjectStringId, Name: entry.ProjectName };
        try {
          const entryMap = resumeResourceMap(entry, resourceMap, logger);
          await handleProject(settings.Settings, db, logger, p6Client, tempActualUDFTypeObjectId, entryMap, proj, entry.IsBaseline);
          logger.info({ label: `${entry.ProjectStringId}`, message: "Resume: Finished" });
        } catch (error) {
          logger.error({ label: `${entry.ProjectStringId}`, message: `${error}` });
          // the parent of a resumed baseline isn't kept in curves.json, so it is listed on its own
          recordFailure(outcome, db, proj, entry.IsBaseline, error);
        }
        resumedObjectIds.add(entry.ProjectId);
      }
    }

    // for each project in the returned projectCode Assignments
    for (const project of projectCodeAssignments) {
      try {
        //read the Baselines for this project
        const baselineProjects = await getBaselines(logger, p6Client, project);

        //add the original project to the array of baseline projects to iterate through all of them
        const projects = baselineProjects.concat({
          ObjectId: project.ProjectObjectId,
          Id: project.ProjectId,
          Name: project.ProjectName
        });

        //for each Project of both the original project and its baselines
        for (const proj of projects) {
          // skip projects already handled by the resume loop
          if (resumedObjectIds.has(proj.ObjectId)) {
            continue;
          }
          const isBaseline = proj.ObjectId !== project.ProjectObjectId;
          try {
            await handleProject(settings.Settings, db, logger, p6Client, tempActualUDFTypeObjectId, resourceMap, proj, isBaseline);
            logger.info({ label: `${proj.Id}`, message: "Finished" });
          } catch (error) {
            logger.error({ label: `${proj.Id}`, message: `${error}` });
            const parent = isBaseline ? { projectId: project.ProjectId, projectName: project.ProjectName } : undefined;
            recordFailure(outcome, db, proj, isBaseline, error, parent);
          }
        }
      } catch (error) {
        /*istanbul ignore next - tested outside of jest test*/
        logger.error({ label: `${project.ProjectId}`, message: `${error}` });
        const proj = { ObjectId: project.ProjectObjectId, Id: project.ProjectId, Name: project.ProjectName };
        recordFailure(outcome, db, proj, false, error);
      }
    }
    return outcome;
  } catch (error) {
    // Ctrl+C at a prompt keeps its own name so the exit layer treats it as a stop (exit 1), not a crash
    if (isExitPromptError(error)) throw error;
    /*istanbul ignore else - hard to test but included in case some other error type appears*/
    if (error instanceof AppError) {
      logger.error({
        label: error.name,
        message: `${JSON.stringify(error.message)}\n${error.stack}`
      });
    } else {
      logger.error({
        label: "main",
        message: `${JSON.stringify(error)}`
      });
    }
    // the exit layer records this too (??=), but the summary below needs it now
    outcome.fatalError ??= `${error}`;
    throw new AppError("main", `${error}`);
  } finally {
    logger.info({
      label: "main",
      message: `finished`
    });
    // R12: a real run that reached transformation ends with a summary, also when an error ended it
    if (!outcome.isDryRun && outcome.reachedTransformation && summaryDb) logRunSummary(logger, outcome, summaryDb);
  }
}

/** Records a failed project or baseline with the last curves.json stage it reached (undefined once its entry is removed). */
function recordFailure(
  outcome: RunOutcome,
  db: { data: Data | null },
  proj: { ObjectId: number; Id?: string; Name?: string },
  isBaseline: boolean,
  error: unknown,
  baselineOf?: { projectId?: string; projectName?: string }
): void {
  const entry = db.data?.projects.find((p) => p.ProjectId == proj.ObjectId);
  outcome.failedProjects.push({
    projectId: proj.Id ?? `${proj.ObjectId}`,
    projectName: proj.Name ?? "",
    isBaseline,
    ...(baselineOf ? { baselineOf: { projectId: baselineOf.projectId ?? "", projectName: baselineOf.projectName ?? "" } } : {}),
    stage: entry?.Stage,
    error: `${error}`
  });
}

/**
 * Logs the end-of-run summary (R12): each failed project with its failed baselines nested under it, the stage each
 * reached, and what the exit code means. The code comes from exitCodeFor, the same rule the exit layer applies.
 */
function logRunSummary(logger, outcome: RunOutcome, db: { data: Data | null }): void {
  const unfinished = db.data?.projects.length ?? 0;
  const code = exitCodeFor(outcome, unfinished);
  const describe = (f: FailedProject) =>
    `${f.projectId} — ${f.projectName}${f.isBaseline ? " (baseline)" : ""} — last stage: ` +
    `${f.stage ?? "none (no P6 change made)"} — ${f.error}`;

  // group baselines under their parent project; projects and parent-less baselines are top-level
  const groups = new Map<string, { head: string; baselines: FailedProject[] }>();
  const keyOf = (id: string) => `project:${id}`;
  for (const f of outcome.failedProjects) {
    if (f.isBaseline && f.baselineOf) {
      const key = keyOf(f.baselineOf.projectId);
      const group = groups.get(key) ?? {
        head: `${f.baselineOf.projectId} — ${f.baselineOf.projectName} — project succeeded`,
        baselines: []
      };
      group.baselines.push(f);
      groups.set(key, group);
    } else {
      const key = f.isBaseline ? `baseline:${f.projectId}` : keyOf(f.projectId);
      const group = groups.get(key) ?? { head: "", baselines: [] };
      group.head = describe(f);
      groups.set(key, group);
    }
  }

  const lines = ["Run summary:"];
  if (groups.size === 0) {
    lines.push("  No project or baseline failed.");
  } else {
    lines.push(`  ${outcome.failedProjects.length} project(s)/baseline(s) failed:`);
    for (const group of groups.values()) {
      lines.push(`    ${group.head}`);
      for (const baseline of group.baselines) lines.push(`      ${describe(baseline)}`);
    }
  }
  if (outcome.fatalError !== undefined) lines.push(`  The run was ended by an error: ${outcome.fatalError}`);
  if (unfinished > 0) lines.push(`  curves.json still lists ${unfinished} unfinished project(s).`);
  lines.push(`  exit code ${code}: ${EXIT_CODE_MEANINGS[code]}`);

  const entry = { label: "summary", message: lines.join("\n") };
  if (code === 0) logger.info(entry);
  else logger.error(entry);
}

/**
 * Dry-run: the same startup checks as a real run, then a per-project plan when P6 could be read.
 * Its outcome gives the exit code a real run would get at startup (R13): 1 if the checks would stop it,
 * 2 if any project's plan has an error, 0 otherwise.
 */
async function dryRun(logger, settings: Settings, curvesPath: string, outcome: RunOutcome): Promise<RunOutcome> {
  // curves.json is only read, through a read that has no write path (R20, KTD5)
  const curvesProblems: string[] = [];
  let unfinished: DataProject[] = [];
  try {
    unfinished = readProjectsReadOnly(curvesPath);
  } catch (error) {
    curvesProblems.push(`curves.json can't be read, so it may hold unfinished projects. Check ${curvesPath}. (${error})`);
  }
  if (unfinished.length > 0) {
    curvesProblems.push(
      `curves.json lists ${unfinished.length} unfinished project(s) from an earlier run, so P6 is already partly ` +
        "changed. A real run would stop until a person chooses Resume from a console."
    );
  }

  const report = await runStartupChecks({ settings, logger, unfinished });
  const problems = [...curvesProblems, ...report.problems];
  outcome.startupProblems.push(...problems);
  problems.forEach((problem) => logger.error({ label: "dry-run", message: problem }));
  report.warnings.forEach((warning) => logger.warn({ label: "dry-run", message: warning }));

  const groups: PlanGroup[] = [];
  if (report.loggedIn && report.resourceMap.length > 0) {
    // in-memory stand-in: handleProject's dry-run path never writes, and this db can't reach curves.json
    const db = { data: { projects: [] }, write: async () => {} } as any;
    const tempActualUDFTypeObjectId = report.tempActualUDFTypeObjectId ?? 0;
    const plan = async (proj: { ObjectId: number; Id: string; Name: string }, isBaseline: boolean) => {
      try {
        return (await handleProject(
          settings.Settings, db, logger, report.p6Client, tempActualUDFTypeObjectId, report.resourceMap, proj, isBaseline, true
        )) as DryRunProjectReport;
      } catch (error) {
        logger.error({ label: `${proj.Id}`, message: `${error}` });
        outcome.failedProjects.push({ projectId: proj.Id, projectName: proj.Name, isBaseline, error: `${error}` });
        return errorReport(proj, isBaseline, error);
      }
    };

    for (const project of report.projects) {
      const projObj = { ObjectId: project.ProjectObjectId, Id: project.ProjectId ?? "", Name: project.ProjectName ?? "" };
      let baselineProjects;
      try {
        baselineProjects = await getBaselines(logger, report.p6Client, project);
      } catch (error) {
        logger.error({ label: `${projObj.Id}`, message: `${error}` });
        outcome.failedProjects.push({ projectId: projObj.Id, projectName: projObj.Name, isBaseline: false, error: `${error}` });
        groups.push({ project: errorReport(projObj, false, error), baselines: [] });
        continue;
      }
      const baselines: DryRunProjectReport[] = [];
      for (const baseline of baselineProjects) {
        baselines.push(await plan({ ObjectId: baseline.ObjectId, Id: baseline.Id ?? "", Name: baseline.Name ?? "" }, true));
      }
      groups.push({ project: await plan(projObj, false), baselines });
    }
  }

  printDryRunPlan(groups, settings, report, problems, exitCodeFor(outcome, 0));
  return outcome;
}

function errorReport(proj: { ObjectId: number; Id: string; Name: string }, isBaseline: boolean, error: unknown): DryRunProjectReport {
  return {
    projectObjectId: proj.ObjectId,
    projectId: proj.Id,
    projectName: proj.Name,
    isBaseline,
    assignmentCount: 0,
    periodActualsCount: 0,
    warnings: [],
    error: `${error}`
  };
}

function printDryRunPlan(
  groups: PlanGroup[],
  settings: Settings,
  report: StartupReport,
  problems: string[],
  exitCode: number
): void {
  const p6 = settings.P6;
  console.log("\n=== P6 Resource Transformation Utility — Dry-Run Plan ===\n");
  console.log("Configuration:");
  console.log(`  P6 URL                  : ${p6.url}`);
  console.log(`  New Resource UDF Title  : ${p6.newResourceUDFTitle}`);
  console.log(`  Transform Project Code  : ${p6.transformProjectCodeTitle} = ${p6.transformProjectCodeValue}`);
  console.log(`  Temp Actuals UDF Title  : ${p6.tempActualsUDFTitle}`);
  // the true/false settings as they take effect (R21)
  console.log(`  nonce / timestamp / created : ${p6.nonce} / ${p6.timestamp} / ${p6.created}`);
  console.log(`  updatePeriods           : ${settings.Settings.updatePeriods}`);
  console.log(`  logToConsole            : ${settings.Settings.logToConsole}`);
  console.log("");

  console.log("Startup checks:");
  if (problems.length === 0) console.log("  ✓ All startup checks passed");
  for (const problem of problems) console.log(`  ✗ ${problem}`);
  for (const warning of report.warnings) console.log(`  ⚠ ${warning}`);
  if (report.unfinished.length > 0) {
    console.log("  Unfinished projects in curves.json:");
    for (const entry of report.unfinished) {
      console.log(
        `    ${entry.ProjectStringId} — ${entry.ProjectName}${entry.IsBaseline ? " (baseline)" : ""} — last stage: ${entry.Stage}`
      );
    }
  }
  console.log("");

  // P6 could not be read: there is no plan to show (R13)
  if (!report.loggedIn) {
    printBanner(exitCode);
    return;
  }

  if (report.tempActualUDFTypeObjectId !== undefined) {
    console.log(`  ✓ Temp Actuals UDF Type found (ObjectId: ${report.tempActualUDFTypeObjectId})`);
  }
  console.log(`  ✓ ${report.resourceMap.length} resource mapping(s) passed their checks`);
  if (report.resourceMap.length === 0) {
    console.log("  ⚠ No resource mappings passed their checks — no projects were planned");
  }
  console.log("");

  const allReports = groups.flatMap((g) => [g.project, ...g.baselines]);
  const totalBaselines = groups.reduce((sum, g) => sum + g.baselines.length, 0);
  const totalAssignments = allReports.reduce((sum, r) => sum + r.assignmentCount, 0);
  const totalPeriodActuals = allReports.reduce((sum, r) => sum + r.periodActualsCount, 0);
  const totalWarnings = report.warnings.length + allReports.reduce((sum, r) => sum + r.warnings.length, 0);
  const errorCount = allReports.filter((r) => r.error).length;

  console.log(`Projects to process: ${groups.length} (+ ${totalBaselines} baselines)\n`);
  console.log("─".repeat(47));

  for (const group of groups) {
    const p = group.project;
    console.log(`PROJECT: ${p.projectId} — ${p.projectName} (ObjectId: ${p.projectObjectId})`);
    if (p.error) {
      console.log(`  ✗ ERROR: ${p.error}`);
    } else {
      console.log(`  Assignments to update   : ${p.assignmentCount}`);
      console.log(`  Period actuals to delete: ${p.periodActualsCount}`);
    }
    for (const w of p.warnings) {
      console.log(`  ⚠ ${w}`);
    }
    for (const b of group.baselines) {
      console.log(`  BASELINE: ${b.projectId} — ${b.projectName} (ObjectId: ${b.projectObjectId})`);
      if (b.error) {
        console.log(`    ✗ ERROR: ${b.error}`);
      } else {
        console.log(`    Assignments to update   : ${b.assignmentCount}`);
        console.log(`    Period actuals to delete: ${b.periodActualsCount}`);
      }
      for (const w of b.warnings) {
        console.log(`    ⚠ ${w}`);
      }
    }
    console.log("");
  }

  console.log("─".repeat(47));
  console.log("SUMMARY");
  console.log(`  Projects        : ${groups.length}`);
  console.log(`  Baselines       : ${totalBaselines}`);
  console.log(`  Assignments     : ${totalAssignments}`);
  console.log(`  Period actuals  : ${totalPeriodActuals}`);
  console.log(`  Problems        : ${problems.length}`);
  console.log(`  Warnings        : ${totalWarnings}`);
  console.log(`  Errors          : ${errorCount}`);
  console.log("");
  printBanner(exitCode);
}

/** The "incomplete" banner appears only when the exit code is not 0 (R13). */
function printBanner(exitCode: number): void {
  if (exitCode === 1) {
    console.log("⚠ PLAN INCOMPLETE — a real run would stop at startup without changing anything. Fix the problems above. (exit code 1)");
  } else if (exitCode === 2) {
    console.log("⚠ PLAN INCOMPLETE — one or more project plans have errors. Review them before running without dry-run. (exit code 2)");
  } else {
    console.log("No changes made. Review the plan above before running without dry-run. (exit code 0)");
  }
}
