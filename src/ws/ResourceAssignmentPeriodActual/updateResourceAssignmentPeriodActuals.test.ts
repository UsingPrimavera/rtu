import { returnP6Client } from "../../returnP6Client.js";
import { updateResourceAssignmentPeriodActuals } from "./updateResourceAssignmentPeriodActuals.js";

//test project name: GIS Interface Project

test("update Resource Assignment", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const response = await updateResourceAssignmentPeriodActuals(p6Client, [
    { ResourceAssignmentObjectId: 63752, FinancialPeriodObjectId: 150 }
  ]);
  expect(response).toBeTrue();
});

test("update Resource Assignment with invalid ObjectId", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  await expect(
    updateResourceAssignmentPeriodActuals(p6Client, [
      { ResourceAssignmentObjectId: 147036, FinancialPeriodObjectId: 1234 }
    ])
  ).rejects.toThrow();
});
