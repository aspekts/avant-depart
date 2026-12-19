function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Wording in a note that says the fault is not (or not surely) fixed. Shared by server and browser. */
const CONTRADICTION_PATTERNS: readonly [RegExp, string][] = [
  [/toujours/, "« toujours »"],
  [/a revoir|a recontroler|a surveiller/, "« à revoir »"],
  [/revisite|repasser|nouveau passage/, "« revisite »"],
  [/a commander|non dispo|pas la piece|en attente/, "pièce non posée"],
  [/provisoire|intermittent|depannage temporaire/, "réparation provisoire"],
];

export function findContradictions(text: string): string[] {
  const folded = fold(text);
  return CONTRADICTION_PATTERNS.filter(([re]) => re.test(folded)).map(([, label]) => label);
}
