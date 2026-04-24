import { AppError } from "../../../AppError.js";
import { returnP6Client } from "../../../returnP6Client.js";
import { readProjectCodeAssignments } from "./readProjectCodeAssignments.js";
import { jest } from "@jest/globals";
jest.setTimeout(30000)
test("get Project Code Assignments with filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readProjectCodeAssignments(
    p6Client,
    ["ProjectObjectId"],
    "IsBaseline = 'false'"
  );
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ProjectObjectId"]));
});

test("get Project Code Assignments with filter where value is 01", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readProjectCodeAssignments(
    p6Client,
    ["ProjectObjectId"],
    `ProjectCodeTypeName = 'Transform' 
    AND ProjectCodeValue = '01'
    AND IsBaseline = 'N'`
  );
  expect(objects).toBeArray();
  console.log(objects);
  
  objects.forEach((value) => expect(value).toContainKeys(["ProjectObjectId"]));
});


test("get Project Code Assignments with all filtered out", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readProjectCodeAssignments(
    p6Client,
    ["ProjectObjectId"],
    "ProjectId = 'does not exist'"
  );
  expect(objects).toBeArray();
  expect(objects).toEqual([]);
});

//skipping due to very large response
test.skip("get Project Code Assignments no filter", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const objects = await readProjectCodeAssignments(p6Client, ["ProjectObjectId"]);
  expect(objects).toBeArray();
  objects.forEach((value) => expect(value).toContainKeys(["ProjectObjectId"]));
});

test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(readProjectCodeAssignments(p6Client, ["ProjectObjectId"])).rejects.toThrowError(
    AppError
  );
});



