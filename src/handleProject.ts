import { AppError } from './AppError.js';
import { Low } from "lowdb";
import { none } from "ramda";
import { Settings } from "./Settings";
import { Data, DataProject, DryRunProjectReport, ResourceMapEntry, SagaStage } from "./types/types.js";
import { readResourceAssignments } from "./ws/ResourceAssignment/readResourceAssignments.js";
import { ResourceAssignment } from "./ws/ResourceAssignment/types";
import { updateResourceAssignments } from "./ws/ResourceAssignment/updateResourceAssignments.js";
import { deleteResourceAssignmentPeriodActuals } from "./ws/ResourceAssignmentPeriodActual/deleteResourceAssignmentPeriodActuals.js";
import { readResourceAssignmentPeriodActuals } from "./ws/ResourceAssignmentPeriodActual/readResourceAssignmentPeriodActuals.js";
import { updateResourceAssignmentPeriodActuals } from "./ws/ResourceAssignmentPeriodActual/updateResourceAssignmentPeriodActuals.js";
import { createUDFValues } from "./ws/UDFValue/createUDFValues.js";
import { readUDFValues } from "./ws/UDFValue/readUDFValues.js";
import { UDFValue } from "./ws/UDFValue/types.js";

type ResourceMap = ResourceMapEntry[];

/**
 * Removes a project's curves.json entry if it is still at CURVES_SAVED. If that fails the error is only
 * logged, so the caller's original error is kept and the entry stays for a resume to sort out.
 */
async function removeUnstartedEntry(db: Low<Data>, pOId: number, projectId: string, logger): Promise<void> {
  const entry = db.data!.projects.find((p) => p.ProjectId == pOId);
  if (entry?.Stage !== "CURVES_SAVED") return;
  try {
    db.data!.projects = db.data!.projects.filter((p) => p.ProjectId !== pOId);
    await db.write();
    logger.info({
      label: `${projectId}`,
      message: "failed before any P6 change - removed from curves.json"
    });
  } catch (cleanupError) {
    logger.error({ label: `${projectId}`, message: `could not remove curves.json entry: ${cleanupError}` });
  }
}

async function writeStage(db: Low<Data>, pOId: number, stage: SagaStage): Promise<void> {
  const entry = db.data!.projects.find((p) => p.ProjectId == pOId);
  if (entry) {
    entry.Stage = stage;
    entry.StageTimestamp = new Date().toISOString();
    await db.write();
  }
}

