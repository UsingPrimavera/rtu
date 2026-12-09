export type Data = {
  projects: DataProject[];
};

export type DryRunProjectReport = {
  projectObjectId: number;
  projectId: string;
  projectName: string;
  isBaseline: boolean;
  assignmentCount: number;
  periodActualsCount: number;
  warnings: string[];
  error?: string;
};

/** One old-to-new resource ObjectId pair. */
export type ResourceMapEntry = { ObjectId: number; newObjectId: number };

export type SagaStage =
  | "CURVES_SAVED"
  | "PERIOD_ACTUALS_DELETED"
  | "TEMP_UDFS_CREATED"
  | "ACTUALS_ZEROED"
  | "NEW_RESOURCE_APPLIED";

export type DataProject = {
  ProjectId: number;
  ProjectStringId: string;
  ProjectName: string;
  IsBaseline: boolean;
  Stage: SagaStage;
  StageTimestamp: string;
  ResourceAssignments: { ObjectId: number; ActualCurve: string | undefined }[];
  /**
   * Old-to-new resource ObjectId pairs this project started with, saved at CURVES_SAVED.
   * A resume uses these instead of the current mapping. Missing in entries written by older versions.
   */
  ResourceMap?: ResourceMapEntry[];
};
