import evidence from "../data/continuite-evidence.json";

export type Source0045Status = "review_and_keep" | "tech_confirmed_resolved" | "recurrence_keep" | "released";
export type PartStockStatus = "unconfirmed" | "confirmed_in_van" | "missing_removed";
export type TuesdayOfferStatus =
  | "unavailable"
  | "offered"
  | "confirmed"
  | "invalidated"
  | "incident_dispatch_required";
export type SaturdayStatus = "preserved" | "replaced_by_confirmed_tuesday";

export type ContinuiteAction =
  | "confirm_0045_resolved"
  | "confirm_access"
  | "revoke_access"
  | "release_0045"
  | "recurrence_0045"
  | "confirm_part_in_van"
  | "remove_part_from_van"
  | "set_arrival_feasible"
  | "set_arrival_infeasible"
  | "accept_tuesday_offer";

export interface ContinuiteState {
  sessionId: string;
  version: number;
  source0045Status: Source0045Status;
  partStatus: PartStockStatus;
  arrivalFeasible: boolean;
  accessConfirmed: boolean;
  tuesdayOfferStatus: TuesdayOfferStatus;
  saturdayStatus: SaturdayStatus;
  lastActor: "technicien" | "dispatch" | "client" | "systeme";
  lastNoteFr: string;
  updatedAt: string;
}

export interface OfferEligibility {
  canOfferTuesday: boolean;
  refusalReasonsFr: string[];
}

export interface ContinuiteTransitionResult {
  allowed: boolean;
  httpStatus: number;
  code:
    | "OK"
    | "TECH_CONFIRMATION_REQUIRED"
    | "INCIDENT_DISPATCH_REQUIRED"
    | "OFFER_UNAVAILABLE"
    | "DUPLICATE_RESERVATION"
    | "SLOT_COLLISION"
    | "INVALID_SOURCE"
    | "INVALID_ACTION";
  reasonFr: string;
  nextState: ContinuiteState;
  eligibility: OfferEligibility;
}

export function createInitialContinuiteState(sessionId: string): ContinuiteState {
  return {
    sessionId,
    version: 1,
    source0045Status: "review_and_keep",
    partStatus: "unconfirmed",
    arrivalFeasible: false,
    accessConfirmed: false,
    tuesdayOfferStatus: "unavailable",
    saturdayStatus: "preserved",
    lastActor: "systeme",
    lastNoteFr:
      "Samedi 5 décembre (15h30–17h30) est maintenu. Émilie Breton doit confirmer la résolution de PLAN-2026-0045 avant sa libération par le dispatch. Le trajet et l’accès doivent être validés. Émilie Breton doit confirmer la présence de REGUL-VUL-107 dans son camion.",
    updatedAt: new Date().toISOString(),
  };
}

const incidentFr = "Incident · dispatch requis. Le rendez-vous de mardi reste réservé.";

export function evaluateEligibility(state: ContinuiteState): OfferEligibility {
  const reasons: string[] = [];

  if (state.tuesdayOfferStatus === "incident_dispatch_required") {
    reasons.push(incidentFr);
  }
  if (state.source0045Status === "review_and_keep") {
    reasons.push("Émilie Breton doit confirmer la résolution de PLAN-2026-0045 avant sa libération par le dispatch.");
  } else if (state.source0045Status === "recurrence_keep") {
    reasons.push(
      "Récidive signalée sur PLAN-2026-0045 : Émilie Breton (E064) reste maintenue mardi 13h30–15h30.",
    );
  } else if (state.source0045Status !== "released") {
    reasons.push(
      "PLAN-2026-0045 doit d'abord être libéré explicitement par le dispatch pour libérer E064.",
    );
  }

  if (state.partStatus === "missing_removed") {
    reasons.push(
      "Pièce REGUL-VUL-107 absente ou retirée du camion E064 (stock dépôt Gennevilliers = 0, Vénissieux = 0) : proposition mardi refusée.",
    );
  } else if (state.partStatus !== "confirmed_in_van") {
    reasons.push(
      "Confirmation physique de REGUL-VUL-107 dans le camion E064 requise (stock théorique = 1 non suffisant).",
    );
  }

  if (state.arrivalFeasible !== true) {
    reasons.push(
      "Arrivée à Nanterre mardi entre 13h30 et 15h30 non validée.",
    );
  }

  if (state.accessConfirmed !== true) {
    reasons.push("Accès au site de Nanterre non confirmé.");
  }

  return {
    canOfferTuesday: reasons.length === 0,
    refusalReasonsFr: reasons,
  };
}

