import { AppError } from "../../AppError.js";
import { splitFilter } from "../splitCall.js";
import { ResourceAssignmentPeriodActual } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadResourceAssignmentPeriodActuals' to retrieve desired fields for all Resource Assignment Period Actuals matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of ResourceAssignmentPeriodActual Fields
 * @param Filter SQL filter
 */
export async function readResourceAssignmentPeriodActuals(
  client,
  Field: (keyof ResourceAssignmentPeriodActual)[],
  Filter: string = ""
): Promise<ResourceAssignmentPeriodActual[]> {
  try {
    const p6Client = await client("/services/ResourceAssignmentPeriodActualService?wsdl");
    const { ReadResourceAssignmentPeriodActualsAsync } = await p6Client;
    const resourceAssignmentPeriodActuals = await ReadResourceAssignmentPeriodActualsAsync({
      Field,
      Filter: splitFilter(Filter)
    });

    return (await resourceAssignmentPeriodActuals[0]?.ResourceAssignmentPeriodActual) || [];
  } catch (error) {
    throw new AppError("readResourceAssignmentPeriodActuals", `${error})`);
  }
}
