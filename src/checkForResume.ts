import inquirer from "inquirer";
import { Low } from "lowdb";
import { Data } from "./types/types.js";

export async function checkForResume(db: Low<Data>): Promise<"resume" | "abort" | "none"> {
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
