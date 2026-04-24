import { jest } from "@jest/globals";
import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readResourceAssignmentPeriodActuals } from "./readResourceAssignmentPeriodActuals.js";
jest.setTimeout(60000);
test("get Resource Assignments for project", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignmentPeriodActuals(
    p6Client,
    ["ActivityObjectId"],
    "ResourceType = 'Labor'"
  );
  expect(objects).toBeArray();
  objects.forEach((value) =>
    expect(value).toContainKeys([
      "ActivityObjectId",
      "FinancialPeriodObjectId",
      "ResourceAssignmentObjectId"
    ])
  );
});

test("get Resource Assignments with all filtered out", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignmentPeriodActuals(
    p6Client,
    ["ActivityObjectId"],
    "ResourceType = 'does not exist'"
  );
  expect(objects).toBeArray();
  expect(objects).toEqual([]);
});
//skipping due to very large response
test.skip("get Resource Assignments no filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignmentPeriodActuals(p6Client, ["ActivityObjectId"]);
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ActivityObjectId"]));
});

test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(
    readResourceAssignmentPeriodActuals(p6Client, ["ActivityObjectId"])
  ).rejects.toThrowError(AppError);
});
