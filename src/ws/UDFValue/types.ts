export type ObjectId = {
  UDFTypeObjectId: number | string;
  ForeignObjectId: number | string;
};

interface UDFValueReadOnly {
  CodeValue?: string;
  ConditionalIndicator?: string;
  CreateDate?: string;
  CreateUser?: string;
  Description?: string;
  IsBaseline?: string;
  IsTemplate?: string;
  IsUDFTypeCalculated?: string;
  IsUDFTypeConditional?: string;
  LastUpdateDate?: string;
  LastUpdateUser?: string;
  ProjectObjectId?: string;
  UDFTypeDataType?: string;
  UDFTypeSubjectArea?: string;
  UDFTypeTitle?: string;
}

export interface UDFValueUpdatable {
  readonly Cost?: string | number;
  readonly Double?: number;
  readonly FinishDate?: string;
  readonly ForeignObjectId: number;
  readonly Indicator?: string;
  readonly Integer?: string | number;
  readonly StartDate?: string;
  readonly Text?: string;
  readonly UDFCodeObjectId?: number;
  readonly UDFTypeObjectId: number;
}

export type UDFValue = UDFValueUpdatable & UDFValueReadOnly;
export type UDFValueField = keyof UDFValue;
