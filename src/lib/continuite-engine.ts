import evidence from "../data/continuite-evidence.json";

export type Source0045Status = "review_and_keep" | "recurrence_keep" | "released";
export type PartStockStatus = "unconfirmed" | "confirmed_in_van" | "missing_removed";
export type TuesdayOfferStatus =
  | "unavailable"
  | "offered"
  | "confirmed"
  | "invalidated";
export type SaturdayStatus = "preserved" | "replaced_by_confirmed_tuesday";

export type ContinuiteAction =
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
    | "RECURRENCE_BLOCKS_RELEASE"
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
    tuesdayOfferStatus: "unavailable",
    saturdayStatus: "preserved",
    lastActor: "systeme",
    lastNoteFr:
      "Samedi 5 décembre (15h30–17h30) est maintenu. Pour proposer mardi, le dispatch doit libérer PLAN-2026-0045 et valider le trajet. Émilie Breton doit confirmer la présence de REGUL-VUL-107 dans son camion.",
    updatedAt: new Date().toISOString(),
  };
}

export function evaluateEligibility(state: ContinuiteState): OfferEligibility {
  const reasons: string[] = [];

  if (state.source0045Status === "recurrence_keep") {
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
    case "release_0045":
      if (current.source0045Status === "recurrence_keep") {
        return refuse("RECURRENCE_BLOCKS_RELEASE",
          "Récidive sur PLAN-2026-0045. Émilie Breton reste engagée et le rendez-vous de samedi est maintenu.");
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
    case "accept_tuesday_offer": {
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

  const eligibility = evaluateEligibility(next);
  const saturday = "Le rendez-vous du samedi 5 décembre (15h30–17h30) est maintenu.";
  if (!eligibility.canOfferTuesday) {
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
