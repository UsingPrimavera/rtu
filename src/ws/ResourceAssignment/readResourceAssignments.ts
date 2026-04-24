import { AppError } from "../../AppError.js";
import { splitFilter } from "../splitCall.js";
import { ResourceAssignment } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadResourceAssignments' to retrieve desired fields for all Resource Assignments matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of ResourceAssignment Fields
 * @param Filter SQL filter
 */
export async function readResourceAssignments(
  client,
  Field: (keyof ResourceAssignment)[],
  Filter: string = ""
): Promise<ResourceAssignment[]> {
  try {
    const p6Client = await client("/services/ResourceAssignmentService?wsdl");
    const { ReadResourceAssignmentsAsync } = await p6Client;
    const resourceAssignments = await ReadResourceAssignmentsAsync({
      Field,
      Filter: splitFilter(Filter)
    });

    return (await resourceAssignments[0]?.ResourceAssignment) || [];
  } catch (error) {
    throw new AppError("readResourceAssignments", `${error}`);
  }
}