export async function handleProject(
  settings: Settings["Settings"],
  db: Low<Data>,
  logger,
  p6Client,
  tempActualUDFTypeObjectId: number,
  resourceMap: ResourceMap,
  proj,
  isBaseline: boolean,
  isDryRun?: boolean
): Promise<DryRunProjectReport | void> {
  const pOId = proj.ObjectId;
  //set once this run starts any P6 write for the project, so a failure afterwards keeps its curves.json entry
  let p6WriteStarted = false;
  const projectId = proj.Id;
  logger.info({
    label: `handleProject`,
    message: `starting ${projectId}`
  });
  try {
    //read Resource Assignments for this project with actual units and have a resource that needs to be swapped
    logger.info({
      label: `${projectId}`,
      message: "reading ResourceAssignments"
    });
    const resourceAssignments = await readResourceAssignments(
      p6Client,
      ["ObjectId", "ResourceObjectId", "ActualUnits", "ResourceId", "ActivityId", "ActualCurve"],
      `ProjectObjectId = ${pOId}
        AND ResourceObjectId in (${resourceMap.map((r) => r.ObjectId)})`
    );
    logger.info({
      label: `${projectId} - resourceAssignments`,
      message: `returned ${resourceAssignments.length} values`
    });
    logger.debug({
      label: `${projectId} - resourceAssignments`,
      message: JSON.stringify(resourceAssignments)
    });
    const raWithActuals = resourceAssignments.filter((ra) => ra.ActualUnits != 0);

    logger.info({
      label: `${projectId} - raWithActuals`,
      message: `returned ${raWithActuals.length} values`
    });
    logger.debug({
      label: `${projectId} - raWithActuals`,
      message: JSON.stringify(raWithActuals)
    });
    if (!isDryRun) {
      //if no curve data is found for this project in the db
      /* istanbul ignore next - this line has been tested, but the coverage report shows up strange*/
      if (none((project: DataProject) => project.ProjectId == pOId)(db.data!.projects)) {
        //get any returned RAs that have a manual Actual Curve
        /* istanbul ignore next - there seems to be an issue with code coverage on maps */
        const raWithCurve = raWithActuals
          .filter((ra) => ra.ActualCurve !== "")
          .map((ra) => ({ ObjectId: ra.ObjectId, ActualCurve: ra.ActualCurve }));
        //save the old-to-new pairs for the resources this project uses, so a resume swaps to the same resources
        const usedResources = new Set(resourceAssignments.map((ra) => ra.ResourceObjectId));
        const savedMap = resourceMap
          .filter((r) => usedResources.has(r.ObjectId))
          .map((r) => ({ ObjectId: r.ObjectId, newObjectId: r.newObjectId }));
        //push to db data object with saga fields
        db.data!.projects.push({
          ProjectId: pOId,
          ProjectStringId: proj.Id,
          ProjectName: proj.Name,
          IsBaseline: isBaseline,
          Stage: "CURVES_SAVED",
          StageTimestamp: new Date().toISOString(),
          ResourceAssignments: raWithCurve,
          ResourceMap: savedMap
        });
        //write curves to file
        await db.write();
      }
    }

    //if there are any resource assignments, check if there are any past period actuals and, if so, delete them.
    if (resourceAssignments.length > 0) {
      //check if there are any existing period actuals on material resource assignments
      logger.info({
        label: `${projectId}`,
        message: "reading existing RA Period Actuals"
      });
      const existingRAPeriodActuals = await readResourceAssignmentPeriodActuals(
        p6Client,
        ["FinancialPeriodObjectId", "ResourceAssignmentObjectId"],
        `ProjectObjectId = ${pOId} AND ResourceAssignmentObjectId IN (${resourceAssignments.map(
          (ra) => ra.ObjectId
        )})`
      );
      logger.info({
        label: `${projectId} - existingRAPeriodActuals`,
        message: `returned ${existingRAPeriodActuals.length} values`
      });
      logger.debug({
        label: `${projectId} - existingRAPeriodActuals`,
        message: JSON.stringify(existingRAPeriodActuals)
      });
      /*istanbul ignore next - this should be being picked up as covered*/
      //create array of period actuals to delete
      const raPeriodActualsToDelete = existingRAPeriodActuals.map((p) => ({
        ResourceAssignmentObjectId: p.ResourceAssignmentObjectId,
        FinancialPeriodObjectId: p.FinancialPeriodObjectId
      }));

      if (settings.updatePeriods && !isDryRun) {

        //update all returned period actuals as there can be a problem deleting them if this isn't done
        logger.info({
          label: `${projectId} - updateRAPeriodActuals`,
          message: `updating Resource Assignment Period Actuals`
        });
        p6WriteStarted = true;
        const updateRAPeriodActuals = await updateResourceAssignmentPeriodActuals(
          p6Client,
          raPeriodActualsToDelete
        );
        logger.info({
          label: `${projectId} - updateRAPeriodActuals`,
          message: `returned ${updateRAPeriodActuals}`
        });
      }

      if (isDryRun) {
        return {
          projectObjectId: pOId,
          projectId,
          projectName: proj.Name,
          isBaseline,
          assignmentCount: resourceAssignments.length,
          periodActualsCount: existingRAPeriodActuals.length,
          warnings: []
        };
      }

      await writeStage(db, pOId, "PERIOD_ACTUALS_DELETED");

      //delete periodActuals
      logger.info({
        label: `${projectId}`,
        message: "deleting existing RA Period Actuals"
      });
      logger.debug({
        label: `${projectId} - raPeriodActualsToDelete`,
        message: JSON.stringify(raPeriodActualsToDelete)
      });
      await deleteResourceAssignmentPeriodActuals(p6Client, raPeriodActualsToDelete);
    }
    if (isDryRun) {
      return {
        projectObjectId: pOId,
        projectId,
        projectName: proj.Name,
        isBaseline,
        assignmentCount: 0,
        periodActualsCount: 0,
        warnings: ['No resource assignments found — project would be skipped']
      };
    }
    //check if there are any existing tempActual values, so they aren't included in the create call
    logger.info({
      label: `${projectId}`,
      message: "reading existing Temp Actual UDFValues"
    });
    const existingTempActuals = await readUDFValues(
      p6Client,
      ["ForeignObjectId", "Double"],
      `UDFTypeObjectId = ${tempActualUDFTypeObjectId}
             AND ProjectObjectId = ${pOId}`
    );
    logger.info({
      label: `${projectId} - existingTempActuals`,
      message: `returned ${existingTempActuals.length} values`
    });
    logger.debug({
      label: `${projectId} - existingTempActuals`,
      message: JSON.stringify(existingTempActuals)
    });
    /*istanbul ignore next*/
    //create array of Temp Actual UDFValues to create
    const filteredTempActuals = raWithActuals.filter((ra: ResourceAssignment) =>
      none((existing: UDFValue) => ra.ObjectId == existing.ForeignObjectId)(existingTempActuals)
    );
    /*istanbul ignore next - don't know why this isn't picked up as covered*/
    const tempActualsToCreate = filteredTempActuals.map((ra: ResourceAssignment) => ({
      ForeignObjectId: ra.ObjectId,
      Double: ra.ActualUnits,
      UDFTypeObjectId: tempActualUDFTypeObjectId
    }));
    logger.debug({
      label: `${projectId} - tempActualsToCreate`,
      message: JSON.stringify(tempActualsToCreate)
    });

    await writeStage(db, pOId, "TEMP_UDFS_CREATED");

    //create Temp Actual UDF Values with the current Actual Units of each Resource Assignment
    logger.info({
      label: `${projectId}`,
      message: "creating Temp Actual UDFValues"
    });
    const newTempActuals = await createUDFValues(p6Client, tempActualsToCreate);
    logger.info({
      label: `${projectId} - newTempActuals`,
      message: `ran ${newTempActuals.length} batches`
    });
    logger.debug({
      label: `${projectId} - newTempActuals`,
      message: JSON.stringify(newTempActuals)
    });

    //read all Temp Actual UDF Values that now exist
    const udfActuals = await readUDFValues(
      p6Client,
      ["ForeignObjectId", "Double"],
      `UDFTypeObjectId = ${tempActualUDFTypeObjectId}
             AND ProjectObjectId = ${pOId}`
    );
    logger.info({
      label: `${projectId} - udfActuals`,
      message: `returned ${udfActuals.length} values`
    });
    logger.debug({
      label: `${projectId} - udfActuals`,
      message: JSON.stringify(udfActuals)
    });

    //create array of resource assignments to update actuals to 0
    const raToUpdate = udfActuals.map((udf) => ({
      ObjectId: udf.ForeignObjectId,
      ActualUnits: 0
    }));

    logger.debug({
      label: `${projectId} - raToUpdate`,
      message: JSON.stringify(raToUpdate)
    });

    await writeStage(db, pOId, "ACTUALS_ZEROED");

    //update the resource assignment Actual Units to 0
    logger.info({
      label: `${projectId}`,
      message: "updating Resource Assignments setting Actuals to 0"
    });

    const updatedNoActuals = await updateResourceAssignments(p6Client, raToUpdate);
    logger.info({
      label: `${projectId}`,
      message: JSON.stringify(updatedNoActuals)
    });
    logger.info({
      label: `${projectId}`,
      message: "reading Resource Assignments with no Actuals"
    });

    //read all resource assignments with resources to update that have no actuals after updating.
    //This should now return the same number of resource assignments as the original call.
    const raNoActuals = await readResourceAssignments(
      p6Client,
      ["ObjectId", "ResourceObjectId", "ResourceId", "ActivityId"],
      `ProjectObjectId = ${pOId}
             AND ActualUnits = 0
             AND ResourceObjectId IN (${resourceMap.map((r) => r.ObjectId)})`
    );
   if (raNoActuals.length != resourceAssignments.length) {
    throw new AppError(`raNoActuals`, `raNoActuals has a length of ${raNoActuals.length}, but resourceAssignments has a length of ${resourceAssignments.length} and these should be the same.`)
   }
    logger.info({
      label: `${projectId} - raNoActuals`,
      message: `returned ${raNoActuals.length} values`
    });
    logger.debug({
      label: `${projectId} - raNoActuals`,
      message: JSON.stringify(raNoActuals)
    });
    /*istanbul ignore next - branch tested outside of jest test*/
    //find array of curves for RAs in this project in the db, or return an empty array if no entry for this project is found.
    const curves = db.data!.projects.find((p) => p.ProjectId == pOId)?.ResourceAssignments || [];
    logger.debug({ label: `${projectId} - curves`, message: JSON.stringify(curves) });
    //create array of resourceAssignments to update with the new resource and their original actuals
    /*istanbul ignore next - there seems to be a problem with maps*/
    const raNewResources = raNoActuals.map((ra) => ({
      ObjectId: ra.ObjectId,
      ResourceObjectId: resourceMap.find((r) => r.ObjectId == ra.ResourceObjectId)?.newObjectId,
      ActualUnits: udfActuals.find((udf) => udf.ForeignObjectId == ra.ObjectId)?.Double,
      ActualCurve: curves.find((c) => c.ObjectId == ra.ObjectId)?.ActualCurve
    }));
    logger.debug({
      label: `${projectId} - raNewResources`,
      message: JSON.stringify(raNewResources)
    });

    //update all resource assignments with their new resources and original actuals
    logger.info({
      label: `${projectId}`,
      message: `updating ${raNewResources.length} Resource Assignments to new Resources and setting Actuals back`
    });
    await updateResourceAssignments(p6Client, raNewResources);

    //written only once the swap has succeeded: if it fails the entry stays at ACTUALS_ZEROED and a resume re-runs it
    await writeStage(db, pOId, "NEW_RESOURCE_APPLIED");

    //remove this project from the db as we have now successfully set the curves back
    db.data!.projects = db.data!.projects.filter((project) => project.ProjectId !== pOId);
    await db.write();
  } catch (error) {
    //a project that failed before any P6 write is not an unfinished project, so drop its entry
    if (!isDryRun && !p6WriteStarted) await removeUnstartedEntry(db, pOId, projectId, logger);
    throw error;
  }
}

/**
 * The mapping a resumed project should use: the one saved in its curves.json entry.
 * Entries written by older versions have none, so they fall back to the current mapping with a warning.
 */
export function resumeResourceMap(entry: DataProject, currentMap: ResourceMap, logger): ResourceMap {
  if (entry.ResourceMap && entry.ResourceMap.length > 0) {
    return entry.ResourceMap;
  }
  logger.warn({
    label: `${entry.ProjectStringId}`,
    message: "Resume: no saved resource mapping in curves.json - using the current mapping"
  });
  return currentMap;
}
