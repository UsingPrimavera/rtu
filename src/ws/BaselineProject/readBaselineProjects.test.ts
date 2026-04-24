import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readBaselineProjects } from "./readBaselineProjects.js";

test("get Baseline Projects with filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readBaselineProjects(p6Client, ["ObjectId"], "Status = 'Active'");
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ObjectId"]));
});

test("get Baseline Projects with all filtered out", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readBaselineProjects(p6Client, ["ObjectId"], "Id = 'does not exist'");
  expect(objects).toBeArray();
  expect(objects).toEqual([]);
});

test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(readBaselineProjects(p6Client, ["ObjectId"])).rejects.toThrowError(AppError);
});
