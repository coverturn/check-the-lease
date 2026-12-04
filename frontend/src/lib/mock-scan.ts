import { getStateByCode, getStateDisplayName } from "@/lib/states";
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
  const stateName = getStateDisplayName(stateCode, intake.language) || stateData?.name || "California";
  const isEs = intake.language === "es";

  const firstRule = stateData?.rights[0];
  const secondRule = stateData?.rights[1];
  const thirdRule = stateData?.rights[2];
  const fourthRule = stateData?.rights[3];

  const isCA = stateCode === "CA";
  const hasRealAudited = Boolean(stateData?.hasAuditedFile);

  const potential_issues = hasRealAudited
    ? (stateData?.rights ?? []).slice(0, 3).map((rule, idx) => ({
        id: `audited-${idx + 1}`,
        severity: (idx === 0 ? "high" : idx === 1 ? "medium" : "low") as "high" | "medium" | "low",
        confidence: (rule.checked ? "high" : "low") as "high" | "medium" | "low",
        escalated: idx === 0,
        rule_ids: rule.id ? [rule.id] : [],
        verification_status: (rule.checked ? "verified" : "unverified") as "verified" | "unverified",
        title:
          (isEs ? rule.plain?.es : rule.plain?.en) ??
          rule.plain?.en ??
          rule.full,
        explanation:
          (isEs ? rule.plain?.es : rule.plain?.en) ??
          rule.plain?.en ??
          rule.full,
        citation: rule.citation,
      }))
    : isCA
    ? [
        {
          id: "flag-1",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: ["us-lease.CA.006"],
          verification_status: "unverified" as const,
          title: isEs
            ? "Tu contrato pide $9,600 de depósito. La regla de California pone un límite de un mes de renta."
            : "Your lease asks for a $9,600 deposit. California rules set the limit at one month's rent.",
          what_this_means: isEs
            ? "Eso es tres meses de renta, o sea $6,400 más que el límite normal."
            : "That is three months of rent, which is $6,400 over the usual limit.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿El depósito puede ser un mes de renta?\""
            : "Ask: \"Can the deposit be one month's rent?\"",
          explanation: isEs
            ? "California limita casi todos los depósitos a un mes de renta. Este contrato pide $9,600. Son tres meses."
            : "California limits most deposits to one month's rent. This lease asks for $9,600. That is three months.",
          citation: "Cal. Civ. Code § 1950.5",
          original_quote: "Tenant pays $9,600 (three months' rent) as a deposit.",
          matched_phrase: "$9,600 (three months' rent)",
          location: isEs ? "Sección 3" : "Section 3",
          cost: isEs
            ? "$6,400 más que el límite habitual de un mes de renta."
            : "$6,400 over the usual one-month rent limit.",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: ["us-lease.CA.010"],
          verification_status: "unverified" as const,
          title: isEs
            ? "Tu contrato dice que el dueño puede cambiar las cerraduras si te atrasas. La regla de California pide ir a la corte primero."
            : "Your lease says the landlord can change the locks if rent is late. California rules require a court order first.",
          what_this_means: isEs
            ? "Un dueño no puede sacarte cambiando cerraduras sin pasar por la corte."
            : "A landlord has to go through court before removing a renter.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿Puede quitar la parte sobre cambiar las cerraduras?\""
            : "Ask: \"Can we remove the line about changing locks?\"",
          explanation: isEs
            ? "Las reglas de California piden una orden de la corte antes de sacar a un inquilino. Esta parte se salta ese paso."
            : "California rules call for a court order before a renter is removed. This line skips that step.",
          citation: "Cal. Civ. Code § 789.3",
          original_quote:
            "If rent is 5 days late, Landlord may change the locks without going to court.",
          matched_phrase: "change the locks without going to court",
          location: isEs ? "Sección 5" : "Section 5",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "high" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.002"],
          verification_status: "unverified" as const,
          title: isEs
            ? "Tu contrato dice que renuncias al aviso de entrada. La regla de California pide 24 horas de aviso."
            : "Your lease says you give up entry notice. California rules call for 24 hours of written notice.",
          what_this_means: isEs
            ? "Con esta línea, el dueño podría entrar sin avisarte antes."
            : "This line lets someone enter your home without telling you ahead of time.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿Cuánto aviso me dará antes de entrar a la casa?\""
            : "Ask: \"How much notice will you give before coming in?\"",
          explanation: isEs
            ? "California pide 24 horas de aviso por escrito antes de casi todas las visitas. Esta parte lo quita."
            : "California calls for 24 hours of written notice before most visits. This line drops it.",
          citation: "Cal. Civ. Code § 1954",
          original_quote:
            "Tenant gives up the right to notice. Landlord may enter at any time.",
          matched_phrase: "gives up the right to notice",
          location: isEs ? "Sección 4" : "Section 4",
        },
        {
          id: "flag-4",
          severity: "low" as const,
          confidence: "medium" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.007"],
          verification_status: "unverified" as const,
          title: isEs
            ? "Tu contrato deja abierto el cargo por pago tarde. Las reglas de California piden un monto justo."
            : "Your lease leaves the late fee open. California rules limit fees to real costs.",
          what_this_means: isEs
            ? "Sin una suma fija, no sabes cuánto pagarías si la renta se atrasa."
            : "Without a dollar amount, you do not know what a late payment would cost.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿Cuánto cuesta exactamente el cargo por pago tarde?\""
            : "Ask: \"What is the late fee in dollars?\"",
          explanation: isEs
            ? "El contrato deja que el dueño elija el cargo. Pide un monto en dólares por escrito."
            : "The lease lets the landlord pick the fee. Ask for a dollar amount in writing.",
          citation: "Cal. Civ. Code § 1671",
          original_quote: "Late rent adds a fee set by Landlord alone.",
          matched_phrase: "set by Landlord alone",
          location: isEs ? "Sección 6" : "Section 6",
          cost: isEs
            ? "Un cargo sin límite fijo cada vez que la renta se atrase."
            : "An open-ended extra fee any month rent is late.",
        },
      ]
    : [
        {
          id: "flag-1",
          severity: "high" as const,
          confidence: "low" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.001`],
          verification_status: "unverified" as const,
          title: isEs
            ? `Tu contrato pide $9,600 de depósito. Compara esto con las reglas de ${stateName}.`
            : `Your lease asks for a $9,600 deposit. Check the limit in ${stateName}.`,
          what_this_means: isEs
            ? "Es igual a tres meses de renta. Muchos estados ponen un tope más bajo."
            : "That equals three months of rent. Many states cap deposits lower.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿El depósito puede ser un mes de renta?\""
            : "Ask: \"Can the deposit be one month's rent?\"",
          explanation: isEs ? `Busca el límite de depósito en ${stateName}.` : `Look up the deposit limit in ${stateName}.`,
          original_quote: "Tenant pays $9,600 (three months' rent) as a deposit.",
          matched_phrase: "$9,600 (three months' rent)",
          location: isEs ? "Sección 3" : "Section 3",
          cost: isEs
            ? "$6,400 más que un mes de renta."
            : "$6,400 more than one month's rent.",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "low" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.002`],
          verification_status: "unverified" as const,
          title: isEs
            ? `Tu contrato deja que el dueño cambie las cerraduras. Revisa las reglas de ${stateName}.`
            : `Your lease lets the landlord change the locks. Check ${stateName} rules.`,
          what_this_means: isEs
            ? "En casi todos los estados se pide una orden de la corte antes de sacarte."
            : "Most states require a court order before a renter can be locked out.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿Puede quitar la parte sobre cambiar las cerraduras?\""
            : "Ask: \"Can we remove the line about changing locks?\"",
          explanation: isEs ? `Busca las reglas de cierre en ${stateName}.` : `Look up the lockout rules in ${stateName}.`,
          original_quote:
            "If rent is 5 days late, Landlord may change the locks without going to court.",
          matched_phrase: "change the locks without going to court",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "low" as const,
          escalated: false,
          rule_ids: [`us-lease.${stateCode}.003`],
          verification_status: "unverified" as const,
          title: isEs
            ? `Tu contrato dice que renuncias al aviso de entrada. Revisa las reglas de ${stateName}.`
            : `Your lease says you give up entry notice. Check ${stateName} rules.`,
          what_this_means: isEs
            ? "Esta línea permite visitas sin avisarte antes."
            : "This line allows visits with no notice ahead of time.",
          what_you_can_do: isEs
            ? "Pregunta: \"¿Cuánto aviso me dará antes de entrar a la casa?\""
            : "Ask: \"How much notice will you give before coming in?\"",
          explanation: isEs ? `Busca las reglas de entrada en ${stateName}.` : `Look up the entry rules in ${stateName}.`,
          original_quote:
            "Tenant gives up the right to notice. Landlord may enter at any time.",
          matched_phrase: "gives up the right to notice",
        },
        ...(fourthRule
          ? [
              {
                id: "flag-4",
                severity: "low" as const,
                confidence: "low" as const,
                escalated: false,
                rule_ids: [`us-lease.${stateCode}.004`],
                verification_status: "unverified" as const,
                title: isEs
                  ? "El cargo por pago tarde no tiene un monto fijo."
                  : "Your lease leaves the late fee open with no set dollar amount.",
                what_this_means: isEs
                  ? "Sin una suma fija, no sabes cuánto pagarías si te atrasas."
                  : "Without a set amount, you cannot plan for a late fee.",
                what_you_can_do: isEs
                  ? "Pregunta: \"¿Cuánto cuesta exactamente el cargo por pago tarde?\""
                  : "Ask: \"What is the late fee in dollars?\"",
                explanation: isEs
                  ? "El contrato deja que el dueño elija el cargo. Pide un monto en dólares por escrito."
                  : "The lease lets the landlord pick the fee. Ask for a dollar amount in writing.",
                original_quote: "Late rent adds a fee set by Landlord alone.",
                matched_phrase: "set by Landlord alone",
              },
            ]
          : []),
      ];

  const missing_protections = {
    renter: [
      {
        title: isEs ? "Fecha para devolver tu depósito" : "No deposit return date",
        explanation: isEs
          ? "El contrato no dice en cuántos días te devuelven tu dinero al salir."
          : "The lease does not say when you get your deposit back.",
        helps: "renter" as const,
      },
      {
        title: isEs ? "Cómo pedir arreglos" : "No repair steps",
        explanation: isEs
          ? "No dice dónde escribir ni qué tan rápido arreglarán algo roto."
          : "It does not say who to tell or how fast things get fixed.",
        helps: "both" as const,
      },
      {
        title: isEs ? "Lista de daños al mudarte" : "No move-in checklist",
        explanation: isEs
          ? "Anotar daños al inicio te protege cuando pides tu depósito al final."
          : "A list of damage on day one protects your deposit later.",
        helps: "both" as const,
      },
    ],
    landlord: [
      {
        title: isEs ? "Correo para pedir arreglos" : "One place for repair requests",
        explanation: isEs
          ? "Un correo claro evita mensajes perdidos y guarda pruebas."
          : "One email keeps a clear record.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Monto fijo por pago tarde" : "A set late fee",
        explanation: isEs
          ? "Poner una suma fija evita peleas luego."
          : "A dollar amount avoids fights later.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Cómo entregar la casa al salir" : "Move-out rules",
        explanation: isEs
          ? "Aclarar qué es desgaste normal reduce disputas."
          : "Say what counts as normal wear.",
        helps: "both" as const,
      },
    ],
  };

  const questions = isEs
    ? [
        "¿El depósito puede ser un mes de renta?",
        "¿Puede quitar la parte sobre cambiar las cerraduras?",
        "¿Cuánto aviso me dará antes de entrar a la casa?",
        "¿Cuánto cuesta exactamente el cargo por pago tarde?",
        "¿Dónde envío un mensaje si algo se rompe?",
      ]
    : [
        "Can the deposit be one month's rent?",
        "Can we remove the line about changing locks?",
        "How much notice will you give before coming in?",
        "What is the late fee in dollars?",
        "Who do I tell if something breaks?",
      ];

  const parent_considerations = intake.isParent
    ? [
        {
          title: isEs ? "Pintura con plomo y niños" : "Lead paint notice",
          explanation: isEs
            ? "Casi todas las casas de antes de 1978 vienen con un aviso de plomo. Pídelo."
            : "Most homes built before 1978 come with a lead paint notice. Ask for it.",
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
    ? `Encontramos ${potential_issues.length} cosas por revisar en este contrato de ${stateName}.`
    : `We found ${potential_issues.length} things to check in this ${stateName} lease.`;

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
      { label: isEs ? "RENTA" : "RENT", value: isEs ? "$3,200/mes" : "$3,200/mo", original_quote: "$3,200 each month" },
      { label: isEs ? "DEPÓSITO" : "DEPOSIT", value: "$9,600", original_quote: "$9,600 (three months' rent)" },
      { label: isEs ? "PLAZO" : "LENGTH", value: isEs ? "12 meses" : "12 months", original_quote: "12 months" },
      { label: isEs ? "ENTRADA" : "ENTRY", value: isEs ? "Sin aviso" : "No notice", original_quote: "Landlord may enter at any time." },
      { label: isEs ? "PAGO TARDE" : "LATE FEE", value: isEs ? "Sin monto fijo" : "No set amount", original_quote: "fee set by Landlord alone" },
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
