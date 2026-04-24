type IntegratedType = "ERP" | "Fusion" | "Gateway" | "PrimaveraCloudScope";

type ResourceType = "Labor" | "Nonlabor" | "Material";

interface ResourceReadOnly {
  readonly CalendarName?: string;
  readonly CreateDate?: string;
  readonly CreateUser?: string;
  readonly CurrencyId?: string;
  readonly CurrencyName?: string;
  readonly EffectiveDate?: string;
  readonly LastUpdateDate?: string;
  readonly LastUpdateUser?: string;
  readonly LocationName?: string;
  readonly MaxUnitsPerTime?: number;
  readonly PricePerUnit?: number;
  readonly PrimaryRoleId?: string;
  readonly PrimaryRoleName?: string;
  readonly TimesheetApprovalManager?: string;
  readonly UnitOfMeasureAbbreviation?: string;
  readonly UnitOfMeasureName?: string;
  readonly UseTimesheets?: boolean;
  readonly UserName?: string;
}

interface ResourceUpdateable {
  AutoComputeActuals?: boolean;
  CalculateCostFromUnits?: boolean;
  CalendarObjectId?: number;
  CurrencyObjectId?: number;
  DefaultUnitsPerTime?: number;
  EmailAddress?: string;
  EmployeeId?: string;
  GUID?: string;
  Id?: string;
  IntegratedType?: IntegratedType;
  IsActive?: boolean;
  IsOverTimeAllowed?: boolean;
  LocationObjectId?: number;
  Name?: string;
  ObjectId?: number;
  OfficePhone?: string;
  OtherPhone?: string;
  OvertimeFactor?: number;
  ParentObjectId?: number;
  PrimaryRoleObjectId?: number;
  ResourceNotes?: string;
  ResourceType?: ResourceType;
  SequenceNumber?: number;
  ShiftObjectId?: number;
  TimesheetApprovalManagerObjectId?: number;
  Title?: string;
  UnitOfMeasureObjectId?: number;
  UserObjectId?: number;
}
export interface ResourceCreate extends ResourceUpdateable {
  Id: string;
  Name: string;
}

export interface ResourceUpdate extends ResourceUpdateable {
  ObjectId: number;
}
export type Resource = ResourceReadOnly & ResourceUpdateable;
export type ResourceField = keyof Resource;
