import { splitFn } from "../splitCall.js";
import { AppError } from "./../../AppError.js";
import { UDFValue } from "./types.js";

type UDFValueCreate = {
  ObjectId: {
    ForeignObjectId: number;
    UDFTypeObjectId: number;
  }[];
};

/**
 *
 * @param client P6 SOAP Client
 * @param udfValues an array of objects of UDFValue fields, requiring UDFTypeObjectId and ForeignObjectId
 */
export async function createUDFValue(client, udfValues: UDFValue[]): Promise<UDFValueCreate[]> {
  try {
    const p6Client = await client("/services/UDFValueService?wsdl");
    const { CreateUDFValuesAsync } = await p6Client;

    const createdValues = await CreateUDFValuesAsync({
      UDFValue: udfValues
    });

    return createdValues[0];
  } catch (error) {
    throw new AppError("CreateUDFValues", `${error}`);
  }
}

export async function createUDFValues(client, udfValues: UDFValue[]): Promise<UDFValueCreate[]> {
  return splitFn(createUDFValue, client, udfValues);
}
