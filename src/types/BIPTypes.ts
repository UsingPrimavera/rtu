type dataType = "Boolean" | "Date" | "Float" | "Integer" | "String";
type UIType = "Date" | "Hidden" | "Menu" | "Search" | "Text";
export interface ParamNameValue {
    UIType?: UIType;
    dataType?: dataType;
    dateFormatString?: string;
    dateFrom?: string;
    dateTo?: string;
    defaultValue?: string;
    fieldSize?: string;
    label?: string;
    lovLabels?: string[];
    multiValuesAllowed?: boolean;
    name: string;
    refreshParamOnChange?: boolean;
    selectAll?: boolean;
    templateParam?: boolean;
    useNullForAll?: boolean;
    values: string[];
}
