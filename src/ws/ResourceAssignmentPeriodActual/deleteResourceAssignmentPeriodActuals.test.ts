import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { deleteResourceAssignmentPeriodActuals } from "./deleteResourceAssignmentPeriodActuals.js";
// returns true regardless of if the financial period or resource assignment object IDs exist
test("delete Resource Assignments with valid objects", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const response = await deleteResourceAssignmentPeriodActuals(p6Client, [
    { FinancialPeriodObjectId: 999, ResourceAssignmentObjectId: 1234 }
  ]);
  expect(response).toBeTrue();
});

test("Invalid user credentials", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/tests/settings-invalid.yaml`);
  await expect(
    deleteResourceAssignmentPeriodActuals(p6Client, [
      { FinancialPeriodObjectId: 999, ResourceAssignmentObjectId: 1234 }
    ])
  ).rejects.toThrowError(AppError);
});
