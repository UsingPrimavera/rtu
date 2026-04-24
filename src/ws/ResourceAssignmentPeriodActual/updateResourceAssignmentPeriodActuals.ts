import lodash from "lodash";
import { AppError } from "../../AppError.js";
import { splitFn } from "../splitCall.js";
import { ResourceAssignmentPeriodActual } from "./types.js";

const { every } = lodash;

/**
 *
 * @param client P6 SOAP Client
 * @param resourceAssignmentPeriodActuals an array of ResourceAssignmentPeriodActual objects
 */

async function updateResourceAssignmentPeriodActual(
  client,
  resourceAssignmentPeriodActuals: ResourceAssignmentPeriodActual[]
): Promise<Boolean> {
  try {
    const p6Client = await client("/services/ResourceAssignmentPeriodActualService?wsdl");
    const { UpdateResourceAssignmentPeriodActualsAsync } = await p6Client;
    const update = await UpdateResourceAssignmentPeriodActualsAsync({
      ResourceAssignmentPeriodActual: resourceAssignmentPeriodActuals
    });
    return true;
  } catch (error) {
    throw new AppError("UpdateResourceAssignmentPeriodActuals", `${error}`);
  }
}

export async function updateResourceAssignmentPeriodActuals(
  client,
  resourceAssignmentPeriodActuals: ResourceAssignmentPeriodActual[]
): Promise<Boolean> {
  return every(
    await splitFn(updateResourceAssignmentPeriodActual, client, resourceAssignmentPeriodActuals)
  );
}
