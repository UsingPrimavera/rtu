import { AppError } from "../../AppError.js";
import { splitFilter } from "../splitCall.js";
import { UDFType } from "./types.js";

/**
 *Calls the P6 Web Service 'ReadUDFTypes' to retrieve desired fields for all UDF Types matching the given filter.
 * @param client P6 SOAP Client
 * @param Field an array of UDFType Fields
 * @param Filter SQL filter
 */
export async function readUDFTypes(client, Field?: (keyof UDFType)[], Filter: string = "") {
  try {
    const p6Client = await client("/services/UDFTypeService?wsdl");
    const { ReadUDFTypesAsync } = await p6Client;
    const udfTypes = await ReadUDFTypesAsync({ Field, Filter: splitFilter(Filter) });
    return (await udfTypes[0]?.UDFType) || [];
  } catch (error) {
    throw new AppError("readUDFTypes", `${error}`);
  }
}

/**
 * Calls the P6 Web Service 'ReadUDFTypes' with a filter for a given UDFType title.
 * Expects only 1 value to be returned. If there isn't 1 value, returns an error.
 * @param client P6 SOAP Client
 * @param title The UDFType title as found in P6
 */
export async function readUDFTypeByTitle(client, title): Promise<number> {
  try {
    const udfType = await readUDFTypes(client, ["ObjectId"], `Title = '${title}'`);
    if (udfType.length == 1) {
      return udfType[0].ObjectId;
    } else {
      throw new AppError("readUDFTypeByName", `${udfType.length} UDFTypes returned, expected 1.`);
    }
  } catch (error) {
    throw error;
  }
}
