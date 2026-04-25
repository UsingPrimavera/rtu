import { AppError } from "./AppError.js";
import { readBaselineProjects } from "./ws/BaselineProject/readBaselineProjects.js";

export async function getBaselines(logger, p6Client, project) {
  try {
    logger.info({
      label: `${project.ProjectId}`,
      message: `reading Baselines`
    });
    const baselineProjects = await readBaselineProjects(
      p6Client,
      ["Id", "Name", "ObjectId"],
      `OriginalProjectObjectId = ${project.ProjectObjectId}`
    );
    logger.info({
      label: `${project.ProjectId} - baselineProjects`,
      message: `returned ${baselineProjects.length} values`
    });
    logger.debug({
      label: `${project.ProjectId} - baselineProjects`,
      message: JSON.stringify(baselineProjects)
    });
    return baselineProjects;
  } catch (error) {
    /*istanbul ignore next*/
    throw new AppError("getBaselines", `${error}`);
  }
}
