import { AppError } from "../../../AppError.js";
import { ProjectCodeAssignment } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadProjectCodeAssignments' to retrieve desired fields for all Projects matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of Project Fields
 * @param Filter SQL filter
 */

 
export async function readProjectCodeAssignments(
  client,
  Field: (keyof ProjectCodeAssignment)[],
  Filter?: string
): Promise<ProjectCodeAssignment[]> {
  try {
    const p6Client = await client("/services/ProjectCodeAssignmentService?wsdl");

    const { ReadProjectCodeAssignmentsAsync } = await p6Client;
    const projectCodeAssignments = await ReadProjectCodeAssignmentsAsync({ Field, Filter });
    //return the project code assignments, if any. if none are returned, return an empty array.
    return (await projectCodeAssignments[0]?.ProjectCodeAssignment) || [];
  } catch (error) {
    throw new AppError("readProjectCodeAssignments", `${error})`);
  }
}
