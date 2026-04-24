import lodash from "lodash";
import { AppError } from "../../AppError.js";
import { splitFn } from "../splitCall.js";
import { ObjectId } from "./types.js";

const { every } = lodash;

/**
 * Calls the P6 Web Service to delete Resource Assignment Period Actuals
 * from the provided ObjectIDs
 *
 * @param client P6 SOAP Client
 * @param objectIds an array of ResourceAssignmentPeriodActual ObjectIds
 */

async function deleteResourceAssignmentPeriodActual(
  client,
  objectIds: ObjectId[]
): Promise<Boolean> {
  try {
    const p6Client = await client("/services/ResourceAssignmentPeriodActualService?wsdl");

    const { DeleteResourceAssignmentPeriodActualsAsync } = await p6Client;

    await DeleteResourceAssignmentPeriodActualsAsync({ ObjectId: objectIds });
    return true;
  } catch (error) {
    throw new AppError("deleteResourceAssignmentPeriodActualsAsync", `${error}`);
  }
}

/**
 * Calls the P6 Web Service in batches to delete Resource Assignment Period Actuals.
 * from the provided ObjectIDs
 *
 * @param client P6 SOAP Client
 * @param objectIds an array of ResourceAssignmentPeriodActual ObjectIds
 */

export async function deleteResourceAssignmentPeriodActuals(
  client,
  objectIds: ObjectId[]
): Promise<Boolean> {
  return every(await splitFn(deleteResourceAssignmentPeriodActual, client, objectIds));
}
