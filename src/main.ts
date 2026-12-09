import { AppError } from "./AppError.js";
import { checkForResume } from "./checkForResume.js";
import { createP6Client } from "./createP6Client.js";
import { getBaselines } from "./getBaselines.js";
import { getP6Settings } from "./getP6Settings.js";
import { handleProject, resumeResourceMap } from "./handleProject.js";
import { isExitPromptError, isInteractive } from "./isInteractive.js";
import { openDB } from "./openDB.js";
import { createRunOutcome, RunOutcome } from "./runOutcome.js";
import { Settings } from "./Settings.js";
import { DryRunProjectReport } from "./types/types.js";
import { readProjectCodeAssignments } from "./ws/Project/ProjectCodeAssignment/readProjectCodeAssignments.js";
import { readResources } from "./ws/Resource/readResources.js";
import { Resource } from "./ws/Resource/types.js";
import { readUDFTypeByTitle } from "./ws/UDFType/readUDFTypes.js";
import { readUDFValues } from "./ws/UDFValue/readUDFValues.js";
import { UDFValue } from "./ws/UDFValue/types.js";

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
  try {
    logger.info({ label: "main", message: "Started" });

    // Blank credentials mean "ask for them", which needs a person at the console (R19).
    if (settings.credentialsPromptNeeded && !isInteractive()) {
      const problem =
        "username or password is blank in the settings file and nobody is present to type them. " +
        "Fill them in (encrypt the password with encrypt mode) or run RTU from a console.";
      outcome.startupProblems.push(problem);
      logger.error({ label: "settings", message: problem });
      return outcome;
    }

    const db = isDryRun
      ? ({ data: { projects: [] }, write: async () => {} } as any)
      : await openDB(`${process.argv[2] || process.cwd()}/curves.json`);

    if (isDryRun) {
      const validationLines: string[] = [];
      const groups: { project: DryRunProjectReport; baselines: DryRunProjectReport[] }[] = [];

      const p6Settings = await getP6Settings(settings);
      const p6Client = createP6Client(p6Settings);

      logger.info({ label: "main", message: "dry-run: reading Original Resources UDFValues" });
      const originalResources = await readUDFValues(
        p6Client,
        ["ForeignObjectId", "Text"],
        `UDFTypeSubjectArea = 'Resource'
               AND UDFTypeTitle = '${p6Settings.newResourceUDFTitle}'`
      );

      // Validate Temp Actuals UDF type (R3)
      let tempActualUDFTypeObjectId = 0;
      try {
        tempActualUDFTypeObjectId = await readUDFTypeByTitle(p6Client, p6Settings.tempActualsUDFTitle);
        validationLines.push(`✓ Temp Actuals UDF Type found (ObjectId: ${tempActualUDFTypeObjectId})`);
      } catch {
        validationLines.push(`⚠ Temp Actuals UDF Type '${p6Settings.tempActualsUDFTitle}' not found in P6`);
      }

      // Guard: no resources found — advisory warning instead of throw (R4)
      if (originalResources.length === 0) {
        validationLines.push('⚠ No resources found matching the New Resource UDF — no projects can be processed');
      }

      // Resolve resource ObjectIds (skip if no originalResources to avoid IN () filter)
      let newResources: Resource[] = [];
      if (originalResources.length > 0) {
        newResources = await readResources(
          p6Client,
          ["Id", "ObjectId"],
          `Id IN (${originalResources.map((val) => `'${val.Text}'`).join(",")})`
        );
        const resolvedCount = newResources.length;
        const totalCount = originalResources.length;
        validationLines.push(`✓ ${resolvedCount} of ${totalCount} resources resolved to P6 ObjectIds`);
        const unresolvedResources = originalResources.filter(
          (r) => !newResources.find((nr: Resource) => nr.Id === r.Text)
        );
        for (const r of unresolvedResources) {
          validationLines.push(`⚠ Resource '${r.Text}' has no matching P6 Resource — will be skipped`);
        }
      }

      const projectCodeAssignments = await readProjectCodeAssignments(
        p6Client,
        ["ProjectObjectId", "ProjectId", "ProjectName"],
        `ProjectCodeTypeName = '${p6Settings.transformProjectCodeTitle}'
        AND ProjectCodeValue = '${p6Settings.transformProjectCodeValue}'
        AND IsBaseline = 'N'`
      );

      const resourceMap = originalResources
        .map((udfValue) => ({
          ObjectId: udfValue.ForeignObjectId,
          newObjectId: newResources.find((r: Resource) => udfValue.Text === r.Id)?.ObjectId
        }))
        .filter((resource) => resource.newObjectId !== undefined);

      if (resourceMap.length === 0) {
        validationLines.push('⚠ No resources could be resolved — no projects will be processed');
      } else {
        for (const project of projectCodeAssignments) {
          try {
            const baselineProjects = await getBaselines(logger, p6Client, project);
            const baselineReports: DryRunProjectReport[] = [];
            for (const baseline of baselineProjects) {
              const baselineObj = { ObjectId: baseline.ObjectId, Id: baseline.Id ?? '', Name: baseline.Name ?? '' };
              try {
                const report = await handleProject(
                  settings.Settings, db, logger, p6Client,
                  tempActualUDFTypeObjectId, resourceMap, baselineObj, true, true
                );
                if (report) baselineReports.push(report);
              } catch (error) {
                logger.error({ label: `${baselineObj.Id}`, message: `${error}` });
                baselineReports.push({
                  projectObjectId: baselineObj.ObjectId,
                  projectId: baselineObj.Id,
                  projectName: baselineObj.Name,
                  isBaseline: true,
                  assignmentCount: 0,
                  periodActualsCount: 0,
                  warnings: [],
                  error: `${error}`
                });
              }
            }
            const projObj = {
              ObjectId: project.ProjectObjectId,
              Id: project.ProjectId,
              Name: project.ProjectName
            };
            const projectReport = await handleProject(
              settings.Settings, db, logger, p6Client,
              tempActualUDFTypeObjectId, resourceMap, projObj, false, true
            );
            if (projectReport) groups.push({ project: projectReport, baselines: baselineReports });
          } catch (error) {
            logger.error({ label: `${project.ProjectId}`, message: `${error}` });
            groups.push({
              project: {
                projectObjectId: project.ProjectObjectId,
                projectId: project.ProjectId ?? '',
                projectName: project.ProjectName ?? '',
                isBaseline: false,
                assignmentCount: 0,
                periodActualsCount: 0,
                warnings: [],
                error: `${error}`
              },
              baselines: []
            });
          }
        }
      }

      printDryRunPlan(groups, validationLines, p6Settings);
      return outcome;
    }

    // Phase 1: check for in-progress entries before any P6 calls.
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
    // Snapshot in-progress entries now (before P6 setup may trigger mutations).
    const inProgressSnapshot = resumeResult === "resume" ? [...db.data!.projects] : [];

    const p6Settings = await getP6Settings(settings);

    const p6Client = createP6Client(p6Settings);
    logger.info({
      label: "main",
      message:`values parsed from settings file:
      tempActualsUDFTitle: ${p6Settings.tempActualsUDFTitle}
      transformProjectCodeTitle: ${p6Settings.transformProjectCodeTitle}
      transformProjectCodeValue: ${p6Settings.transformProjectCodeValue}
      newResourceUDFTitle: ${p6Settings.newResourceUDFTitle}
      `
    })
    //get all UDFValues for the Resource UDF in the setting file that holds the new Resource name
    logger.info({
      label: "main",
      message: "reading Original Resources UDFValues"
    });
    const originalResources = await readUDFValues(
      p6Client,
      ["ForeignObjectId", "Text"],
      `UDFTypeSubjectArea = 'Resource'
             AND UDFTypeTitle = '${p6Settings.newResourceUDFTitle}'`
    );
    logger.info({
      label: "originalResources",
      message: `returned ${originalResources.length} values`
    });
    logger.debug({
      label: "originalResources",
      message: JSON.stringify(originalResources)
    });

    //if no UDFValues are returned, throw error to stop the application as there is no point in continuing
    if (originalResources.length == 0) {
      throw new AppError("originalResources", "No resources found");
    }

    //get Resource Assignment UDF Type that temporarily holds Actual Units
    logger.info({ label: "main", message: "reading Actual Temp UDFType" });
    const tempActualUDFTypeObjectId = await readUDFTypeByTitle(
      p6Client,
      p6Settings.tempActualsUDFTitle
    );
    logger.info({
      label: "tempActualObjectId",
      message: JSON.stringify(tempActualUDFTypeObjectId)
    });

    //get ObjectIds for all Ids in originalResources
    logger.info({ label: "main", message: "reading new Resources" });
    const newResources = await readResources(
      p6Client,
      ["Id", "ObjectId"],
      `Id IN (${originalResources.map((val) => `'${val.Text}'`).join(",")})`
    );
    logger.info({
      label: "newResources",
      message: `returned ${newResources.length} values`
    });
    logger.debug({
      label: "newResources",
      message: JSON.stringify(newResources)
    });

    //return all ProjectObjectIds for ProjectCodeAssignments of the 'transform' Code
    logger.info({
      label: "main",
      message: "reading Projects to transform CodeAssignments"
    });
    const projectCodeAssignments = await readProjectCodeAssignments(
      p6Client,
      ["ProjectObjectId", "ProjectId", "ProjectName"],
      `ProjectCodeTypeName = '${p6Settings.transformProjectCodeTitle}'
      AND ProjectCodeValue = '${p6Settings.transformProjectCodeValue}'
      AND IsBaseline = 'N'`
    );
    logger.info({
      label: "projectCodeAssignments",
      message: `returned ${projectCodeAssignments.length} values`
    });
    logger.debug({
      label: "projectCodeAssignments",
      message: JSON.stringify(projectCodeAssignments)
    });

    //compare number of original resources to new resources, error if the count differs
    compareResourceCount(newResources, originalResources);

    //map together originalResource and newResources, removing any pairs where newObjectId is null.
    const resourceMap = originalResources
      .map((udfValue) => ({
        ObjectId: udfValue.ForeignObjectId,
        newObjectId: newResources.find((r) => udfValue.Text === r.Id)?.ObjectId
      }))
      .filter((resource) => resource.newObjectId !== undefined);
    logger.debug({
      label: "resourceMap",
      message: JSON.stringify(resourceMap)
    });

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
          }
        }
      } catch (error) {
        /*istanbul ignore next - tested outside of jest test*/
        logger.error({ label: `${project.ProjectId}`, message: `${error}` });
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
    throw new AppError("main", `${error}`);
  } finally {
    logger.info({
      label: "main",
      message: `finished`
    });
  }
}

