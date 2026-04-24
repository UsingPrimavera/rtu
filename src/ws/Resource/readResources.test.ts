import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readResources } from "./readResources.js";

test("get Resources with filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResources(p6Client, ["Id"], "ResourceType = 'Material'");
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["Id"]));
});

test("get Resources with all filtered out", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResources(p6Client, ["Id"], "Id = 'does not exist'");
  expect(objects).toBeArray();
  expect(objects).toEqual([]);
});
//skipping due to very large response
test.skip("get Resources no filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResources(p6Client, ["Id"]);
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["Id"]));
});
test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(readResources(p6Client, ["Id"])).rejects.toThrowError(AppError);
});
