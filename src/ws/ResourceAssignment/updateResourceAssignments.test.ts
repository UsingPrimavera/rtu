import { AppError } from "../../AppError.js";
import { returnP6Client } from "../../returnP6Client.js";
import { updateResourceAssignments } from "./updateResourceAssignments.js";

test.skip("update Resource Assignment", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  const response = await updateResourceAssignments(p6Client, [{ ObjectId: 147036 }]);
  expect(response).toBeTrue();
});

test("update Resource Assignment with invalid ObjectId", async () => {
  const p6Client = await returnP6Client(`${process.cwd()}/settings.yaml`);
  await expect(updateResourceAssignments(p6Client, [{ ObjectId: 999999 }])).rejects.toThrow(
    AppError
  );
});
