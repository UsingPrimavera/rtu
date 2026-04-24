import { splitFilter } from "../splitCall.js";
import { AppError } from "./../../AppError.js";
import { UDFValue } from "./types.js";

/**
 * Calls the P6 Web Service 'ReadUDFValues' to retrieve desired fields for all UDF Values matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of UDFValue Fields
 * @param Filter SQL filter
 */
export async function readUDFValues(
  client,
  Field: (keyof UDFValue)[],
  Filter: string = ""
): Promise<UDFValue[]> {
  try {
    const p6Client = await client("/services/UDFValueService?wsdl");
    const { ReadUDFValuesAsync } = await p6Client;
    const udfValues = await ReadUDFValuesAsync({ Field, Filter: splitFilter(Filter) });

    return (await udfValues[0]?.UDFValue) || [];
  } catch (error) {
    throw new AppError("readUDFValues", `${error}`);
  }
}
