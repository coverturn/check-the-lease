import { getStateByCode } from "@/lib/states";
import type { ScanIntake, ScanResult } from "@/lib/api";

export const SAMPLE_LEASE_EXCERPT =
  "RESIDENTIAL LEASE. Unit 4B, 1247 Vine Street, Los Angeles, CA 90028. " +
  "1. TERM: 12 months from March 1, 2026 to February 28, 2027. " +
  "2. RENT: $3,200 each month due on the first day. " +
  "3. DEPOSIT: Tenant pays $9,600 (three months' rent) as a deposit. " +
  "4. ENTRY: Tenant gives up the right to notice. Landlord may enter at any time. " +
  "5. LOCKOUT: If rent is 5 days late, Landlord may change the locks without going to court. " +
  "6. LATE FEE: Late rent adds a fee set by Landlord alone.";

export function buildMockScanResult(intake: ScanIntake, id = "demo"): ScanResult {
  const stateCode = (intake.state || "CA").toUpperCase();
  const stateData = getStateByCode(stateCode);
  const stateName = stateData?.name ?? "California";
  const isEs = intake.language === "es";

  const firstRule = stateData?.rights[0];
  const secondRule = stateData?.rights[1];
  const thirdRule = stateData?.rights[2];
  const fourthRule = stateData?.rights[3];

  const isCA = stateCode === "CA";

  const potential_issues = isCA
    ? [
        {
          id: "flag-1",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: ["us-lease.CA.006"],
          verification_status: "corrected" as const,
          title: isEs
            ? "El depósito es demasiado alto."
            : "Your deposit is higher than the cap.",
          explanation: isEs
            ? "En California, casi todos los dueños solo pueden cobrar un mes de renta. Este contrato pide $9,600, que son tres meses."
            : "In California, most landlords can ask for at most one month's rent. This lease asks for $9,600, which is three months.",
          citation: "Cal. Civ. Code § 1950.5",
          original_quote: "Tenant pays $9,600 (three months' rent) as a deposit.",
          matched_phrase: "$9,600 (three months' rent)",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: ["us-lease.CA.010"],
          verification_status: "verified" as const,
          title: isEs
            ? "El dueño no puede cambiar las cerraduras."
            : "Your landlord cannot lock you out.",
          explanation: isEs
            ? "En California, un dueño debe ir a la corte antes de sacarte. Cambiar las cerraduras sin orden de la corte va contra la ley."
            : "In California, a landlord must go to court first. Changing the locks on you breaks state law.",
          citation: "Cal. Civ. Code § 789.3",
          original_quote:
            "If rent is 5 days late, Landlord may change the locks without going to court.",
          matched_phrase: "change the locks without going to court",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "high" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.002"],
          verification_status: "verified" as const,
          title: isEs
            ? "El dueño debe avisar antes de entrar."
            : "Your landlord must warn you before coming in.",
          explanation: isEs
            ? "California pide 24 horas de aviso por escrito cuando no es emergencia. Esta parte intenta quitarte ese derecho."
            : "California law says you get 24 hours of written notice when it is not an urgent fix. This line tries to take that away.",
          citation: "Cal. Civ. Code § 1954",
          original_quote:
            "Tenant gives up the right to notice. Landlord may enter at any time.",
          matched_phrase: "gives up the right to notice",
        },
        {
          id: "flag-4",
          severity: "low" as const,
          confidence: "medium" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.007"],
          verification_status: "unverified" as const,
          title: isEs
            ? "No dice cuánto cuesta el cargo por mora."
            : "The late fee amount is blank.",
          explanation: isEs
            ? "Un cargo por pago tarde debe ser claro y justo. Dejarlo abierto puede causar cobros sorpresa."
            : "A late fee must be fair and clear. Leaving the price up to the landlord alone is vague.",
          citation: "Cal. Civ. Code § 1671",
          original_quote: "Late rent adds a fee set by Landlord alone.",
          matched_phrase: "set by Landlord alone",
        },
      ]
    : [
        {
          id: "flag-1",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.001`],
          verification_status: "unverified" as const,
          title: isEs
            ? `Revisa el depósito bajo la ley de ${stateName}.`
            : `Your deposit may break ${stateName} rules.`,
          explanation: firstRule?.plain?.[intake.language] ?? firstRule?.text ?? `Check deposit limits in ${stateName}.`,
          citation: firstRule?.citation,
          original_quote: "Tenant pays $9,600 (three months' rent) as a deposit.",
          matched_phrase: "$9,600 (three months' rent)",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.002`],
          verification_status: "unverified" as const,
          title: isEs
            ? `El dueño no puede cambiar las cerraduras en ${stateName}.`
            : `Lockout wording clashes with ${stateName} law.`,
          explanation: secondRule?.plain?.[intake.language] ?? secondRule?.text ?? `Landlords must use court steps in ${stateName}.`,
          citation: secondRule?.citation,
          original_quote:
            "If rent is 5 days late, Landlord may change the locks without going to court.",
          matched_phrase: "change the locks without going to court",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "high" as const,
          escalated: false,
          rule_ids: [`us-lease.${stateCode}.003`],
          verification_status: "unverified" as const,
          title: isEs
            ? `Revisa el aviso de entrada en ${stateName}.`
            : `Entry notice is missing under ${stateName} rules.`,
          explanation: thirdRule?.plain?.[intake.language] ?? thirdRule?.text ?? `Check entry notice rules in ${stateName}.`,
          citation: thirdRule?.citation,
          original_quote:
            "Tenant gives up the right to notice. Landlord may enter at any time.",
          matched_phrase: "gives up the right to notice",
        },
        ...(fourthRule
          ? [
              {
                id: "flag-4",
                severity: "low" as const,
                confidence: "medium" as const,
                escalated: false,
                rule_ids: [`us-lease.${stateCode}.004`],
                verification_status: "unverified" as const,
                title: isEs
                  ? `El cargo por mora no está claro.`
                  : `The late fee wording is vague.`,
                explanation: fourthRule.plain?.[intake.language] ?? fourthRule.text,
                citation: fourthRule.citation,
                original_quote: "Late rent adds a fee set by Landlord alone.",
                matched_phrase: "set by Landlord alone",
              },
            ]
          : []),
      ];

  const missing_protections = {
    renter: [
      {
        title: isEs ? "Fecha para devolver tu depósito" : "When you get your deposit back",
        explanation: isEs
          ? "El contrato no dice en cuántos días te devuelven tu dinero al salir."
          : "The lease does not say how many days the landlord has to return your deposit.",
        helps: "renter" as const,
      },
      {
        title: isEs ? "Cómo pedir arreglos" : "How to ask for repairs",
        explanation: isEs
          ? "No dice dónde escribir ni qué tan rápido arreglarán algo roto."
          : "It does not say where to report a broken item or how fast it gets fixed.",
        helps: "both" as const,
      },
      {
        title: isEs ? "Lista del estado al entrar" : "Move-in check list",
        explanation: isEs
          ? "Anotar daños al inicio te protege cuando pides tu depósito al final."
          : "Writing down old wear on day one helps protect your deposit later.",
        helps: "both" as const,
      },
    ],
    landlord: [
      {
        title: isEs ? "Correo para pedir arreglos" : "One place for repair notes",
        explanation: isEs
          ? "Un correo claro evita mensajes perdidos y guarda pruebas."
          : "Naming one email or portal keeps a clear record for both sides.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Monto fijo por pago tarde" : "Clear late fee amount",
        explanation: isEs
          ? "Poner una suma fija evita peleas luego."
          : "Writing a clear dollar fee prevents fights later.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Cómo entregar la casa al salir" : "Move-out guide",
        explanation: isEs
          ? "Aclarar qué es desgaste normal reduce disputas."
          : "Saying what normal wear means helps avoid deposit fights.",
        helps: "both" as const,
      },
    ],
  };

  const questions = isEs
    ? [
        "¿Puede bajar el depósito para cumplir con la ley?",
        "¿Puede quitar la parte sobre cambiar las cerraduras?",
        "¿Cuánto aviso me dará antes de entrar a la casa?",
        "¿Cuánto cuesta exactamente el cargo por pago tarde?",
        "¿Dónde envío un mensaje si algo se rompe?",
      ]
    : [
        "Can you lower the deposit to match state law?",
        "Can you take out the lockout line?",
        "How much notice will you give before coming in?",
        "What is the exact dollar fee for late rent?",
        "Where should I write if something breaks?",
      ];

  const parent_considerations = intake.isParent
    ? [
        {
          title: isEs ? "Pintura con plomo y niños" : "Lead paint and family rules",
          explanation: isEs
            ? "Si la casa es de antes de 1978, el dueño debe dar un aviso de plomo."
            : "If the home was built before 1978, you should get a lead paint sheet.",
        },
      ]
    : undefined;

  const escalated = potential_issues.some((i) => i.escalated);
  const relevantProtsCount =
    intake.perspective === "landlord"
      ? missing_protections.landlord.length
      : [
          ...missing_protections.renter,
          ...missing_protections.landlord.filter(
            (p) => p.helps === "both" && !missing_protections.renter.some((r) => r.title === p.title),
          ),
        ].length;

  const summary = isEs
    ? `Encontramos ${potential_issues.length} cosas para revisar en este contrato de ${stateName}.`
    : `We found ${potential_issues.length} things to look at in this ${stateName} lease.`;

  const rule_ids = potential_issues.flatMap((i) => i.rule_ids);
  const rule_verifications: Record<string, "verified" | "unverified" | "corrected" | "superseded"> = {};
  for (const issue of potential_issues) {
    for (const rid of issue.rule_ids) {
      rule_verifications[rid] = issue.verification_status ?? "unverified";
    }
  }

  return {
    id,
    state: stateCode,
    mode: "mock",
    summary,
    confidence: "high",
    escalated,
    rule_ids,
    rule_verifications,
    scan_warnings: [],
    key_terms: [
      { label: isEs ? "RENTA" : "RENT", value: "$3,200/mo", original_quote: "$3,200 each month" },
      { label: isEs ? "DEPÓSITO" : "DEPOSIT", value: "$9,600", original_quote: "$9,600 (three months' rent)" },
      { label: isEs ? "PLAZO" : "LENGTH", value: isEs ? "12 meses" : "12 months", original_quote: "12 months" },
      { label: isEs ? "ENTRADA" : "ENTRY", value: isEs ? "Sin aviso" : "No notice", original_quote: "Landlord may enter at any time." },
      { label: isEs ? "MORA" : "LATE FEE", value: isEs ? "Sin monto" : "Not set", original_quote: "fee set by Landlord alone" },
      { label: isEs ? "ESTADO" : "STATE", value: stateName },
    ],
    potential_issues,
    missing_protections,
    parent_considerations,
    questions,
    stats: {
      potential_issues: potential_issues.length,
      missing_protections: relevantProtsCount,
      questions: questions.length,
    },
    lease_excerpt: SAMPLE_LEASE_EXCERPT,
  };
}
