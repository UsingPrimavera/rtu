import lodash from "lodash";
import { AppError } from "../../AppError.js";
import { splitFn } from "../splitCall.js";
import { ResourceAssignmentUpdate } from "./types.js";

const { every } = lodash;
/**
 *Calls the P6 Web Service 'UpdateResourceAssignments'.
 * @param client P6 SOAP Client
 * @param resourceAssignments an array of ResourceAssignment objects
 */

async function updateResourceAssignment(
  client,
  resourceAssignments: ResourceAssignmentUpdate[]
): Promise<any> {
  try {
    const p6Client = await client("/services/ResourceAssignmentService?wsdl");
    const { UpdateResourceAssignmentsAsync } = await p6Client;
    const update = await UpdateResourceAssignmentsAsync({
      ResourceAssignment: resourceAssignments
    });

    return update
  } catch (error) {
    throw new AppError("UpdateResourceAssignments", `${error}`);
  }
}

export async function updateResourceAssignments(
  client,
  resourceAssignments: ResourceAssignmentUpdate[]
): Promise<Boolean> {
  return every(await splitFn(updateResourceAssignment, client, resourceAssignments));
}