export function compareResourceCount(newResources: Resource[], originalResources: UDFValue[]) {
  if (newResources.length !== originalResources.length) {
    throw new AppError(
      "main",
      `${originalResources.length} original resources returned, but ${newResources.length} new resources returned`
    );
  }
}

function printDryRunPlan(
  groups: { project: DryRunProjectReport; baselines: DryRunProjectReport[] }[],
  validationLines: string[],
  p6Settings: Settings["P6"]
): void {
  const allReports = groups.flatMap((g) => [g.project, ...g.baselines]);
  const totalProjects = groups.length;
  const totalBaselines = groups.reduce((sum, g) => sum + g.baselines.length, 0);
  const totalAssignments = allReports.reduce((sum, r) => sum + r.assignmentCount, 0);
  const totalPeriodActuals = allReports.reduce((sum, r) => sum + r.periodActualsCount, 0);
  const validationWarningCount = validationLines.filter((l) => l.startsWith('⚠')).length;
  const projectWarningCount = allReports.reduce((sum, r) => sum + r.warnings.length, 0);
  const totalWarnings = validationWarningCount + projectWarningCount;
  const errorCount = allReports.filter((r) => r.error).length;

  console.log('\n=== P6 Resource Transformation Utility — Dry-Run Plan ===\n');
  console.log('Configuration:');
  console.log(`  New Resource UDF Title  : ${p6Settings.newResourceUDFTitle}`);
  console.log(`  Transform Project Code  : ${p6Settings.transformProjectCodeTitle} = ${p6Settings.transformProjectCodeValue}`);
  console.log(`  Temp Actuals UDF Title  : ${p6Settings.tempActualsUDFTitle}`);
  console.log('');
  console.log('Validation:');
  if (validationLines.length === 0) {
    console.log('  ✓ Configuration valid');
  } else {
    for (const line of validationLines) {
      console.log(`  ${line}`);
    }
  }
  console.log('');
  console.log(`Projects to process: ${totalProjects} (+ ${totalBaselines} baselines)\n`);
  console.log('─'.repeat(47));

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
    console.log('');
  }

  console.log('─'.repeat(47));
  console.log('SUMMARY');
  console.log(`  Projects        : ${totalProjects}`);
  console.log(`  Baselines       : ${totalBaselines}`);
  console.log(`  Assignments     : ${totalAssignments}`);
  console.log(`  Period actuals  : ${totalPeriodActuals}`);
  console.log(`  Warnings        : ${totalWarnings}`);
  console.log(`  Errors          : ${errorCount}`);
  console.log('');
  if (errorCount > 0 || totalWarnings > 0) {
    console.log('⚠ PLAN INCOMPLETE — errors or warnings present. Review before running without dry-run.');
  } else {
    console.log('No changes made. Review the plan above before running without dry-run.');
  }
}
