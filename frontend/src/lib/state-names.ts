const STATE_NAMES_ES: Record<string, string> = {
  CA: "California",
  DC: "Distrito de Columbia",
  HI: "Hawái",
  LA: "Luisiana",
  MI: "Míchigan",
  MS: "Misisipi",
  MO: "Misuri",
  NH: "Nuevo Hampshire",
  NJ: "Nueva Jersey",
  NM: "Nuevo México",
  NY: "Nueva York",
  NC: "Carolina del Norte",
  ND: "Dakota del Norte",
  PA: "Pensilvania",
  SC: "Carolina del Sur",
  SD: "Dakota del Sur",
  WV: "Virginia Occidental",
  PR: "Puerto Rico",
  GU: "Guam",
  VI: "Islas Vírgenes de EE. UU.",
  AS: "Samoa Americana",
  MP: "Islas Marianas del Norte",
};

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function getSpanishStateName(code?: string | null): string | null {
  if (!code) return null;
  return STATE_NAMES_ES[code.trim().toUpperCase()] ?? null;
}

export function matchesStateQuery(state: { code: string; name: string }, query: string): boolean {
  const q = stripAccents(query.trim());
  if (!q) return true;
  const esName = STATE_NAMES_ES[state.code.toUpperCase()] ?? state.name;
  return (
    stripAccents(state.name).includes(q) ||
    stripAccents(esName).includes(q) ||
    state.code.toLowerCase().includes(q)
  );
}
