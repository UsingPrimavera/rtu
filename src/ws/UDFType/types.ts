//#endregion
//#region UDFTypes
interface UDFTypeUpdatable {
  DataType?:
    | "Text"
    | "Start Date"
    | "Finish Date"
    | "Cost"
    | "Double"
    | "Integer"
    | "Indicator"
    | "Code";
  IsSecureCode?: boolean;
  ObjectId: number;
  SubjectArea?:
    | "Activity"
    | "Activity Expense"
    | "Activity Step"
    | "Project"
    | "Project Issue"
    | "Project Risk"
    | "Resource"
    | "Resource Assignment"
    | "WBS"
    | "Work Products and Documents"
    | "Activity Step Template Item"
    | "Lean Task";
  Title?: string;
}
interface UDFTypeReadOnly {
  CreateDate?: string;
  CreateUser?: string;
  Formula?: string;
  IsCalculated?: boolean;
  IsConditional?: boolean;
  LastUpdateDate?: string;
  LastUpdateUser?: string;
  SummaryMethod?: string;
}
export type UDFType = UDFTypeUpdatable & UDFTypeReadOnly;
export type UDFTypeField = keyof UDFType;
