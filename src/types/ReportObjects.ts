interface Value {
    _text: any;
}
interface PossibleValue {
    _text?: any;
}
export interface InvalidUnifierProject {
    UNIFIER_PROJECT_OBJECT_ID: Value;
    UNIFIER_PROJECT_NAME: Value;
    UNIFIER_PROJECT_ID: Value;
    UNIFIER_LINKED_P6PROJECT?: UnifierLinkedP6Project[];
}

export interface ValidUnifierProject {
    UNIFIER_PROJECT_OBJECT_ID: Value;
    UNIFIER_PROJECT_NAME: Value;
    UNIFIER_PROJECT_ID: Value;
    UNIFIER_LINKED_P6PROJECT: UnifierLinkedP6Project;
}

interface UnifierLinkedP6Project {
    UNIFIER_P6_PROJECT_ID: Value;
    P6_PROJECT: {
        P6_PROJECT_ID: Value;
        P6_PROJECT_NAME: Value;
        P6_PROJECT_OBJECT_ID: Value;
    };
}

export type UnifierProject = InvalidUnifierProject | ValidUnifierProject;

export interface UnifierCBSNode {
    UNIFIER_CBS_CODE: Value;
    UNIFIER_CBS_NAME: Value;
    UNIFIER_CBS_PATH: Value;
    UNIFIER_IFS_NODE_SEQ_NO: Value;
    UNIFIER_PARENT_CBS_CODE: PossibleValue;
    UNIFIER_PARENT_CBS_NAME: PossibleValue;
    UNIFIER_PARENT_CBS_PATH: PossibleValue;
    UNIFIER_PARENT_IFS_NODE_SEQ_NO: PossibleValue;
    UNIFIER_IFS_NODE_TYPE: Value;
}

export interface P6WBSNode {

    IFS_SEQ_NO: Value;
    INT_WITH_UNIFIER: PossibleValue;
    IFS_PROJECT_STRUCTURE_LEVEL: Value;
    // P6_PARENT_WBS_CODE: Value;
    // P6_PARENT_WBS_NAME: Value;
    // P6_PARENT_WBS_OBJECT_ID: Value;
    P6_PROJECT_OBJECT_ID: Value;
    P6_WBS_CODE: Value;
    P6_WBS_NAME: Value;
    P6_WBS_OBJECT_ID: Value;
    P6_PARENT_IFS_SEQ_NO: PossibleValue;
    P6_PARENT_INT_WITH_UNIFIER: PossibleValue;
}

export interface P6WBS {
    P6_PROJECT_OBJECT_ID: string
    P6_PROJECT_ID: string
    P6_WBS: P6WBSNode[]
}