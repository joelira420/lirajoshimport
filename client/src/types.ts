export type Trf = {
  trf: string;
  po: string;
  productCode: string;
  wipCode: string;
  productName: string;
  quantity: number;
  assembler: string;
  labelsGenerated: boolean;
  firstNumber: number | null;
  lastNumber: number | null;
  nextFirstNumber: number | null;
  
};
export type Role = "ftc_repair" | "clearing" | "packaging" | "supervisor" | "rmtc" | "assembler";

export type User = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword?: boolean;
};

export type ChecklistItem = { no: number; text: string };
export type ChecklistGroup = { title: string; items: ChecklistItem[] };
export type Checklist = {
  wipCode: string;
  name: string;
  version: number;
  groups: ChecklistGroup[];
};

export type Mark = "pass" | "fail";

export type VisitState = {
  visitId: number;
  station: "FTC" | "CLEARING" | "REPAIR" | "PACKAGING";
  // ...everything else in VisitState stays as it is, then add this as the last field:
  requireAllPass: boolean;
  lastFailure: LastFailure | null;
  unit: {
    po: string;
    productCode?: string;
    wipCode: string;
    number: number;
    trf: string;
    assembler: string;
    status: string;
    isFfsComponent?: boolean;
  };
  checklist: Checklist;
  results: Record<string, Mark>;
  next: { pass: string; fail: string };
};

export type ScanResponse = {
  action: "opened" | "ignored" | "review";
  state: VisitState;
};

export type FfsAssignmentInfo = {
  simNumber: number | null;
  slotKey: string;
  isSpare: boolean;
  poQty: number;
};

export type SubmitResponse = {
  action: "sent";
  outcome: Mark;
  sentTo: string;
  unitCode: string;
  ffsAssignment?: FfsAssignmentInfo | null;
};

export type LastFailure = {
  station: "FTC" | "CLEARING" | "REPAIR" | "PACKAGING";
  username: string | null;
  at: string;
  comment: string | null;
  items: { group: string | null; text: string }[];
};

