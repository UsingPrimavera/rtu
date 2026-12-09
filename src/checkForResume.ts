import inquirer from "inquirer";
import { Low } from "lowdb";
import { isInteractive } from "./isInteractive.js";
import { Data } from "./types/types.js";

export type ResumeChoice = "resume" | "abort" | "none" | "unattended-stop";

export async function checkForResume(
  db: Low<Data>,
  logger: { error: (entry: { label: string; message: string }) => unknown }
): Promise<ResumeChoice> {
  const inProgress = db.data!.projects;
  if (inProgress.length === 0) {
    return "none";
  }

  const projectList = inProgress
    .map(
      (entry) =>
        `  ${entry.ProjectStringId} — ${entry.ProjectName}${entry.IsBaseline ? " (baseline)" : ""} — last stage: ${entry.Stage}`
    )
    .join("\n");

  // Nobody is there to choose Resume or Abort, so stop without changing anything (R16).
  if (!isInteractive()) {
    logger.error({
      label: "checkForResume",
      message:
        `An earlier run did not finish these projects:\n${projectList}\n\n` +
        "P6 is already partly changed by that earlier run. Nothing was changed by this run. " +
        "These projects must be resumed by hand: run RTU from a console and choose Resume."
    });
    return "unattended-stop";
  }

  const answer = await inquirer.prompt([
    {
      type: "list",
      name: "choice",
      message: `The following projects were in-progress from a prior run:\n${projectList}\n\nHow would you like to proceed?`,
      choices: [
        { name: "Resume — re-run in-progress projects", value: "resume" },
        { name: "Abort — exit without making any changes", value: "abort" }
      ]
    }
  ]);

  return answer.choice as "resume" | "abort";
}
