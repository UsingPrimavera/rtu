import { isExitPromptError, isInteractive } from "./isInteractive.js";

const saved = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
afterEach(() => {
  process.stdin.isTTY = saved.stdin;
  process.stdout.isTTY = saved.stdout;
});

function setTTY(stdin: boolean | undefined, stdout: boolean | undefined) {
  process.stdin.isTTY = stdin as true;
  process.stdout.isTTY = stdout as true;
}

test("a person is present only when both input and output are interactive consoles", () => {
  setTTY(true, true);
  expect(isInteractive()).toBe(true);
});

test.each([
  [false, true],
  [true, false],
  [undefined, true],
  [true, undefined],
  [undefined, undefined]
])("stdin isTTY %p and stdout isTTY %p means nobody is present", (stdin, stdout) => {
  setTTY(stdin, stdout);
  expect(isInteractive()).toBe(false);
});

test("isExitPromptError recognises inquirer's Ctrl+C error by its name", () => {
  const ctrlC = Object.assign(new Error("User force closed the prompt with SIGINT"), { name: "ExitPromptError" });
  expect(isExitPromptError(ctrlC)).toBe(true);
  expect(isExitPromptError(new Error("other"))).toBe(false);
  expect(isExitPromptError(undefined)).toBe(false);
});