// Free text must never replace the decision or its safety conditions.
export function applyContinuiteAction(
  current: ContinuiteState,
  action: ContinuiteAction,
  _note?: string,
  sourcePlanifId = evidence.freeingReturn.planifId,
): ContinuiteTransitionResult {
  function refuse(
    code: Exclude<ContinuiteTransitionResult["code"], "OK">,
    reasonFr: string,
  ): ContinuiteTransitionResult {
    return {
      allowed: false,
      httpStatus: code === "INVALID_ACTION" ? 400 : 422,
      code,
      reasonFr,
      nextState: current,
      eligibility: evaluateEligibility(current),
    };
  }

  const guard = evidence.collisionGuard;
  if (sourcePlanifId === guard.planifId || sourcePlanifId === guard.overlapPlanifId) {
    return refuse("SLOT_COLLISION", guard.reasonFr);
  }
  if (sourcePlanifId !== evidence.freeingReturn.planifId) {
    return refuse("INVALID_SOURCE", "Seul le retour PLAN-2026-0045 peut libérer Émilie Breton.");
  }

  const next = {
    ...current,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
  };
  let update: string;
  switch (action) {
    case "confirm_0045_resolved":
      // A repeated confirmation must not undo an existing dispatch release.
      if (current.source0045Status !== "released") {
        next.source0045Status = "tech_confirmed_resolved";
      }
      next.lastActor = "technicien";
      update = "Émilie Breton confirme la résolution de PLAN-2026-0045.";
      break;
    case "release_0045":
      if (current.source0045Status !== "tech_confirmed_resolved") {
        return refuse("TECH_CONFIRMATION_REQUIRED",
          "La libération exige une confirmation de résolution de PLAN-2026-0045 par Émilie Breton.");
      }
      next.source0045Status = "released";
      next.lastActor = "dispatch";
      update = "Le dispatch a libéré PLAN-2026-0045.";
      break;
    case "recurrence_0045":
      next.source0045Status = "recurrence_keep";
      next.lastActor = "technicien";
      update = "Récidive sur PLAN-2026-0045. Émilie Breton reste engagée.";
      break;
    case "confirm_part_in_van":
      next.partStatus = "confirmed_in_van";
      next.lastActor = "technicien";
      update = "Émilie Breton confirme la présence de REGUL-VUL-107 dans son camion (E064).";
      break;
    case "remove_part_from_van":
      next.partStatus = "missing_removed";
      next.lastActor = "technicien";
      update = "La pièce REGUL-VUL-107 est absente du camion E064.";
      break;
    case "set_arrival_feasible":
      next.arrivalFeasible = true;
      next.lastActor = "dispatch";
      update = "Arrivée à Nanterre possible mardi entre 13h30 et 15h30.";
      break;
    case "set_arrival_infeasible":
      next.arrivalFeasible = false;
      next.lastActor = "dispatch";
      update = "Émilie Breton ne peut pas arriver à Nanterre mardi entre 13h30 et 15h30.";
      break;
    case "confirm_access":
    case "revoke_access":
      next.accessConfirmed = action === "confirm_access";
      next.lastActor = "dispatch";
      update = next.accessConfirmed ? "Accès au site confirmé." : "Accès au site non confirmé.";
      break;
    case "accept_tuesday_offer": {
      if (current.tuesdayOfferStatus === "incident_dispatch_required") {
        return refuse("INCIDENT_DISPATCH_REQUIRED", incidentFr);
      }
      if (current.tuesdayOfferStatus === "confirmed") {
        return refuse("DUPLICATE_RESERVATION", "Le créneau de mardi est déjà confirmé dans cette simulation.");
      }
      const eligibility = evaluateEligibility(current);
      if (!eligibility.canOfferTuesday || current.tuesdayOfferStatus !== "offered") {
        return refuse("OFFER_UNAVAILABLE",
          ["Réservation du mardi refusée.", ...eligibility.refusalReasonsFr, "Le rendez-vous de samedi est maintenu."].join(" "));
      }
      next.lastActor = "client";
      update = "Le client accepte la proposition.";
      break;
    }
    default:
      return refuse("INVALID_ACTION", "Action Continuité non reconnue.");
  }

  const reserved = current.tuesdayOfferStatus === "confirmed" ||
    current.tuesdayOfferStatus === "incident_dispatch_required";
  if (reserved && !evaluateEligibility(next).canOfferTuesday) {
    next.tuesdayOfferStatus = "incident_dispatch_required";
  }
  const eligibility = evaluateEligibility(next);
  const saturday = "Le rendez-vous du samedi 5 décembre (15h30–17h30) est maintenu.";
  if (next.tuesdayOfferStatus === "incident_dispatch_required") {
    next.saturdayStatus = "replaced_by_confirmed_tuesday";
    next.lastNoteFr = [incidentFr, update].join(" ");
  } else if (!eligibility.canOfferTuesday) {
    next.tuesdayOfferStatus = current.tuesdayOfferStatus === "unavailable" ? "unavailable" : "invalidated";
    next.saturdayStatus = "preserved";
    next.lastNoteFr = [update, "Mardi indisponible.", saturday].join(" ");
  } else if (action === "accept_tuesday_offer" || current.tuesdayOfferStatus === "confirmed") {
    next.tuesdayOfferStatus = "confirmed";
    next.saturdayStatus = "replaced_by_confirmed_tuesday";
    next.lastNoteFr = update + " Mardi 1er décembre (13h30–15h30) est confirmé dans la simulation. La réparation n’est pas garantie et le dossier historique reste inchangé.";
  } else {
    next.tuesdayOfferStatus = "offered";
    next.saturdayStatus = "preserved";
    next.lastNoteFr = [update, "Mardi 1er décembre (13h30–15h30) peut être proposé.", saturday].join(" ");
  }

  return {
    allowed: true,
    httpStatus: 200,
    code: "OK",
    reasonFr: next.lastNoteFr,
    nextState: next,
    eligibility,
  };
}
