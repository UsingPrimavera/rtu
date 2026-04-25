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
};
