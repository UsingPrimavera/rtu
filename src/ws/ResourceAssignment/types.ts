type IntegratedType = "ERP" | "Fusion" | "Gateway" | "PrimaveraCloudScope";

type ResourceType = "Labor" | "Nonlabor" | "Material";

interface UDF {
  TypeObjectId: number;
  TypeTitle?: string;
  CodeObjectId?: number;
  CostValue?: number;
  IntegerValue?: number;
  IndicatorValue?: number;
  DoubleValue?: number;
  TextValue?: string;
  StartDateValue?: string;
  FinishDateValue?: string;
}
interface ResourceAssignmentReadOnly {
  ActivityId?: string;
  ActivityName?: string;
  ActivityType?:
    | "Task Dependent"
    | "Resource Dependent"
    | "Level of Effort"
    | "Start Milestone"
    | "Finish Milestone"
    | "WBS Summary";
  ActualDuration?: number;
  AtCompletionDuration?: number;
  AutoComputeActuals?: boolean;
  CalendarName?: string;
  CalendarObjectId?: number;
  CostAccountId?: string;
  CostAccountName?: string;
  CreateDate?: string;
  CreateUser?: string;
  HasFutureBucketData?: boolean;
  IsActive?: boolean;
  IsBaseline?: boolean;
  IsOvertimeAllowed?: boolean;
  IsTemplate?: boolean;
  LastUpdateDate?: string;
  LastUpdateUser?: string;
  PendingActualOvertimeUnits?: number;
  PendingActualRegularUnits?: number;
  PriorActualOvertimeUnits?: number;
  PriorActualRegularUnits?: number;
  ProjectFlag?: string;
  ProjectId?: string;
  ProjectName?: string;
  ProjectObjectId?: number;
  ProjectProjectFlag?: string;
  RemainingLateFinishDate?: string;
  RemainingLateStartDate?: string;
  ResourceCalendarName?: string;
  ResourceCurveName?: string;
  ResourceId?: string;
  ResourceName?: string;
  RoleId?: string;
  RoleName?: string;
  StaffedRemainingCost?: number;
  StaffedRemainingUnits?: number;
  StatusCode?: "Planned" | "Active" | "Inactive" | "What-If" | "Requested" | "Template";
  UnreadCommentCount?: number;
  UnstaffedRemainingCost?: number;
  UnstaffedRemainingUnits?: number;
  WBSNamePath?: string;
  WBSObjectId?: number;
}

interface ResourceAssignmentUpdateable {
  ActivityActualFinish?: string;
  ActivityObjectId?: number;
  ActualCost?: number;
  ActualCurve?: string;
  ActualFinishDate?: string;
  ActualOvertimeCost?: number;
  ActualOvertimeUnits?: number;
  ActualRegularCost?: number;
  ActualRegularUnits?: number;
  ActualStartDate?: string;
  ActualThisPeriodCost?: number;
  ActualThisPeriodUnits?: number;
  ActualUnits?: number;
  AtCompletionCost?: number;
  AtCompletionUnits?: number;
  CBSCode?: string;
  CBSId?: number;
  CostAccountObjectId?: number;
  DrivingActivityDatesFlag?: boolean;
  FinancialPeriodTmplId?: number;
  FinishDate?: string;
  GUID?: string;
  IsActivityFlagged?: boolean;
  IsCostUnitsLinked?: boolean;
  IsPrimaryResource?: boolean;
  ObjectId: number;
  OvertimeFactor?: number;
  PendingPercentComplete?: number;
  PendingRemainingUnits?: number;
  PlannedCost?: number;
  PlannedCurve?: string;
  PlannedDuration?: number;
  PlannedFinishDate?: string;
  PlannedLag?: number;
  PlannedStartDate?: string;
  PlannedUnits?: number;
  PlannedUnitsPerTime?: number;
  PricePerUnit?: number;
  Proficiency?:
    | "1 - Master"
    | "2 - Expert"
    | "3 - Skilled"
    | "4 - Proficient"
    | "5 - Inexperienced";
  RateSource?: "Resource" | "Role" | "Override";
  RateType?:
    | "Price / Unit"
    | "Price / Unit 2"
    | "Price / Unit 3"
    | "Price / Unit 4"
    | "Price / Unit 5";
  RemainingCost?: number;
  RemainingCurve?: string;
  RemainingDuration?: number;
  RemainingFinishDate?: string;
  RemainingLag?: number;
  RemainingStartDate?: string;
  RemainingUnits?: number;
  RemainingUnitsPerTime?: number;
  ResourceCurveObjectId?: number;
  ResourceObjectId?: number;
  ResourceType?: "Labor" | "Nonlabor" | "Material";
  ReviewRequired?: boolean;
  RoleObjectId?: number;
  RoleShortName?: string;
  StartDate?: string;
  UnitsPercentComplete?: number;
  UDF?: UDF;
}
//[TODO] make it so either resourceObjectId or roleObjectId can be used.
export interface ResourceAssignmentCreate extends ResourceAssignmentUpdateable {
  ActivityObjectId: number;
  ResourceObjectId: number;
}

export interface ResourceAssignmentUpdate extends ResourceAssignmentUpdateable {
  ObjectId: number;
}
export type ResourceAssignment = ResourceAssignmentReadOnly & ResourceAssignmentUpdateable;
export type ResourceAssignmentField = keyof ResourceAssignment;
