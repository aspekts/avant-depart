export type CaseStatus =
  | "keep"
  | "review_and_keep"
  | "release_proposed"
  | "released";

export type ActorRole = "technicien" | "dispatch" | "systeme";

export type DecisionAction =
  | "signal_recurrence"
  | "signal_uncertainty"
  | "propose_release"
  | "dispatcher_approve_release"
  | "dispatcher_keep";

export type SourceKind = "verified_brevane" | "synthetic_fixture";

export interface EvidenceRecord {
  caseId: string;
  sourceKind: SourceKind;
  sourceLabelFr: string;
  agence: string;
  datePrevue: string;
  creneauPrevu: string;
  clientRef: string;
  clientNom: string;
  equipementId: string;
  equipementType: string;
  equipementMarque: string;
  equipementModele: string;
  technicienId: string;
  technicienNom: string;
  priorite: string;
  pieceAttendue: string;
  pieceLibelle: string;
  interventionOrigine: string;
  origineDate: string;
  origineSymptome: string;
  subsequentResolvedId: string | null;
  subsequentResolvedDate: string | null;
  subsequentResolvedTech: string | null;
  subsequentInstalledParts: string[];
  subsequentNoteFr: string | null;
  overlapPlanifId: string | null;
  overlapClientNom: string | null;
  overlapCreneau: string | null;
  overlapPriorite: string | null;
  hasStrictProof: boolean;
  defaultStatus: CaseStatus;
  summaryFr: string;
}

export interface EvidenceBundle {
  generatedAt: string;
  sourceRepo: string;
  totalRevisites: number;
  strictReviewCandidates: number;
  disclaimerFr: string;
  cases: EvidenceRecord[];
}

export interface CaseState {
  sessionId: string;
  caseId: string;
  status: CaseStatus;
  version: number;
  hasStrictProof: boolean;
  lastActor: ActorRole;
  lastNote: string;
  updatedAt: string;
}

export interface DecisionEvent {
  eventId: string;
  sessionId: string;
  caseId: string;
  actor: ActorRole;
  action: DecisionAction | "seed";
  fromStatus: CaseStatus;
  toStatus: CaseStatus;
  expectedVersion: number;
  newVersion: number;
  note: string;
  createdAt: string;
}

export interface CaseWithEvidence {
  evidence: EvidenceRecord;
  state: CaseState;
}

export interface IntentSuggestion {
  suggestedAction: Exclude<DecisionAction, "dispatcher_approve_release" | "dispatcher_keep">;
  labelFr: string;
  rationaleFr: string;
  confidence: "haute" | "moyenne" | "faible";
  source: "rules" | "gpt-5.4-mini";
  authorizesWrite: false;
}
