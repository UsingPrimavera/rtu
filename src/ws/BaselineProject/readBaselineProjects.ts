import { AppError } from "../../AppError.js";
import { BaselineProject } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadBaselineProjects' to retrieve desired fields for all WBS Nodes matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of Project Fields
 * @param Filter SQL filter
 */
export async function readBaselineProjects(
  client,
  Field: (keyof BaselineProject)[],
  Filter?: string
): Promise<BaselineProject[]> {
  try {
    const p6Client = await client("/services/BaselineProjectService?wsdl");

    const { ReadBaselineProjectsAsync } = await p6Client;
    const baselineProjects = await ReadBaselineProjectsAsync({ Field, Filter });
    //return the WBS if any nodes exist, if not, an empty array.
    return (await baselineProjects[0]?.BaselineProject) || [];
  } catch (error) {
    throw new AppError("readBaselineProjects", `${error})`);
  }
}
