import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readUDFTypeByTitle, readUDFTypes } from "./readUDFTypes.js";

describe("readUDFTypes", () => {
  const client = returnP6Client(`${process.cwd()}/settings.yaml`);

  describe("UDF Type exists", () => {
    test("UDF Type has been assigned", async () => {
      const p6Client = await client;
      const objects = await readUDFTypes(p6Client, ["Title"], `Title = 'UDF1'`);
      expect(objects).toBeArray();
      objects.forEach((value) => expect(value).toContainKeys(["Title"]));
    });

    test("UDF Type does not exist", async () => {
      const p6Client = await client;
      const objects = await readUDFTypes(p6Client, ["Title"], `Title = 'Not Existing'`);
      expect(objects).toEqual([]);
    });

    test("No Filter", async () => {
      const p6Client = await client;
      const objects = await readUDFTypes(p6Client, ["Title"]);
      objects.forEach((object) => expect(object).toContainKeys(["Title", "ObjectId"]));
    });

    test("Invalid user credentials", async () => {
      const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
      await expect(readUDFTypes(p6Client, ["Title"], `Title = 'UDF1'`)).rejects.toThrowError(
        AppError
      );
    });
  });
});

describe("readUDFTypeByTitle", () => {
  const client = returnP6Client(`${process.cwd()}/settings.yaml`);
  test("one Type with the given title exists", async () => {
    const p6Client = await client;
    const objectId = await readUDFTypeByTitle(p6Client, "Actual Temp");
    expect(objectId).toEqual(expect.any(Number));
  });

  test("multiple Types with the given title exists", async () => {
    const p6Client = await client;
    await expect(readUDFTypeByTitle(p6Client, "UDF1")).rejects.toThrowError(AppError);
  });
});
