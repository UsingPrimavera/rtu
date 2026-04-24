import { returnP6Client } from "../../returnP6Client.js";
import { AppError } from "./../../AppError";
import { createUDFValues } from "./createUDFValues.js";
import { deleteUDFValues } from "./deleteUDFValues.js";

test.skip("create activity UDF Value when it doesn't exist", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  await deleteUDFValues(p6Client, [{ ForeignObjectId: 143388, UDFTypeObjectId: 982 }]);
  const response = await createUDFValues(p6Client, [
    { ForeignObjectId: 143388, UDFTypeObjectId: 982, Cost: 100 }
  ]);
  expect(response).toBeArray();
  response.forEach((value) =>
    expect(value).toEqual({ ObjectId: [{ ForeignObjectId: 143388, UDFTypeObjectId: 982 }] })
  );
});

test("create activity UDF Value when it already exists", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  await expect(
    createUDFValues(p6Client, [{ ForeignObjectId: 143388, UDFTypeObjectId: 983, Integer: 100 }])
  ).rejects.toThrow(AppError);
});
