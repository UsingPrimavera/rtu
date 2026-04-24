export type Data = {
  projects: DataProject[];
};

export type DataProject = {
  ProjectId: number;
  ResourceAssignments: { ObjectId: number; ActualCurve: string | undefined }[];
};
