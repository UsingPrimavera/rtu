import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { readResourceAssignments } from "./readResourceAssignments.js";

test("get Resource Assignments for project", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignments(p6Client, ["ProjectId"], "ProjectId = 'RES3'");
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ProjectId"]));
});

test("get Resource Assignments with all filtered out", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignments(
    p6Client,
    ["ProjectId"],
    "ProjectId = 'does not exist'"
  );
  expect(objects).toBeArray();
  expect(objects).toEqual([]);
});
//skipping due to very large response
test.skip("get Resource Assignments no filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readResourceAssignments(p6Client, ["ProjectId"]);
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ProjectId"]));
});

test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(readResourceAssignments(p6Client, ["ProjectId"])).rejects.toThrowError(AppError);
});
