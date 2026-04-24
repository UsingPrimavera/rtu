export interface ResourceAssignmentPeriodActual {
  ActivityObjectId?: number;
  ActualCost?: number;
  ActualUnits?: number;
  CreateDate?: string;
  CreateUser?: string;
  FinancialPeriodObjectId: number;
  IsBaseline?: boolean;
  IsTemplate?: boolean;
  LastUpdateDate?: string;
  LastUpdateUser?: string;
  ProjectObjectId?: number;
  ResourceAssignmentObjectId: number;
  ResourceType?: "Labor" | "Nonlabor" | "Material";
  WBSObjectId?: number;
}

export interface ObjectId {
  FinancialPeriodObjectId: number;
  ResourceAssignmentObjectId: number;
}
