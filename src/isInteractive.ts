/**
 * A person is present only when both the console's input and output are interactive (KTD4).
 * Every prompt checks this first, so a scheduled or piped run never waits for an answer.
 */
export function isInteractive(): boolean {
  return process.stdin.isTTY === true && process.stdout.isTTY === true;
}

/** Inquirer rejects with an error named "ExitPromptError" when someone presses Ctrl+C at a prompt. */
export function isExitPromptError(error: unknown): boolean {
  return error instanceof Error && error.name === "ExitPromptError";
}
