import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readUDFValues } from "./readUDFValues.js";

describe("return a list of UDF Values by UDF Type Name", () => {
  const client = returnP6Client(`${process.cwd()}/settings.yaml`);

  describe("UDF Type exists", () => {
    test("UDF Type has been assigned", async () => {
      const p6Client = await client;
      const objects = await readUDFValues(
        p6Client,
        ["UDFTypeTitle", "Double", "Cost", "Text"],
        `UDFTypeTitle = 'UDF1'`
      );
      expect(objects).toBeArray();
      objects.forEach((value) => expect(value).toContainKeys(["UDFTypeTitle"]));
    });
    test("UDF Type has not been assigned", async () => {
      const p6Client = await client;
      const objects = await readUDFValues(
        p6Client,
        ["UDFTypeTitle", "Double", "Cost", "Text"],
        `UDFTypeTitle = 'Not Assigned'`
      );
      expect(objects).toEqual([]);
    });
  });

  test("UDF Type does not exist", async () => {
    const p6Client = await client;
    const objects = await readUDFValues(
      p6Client,
      ["UDFTypeTitle", "Double", "Cost", "Text"],
      `UDFTypeTitle = 'Not Existing'`
    );
    expect(objects).toEqual([]);
  });

  test("Invalid user credentials", async () => {
    const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
    await expect(
      readUDFValues(p6Client, ["UDFTypeTitle", "Double", "Cost", "Text"])
    ).rejects.toThrowError(AppError);
  });
});
