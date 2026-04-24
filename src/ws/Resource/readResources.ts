import { AppError } from "../../AppError.js";
import { splitFilter } from "../splitCall.js";
import { Resource } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadResources' to retrieve desired fields for all Resources matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of Resource Fields
 * @param Filter SQL filter
 */
export async function readResources(
  client,
  Field: (keyof Resource)[],
  Filter: string = ""
): Promise<Resource[]> {
  try {
    const p6Client = await client("/services/ResourceService?wsdl");
    const { ReadResourcesAsync } = await p6Client;
    const resources = await ReadResourcesAsync({ Field, Filter: splitFilter(Filter) });

    return (await resources[0]?.Resource) || [];
  } catch (error) {
    throw new AppError("readResources", `${error})`);
  }
}
