import type { ContinuiteState } from "./continuite-engine";

export type Pose = "review" | "inventory" | "route" | "access" | "awaiting-release"
  | "offered" | "confirmed" | "withdrawn" | "incident";

type Destination = "terrain" | "client" | "set_arrival_feasible" | "confirm_access" | "release_0045";

export interface Decision {
  pose: Pose;
  owner: string;
  question: string;
  label: string;
  next: Destination;
}

// Presentation only. This selector never authorizes a booking or sends a request.
export function decisionFor(s: ContinuiteState, locale: "fr" | "en"): Decision {
  const en = locale === "en";
  const planner = en ? "Planning" : "Planification";
  const field = en ? "Émilie Breton · Field" : "Émilie Breton · Terrain";
  const client = en ? "Sushi Kumo · Customer" : "Sushi Kumo · Client";
  const status = s.tuesdayOfferStatus;
  const view = en ? "View appointment" : "Voir le rendez-vous";
  if (status === "incident_dispatch_required") return {
    pose: "incident", owner: planner, next: "client", label: view,
    question: en ? "Tuesday is still booked. Contact Sushi Kumo to resolve the incident." :
      "Mardi reste réservé. Contactez Sushi Kumo pour résoudre l’incident.",
  };
  if (status === "confirmed") return {
    pose: "confirmed", owner: client, next: "client", label: view,
    question: en ? "The customer accepted Tuesday. Saturday has been released." :
      "Le client a accepté mardi. Le créneau de samedi est libéré.",
  };
  if (status === "offered") return {
    pose: "offered", owner: client, next: "client",
    label: en ? "Review the offer" : "Voir la proposition",
    question: en ? "Only the customer can replace Saturday with Tuesday." :
      "Seul le client peut remplacer samedi par mardi.",
  };
  const withdrawn = status === "invalidated";
  const recurring = s.source0045Status === "recurrence_keep";
  if (recurring || s.source0045Status === "review_and_keep") return {
    pose: recurring ? "withdrawn" : "review", owner: field, next: "terrain",
    label: en ? "Check the Collectivia return visit" : "Vérifier le retour Collectivia",
    question: recurring
      ? en ? "The fault returned. Keep the Collectivia visit until a new check." : "La panne est revenue. Maintenez Collectivia jusqu’au prochain contrôle."
      : en ? "Is a return visit to Collectivia Paris-15e still needed?" : "Faut-il encore retourner chez Collectivia Paris‑15e ?",
  };
  if (s.partStatus !== "confirmed_in_van") return {
    pose: s.partStatus === "missing_removed" ? "withdrawn" : "inventory", owner: field, next: "terrain",
    label: en ? "Check the part" : "Vérifier la pièce",
    question: s.partStatus === "missing_removed"
      ? en ? "The part is missing. Check again only once it is in the van." : "Pièce absente. Refaites le contrôle dès qu’elle est dans le véhicule."
      : en ? "Is the required part physically in the van?" : "La pièce est-elle bien dans le véhicule ?",
  };
  if (!s.arrivalFeasible) return {
    pose: withdrawn ? "withdrawn" : "route", owner: planner, next: "set_arrival_feasible",
    label: en ? "Confirm travel time" : "Valider le trajet",
    question: en ? "Can Émilie reach Nanterre for Tuesday’s 13:30–15:30 visit?" : "Émilie peut-elle arriver à Nanterre mardi entre 13h30 et 15h30 ?",
  };
  if (!s.accessConfirmed) return {
    pose: withdrawn ? "withdrawn" : "access", owner: planner, next: "confirm_access",
    label: en ? "Confirm site access" : "Confirmer l’accès",
    question: en ? "Has Sushi Kumo confirmed kitchen access for Tuesday’s slot?" : "Sushi Kumo confirme-t-il l’accès à la cuisine sur ce créneau mardi ?",
  };
  return {
    pose: "awaiting-release", owner: planner, next: "release_0045",
    label: en ? "Release Tuesday’s slot" : "Libérer le créneau de mardi",
    question: en ? "Release the Collectivia visit to offer Tuesday? Saturday stays booked." :
      "Libérer le retour Collectivia pour proposer mardi ? Samedi reste réservé.",
  };
}
