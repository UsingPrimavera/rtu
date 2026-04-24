import { getSettings } from "./Settings.js";

test("invalid settings path", () => {
  expect(() => getSettings("invalid path")).toThrowError("ENOENT");
});

test("valid settings path", () => {
  expect(getSettings(`${process.cwd()}/settings.yaml`)).toBeObject();
  expect(getSettings(`${process.cwd()}/settings.yaml`)).toContainAllKeys(["P6", "Log", "Settings"]);
});

test("numbers parsed as strings", () => {
  
  expect(getSettings(`${process.cwd()}/tests/settings-test-res.yaml`)["P6"]["transformProjectCodeValue"]).toEqual("01")
});
