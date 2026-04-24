import { AppError } from "../../AppError.js";
import { splitFn } from "../splitCall.js";
import { ObjectId } from "./types.js";

/**
 * Calls the P6 Web Service to delete WBS nodes from the provided ObjectIDs
 *
 * @param client P6 SOAP Client
 * @param objectId an array of UDFValue ObjectIds
 */

async function deleteUDFValue(client, objectIds: ObjectId[]) {
  try {
    const p6Client = await client("/services/UDFValueService?wsdl");

    const { DeleteUDFValuesAsync } = await p6Client;

    await DeleteUDFValuesAsync({ ObjectId: objectIds });
    return true;
  } catch (error) {
    /*istanbul ignore next - function only used in createUDFValues test*/
    throw new AppError("deleteUDFValues", `${error}`);
  }
}

export async function deleteUDFValues(client, objectIds: ObjectId[]) {
  return splitFn(deleteUDFValue, client, objectIds);
}
