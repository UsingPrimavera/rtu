import { AppError } from "./AppError.js";
import { checkForResume } from "./checkForResume.js";
import { createP6Client } from "./createP6Client.js";
import { getBaselines } from "./getBaselines.js";
import { getP6Settings } from "./getP6Settings.js";
import { handleProject } from "./handleProject.js";
import { openDB } from "./openDB.js";
import { readProjectCodeAssignments } from "./ws/Project/ProjectCodeAssignment/readProjectCodeAssignments.js";
import { readResources } from "./ws/Resource/readResources.js";
import { Resource } from "./ws/Resource/types.js";
import { readUDFTypeByTitle } from "./ws/UDFType/readUDFTypes.js";
import { readUDFValues } from "./ws/UDFValue/readUDFValues.js";
import { UDFValue } from "./ws/UDFValue/types.js";

export async function main(logger, settings) {
  try {
    logger.info({ label: "main", message: "Started" });

    const db = await openDB(`${process.argv[2] || process.cwd()}/curves.json`);

    // Phase 1: check for in-progress entries before any P6 calls.
    const resumeResult = await checkForResume(db);
    if (resumeResult === "abort") {
      process.exit(0);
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
          await handleProject(settings.Settings, db, logger, p6Client, tempActualUDFTypeObjectId, resourceMap, proj, entry.IsBaseline);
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
  } catch (error) {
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
