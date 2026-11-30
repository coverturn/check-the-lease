import { getStateByCode } from "@/lib/states";
import type { ScanIntake, ScanResult } from "@/lib/api";

export const SAMPLE_LEASE_EXCERPT =
  'RESIDENTIAL LEASE AGREEMENT — Unit 4B, 1247 Vine Street, Los Angeles, CA 90028. ' +
  '1. TERM: Twelve (12) months commencing March 1, 2026 and ending February 28, 2027. ' +
  '2. RENT: Tenant agrees to pay $3,200.00 per month due on the first day of each month. ' +
  '3. SECURITY DEPOSIT: Upon execution of this Lease, Tenant shall deposit $9,600.00 (three months\' rent) as a security deposit. ' +
  '4. RIGHT OF ENTRY: Tenant waives the right to notice of entry. Landlord may enter the premises at any time for any purpose without prior notice. ' +
  '5. DEFAULT & RE-ENTRY: If rent is more than five (5) days late, Landlord may change the locks and retake possession without court action. ' +
  '6. LATE FEES: Late rent incurs a late fee as determined by Landlord in Landlord\'s sole discretion.';

export function buildMockScanResult(intake: ScanIntake, id = "demo"): ScanResult {
  const stateCode = (intake.state || "CA").toUpperCase();
  const stateData = getStateByCode(stateCode);
  const stateName = stateData?.name ?? "California";
  const isEs = intake.language === "es";

  // Pull real citations from the single state data source when scanning non-CA states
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
          rule_ids: ["us-lease.CA.001"],
          title: isEs
            ? "El depósito de seguridad excede el límite legal de California."
            : "Security deposit exceeds California's legal cap.",
          explanation: isEs
            ? "La ley de California limita el depósito de seguridad residencial (generalmente a un mes de renta desde julio de 2024, con excepciones limitadas para propietarios pequeños). Este contrato pide $9,600 (tres meses de renta)."
            : "California limits residential security deposits by statute. This lease asks for $9,600 — three months' rent — which exceeds the statutory maximum.",
          citation: "Cal. Civ. Code § 1950.5",
          original_quote:
            "Upon execution of this Lease, Tenant shall deposit $9,600.00 (three months' rent) as a security deposit.",
          matched_phrase: "$9,600.00 (three months' rent)",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: ["us-lease.CA.006"],
          title: isEs
            ? "Contiene lenguaje de desalojo por cuenta propia."
            : "Self-help eviction language is present.",
          explanation: isEs
            ? "En California, el propietario no puede cambiar las cerraduras ni expulsar al inquilino sin una orden judicial formal de desalojo."
            : "California prohibits landlords from changing locks or retaking possession without a formal court eviction order.",
          citation: "Cal. Civ. Code § 789.3",
          original_quote:
            "If rent is more than five (5) days late, Landlord may change the locks and retake possession without court action.",
          matched_phrase: "change the locks and retake possession without court action",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "high" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.003"],
          title: isEs
            ? "La cláusula renuncia al aviso previo de entrada."
            : "Entry clause waives required written notice.",
          explanation: isEs
            ? "California generalmente exige 24 horas de aviso por escrito para entradas que no sean de emergencia. Una cláusula que elimina el aviso entra en conflicto con esa regla."
            : "California generally requires 24 hours' written notice for non-emergency entry. A blanket waiver conflicts with that statutory protection.",
          citation: "Cal. Civ. Code § 1954",
          original_quote:
            "Tenant waives the right to notice of entry. Landlord may enter the premises at any time for any purpose without prior notice.",
          matched_phrase: "waives the right to notice of entry",
        },
        {
          id: "flag-4",
          severity: "low" as const,
          confidence: "medium" as const,
          escalated: false,
          rule_ids: ["us-lease.CA.009"],
          title: isEs
            ? "El monto del recargo por mora no está definido."
            : "Late fee amount is left open-ended.",
          explanation: isEs
            ? "En California, los recargos por mora deben ser una estimación razonable de daños reales. Dejarlo 'a discreción exclusiva del propietario' es vago y puede ser inaplicable."
            : "California requires late fees to reflect a reasonable estimate of actual damages. Leaving the fee to the landlord's sole discretion is vague.",
          citation: "Cal. Civ. Code § 1671",
          original_quote:
            "Late rent incurs a late fee as determined by Landlord in Landlord's sole discretion.",
          matched_phrase: "as determined by Landlord in Landlord's sole discretion",
        },
      ]
    : [
        {
          id: "flag-1",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.001`],
          title: isEs
            ? `Cláusula de depósito a revisar bajo la ley de ${stateName}.`
            : `Deposit clause conflicts with ${stateName} rules.`,
          explanation: firstRule?.text ?? `Review deposit limits and return timelines under ${stateName} law.`,
          citation: firstRule?.citation,
          original_quote:
            "Upon execution of this Lease, Tenant shall deposit $9,600.00 (three months' rent) as a security deposit.",
          matched_phrase: "$9,600.00 (three months' rent)",
        },
        {
          id: "flag-2",
          severity: "high" as const,
          confidence: "high" as const,
          escalated: true,
          rule_ids: [`us-lease.${stateCode}.002`],
          title: isEs
            ? `Lenguaje de desalojo sin orden judicial bajo la ley de ${stateName}.`
            : `Lockout language flagged under ${stateName} law.`,
          explanation: secondRule?.text ?? `Self-help lockouts without court process are restricted in ${stateName}.`,
          citation: secondRule?.citation,
          original_quote:
            "If rent is more than five (5) days late, Landlord may change the locks and retake possession without court action.",
          matched_phrase: "change the locks and retake possession without court action",
        },
        {
          id: "flag-3",
          severity: "medium" as const,
          confidence: "high" as const,
          escalated: false,
          rule_ids: [`us-lease.${stateCode}.003`],
          title: isEs
            ? `Derechos de entrada y aviso previo en ${stateName}.`
            : `Entry notice waived contrary to ${stateName} protections.`,
          explanation: thirdRule?.text ?? `Check required landlord entry notice rules in ${stateName}.`,
          citation: thirdRule?.citation,
          original_quote:
            "Tenant waives the right to notice of entry. Landlord may enter the premises at any time for any purpose without prior notice.",
          matched_phrase: "waives the right to notice of entry",
        },
        ...(fourthRule
          ? [
              {
                id: "flag-4",
                severity: "low" as const,
                confidence: "medium" as const,
                escalated: false,
                rule_ids: [`us-lease.${stateCode}.004`],
                title: isEs
                  ? `Término adicional a aclarar en ${stateName}.`
                  : `Fee clause worth clarifying under ${stateName} rules.`,
                explanation: fourthRule.text,
                citation: fourthRule.citation,
                original_quote:
                  "Late rent incurs a late fee as determined by Landlord in Landlord's sole discretion.",
                matched_phrase: "sole discretion",
              },
            ]
          : []),
      ];

  const missing_protections = {
    renter: [
      {
        title: isEs ? "Plazo escrito para devolver el depósito" : "Written security deposit return timeline",
        explanation: isEs
          ? "El contrato no indica en cuántos días se devuelve el depósito ni cómo se detallan las deducciones."
          : "The lease does not state when the deposit will be returned or require an itemized statement of deductions.",
        helps: "renter" as const,
      },
      {
        title: isEs ? "Canal y plazo para reparaciones" : "Repair request channel and response timeline",
        explanation: isEs
          ? "No se especifica cómo reportar reparaciones ni en cuánto tiempo responderá el propietario."
          : "No written channel or expected response window is listed for maintenance requests.",
        helps: "both" as const,
      },
      {
        title: isEs ? "Lista de inspección al mudarse" : "Move-in condition checklist",
        explanation: isEs
          ? "Documentar el estado inicial del inmueble ayuda a evitar disputas sobre el depósito al salir."
          : "Documenting existing wear and condition at move-in helps prevent deposit disputes at move-out.",
        helps: "both" as const,
      },
    ],
    landlord: [
      {
        title: isEs ? "Canal escrito para solicitudes de mantenimiento" : "Written maintenance-request channel",
        explanation: isEs
          ? "Definir un correo o portal para solicitudes reduce mensajes perdidos y deja registro."
          : "Specifying an email or portal for repair notices creates a clear paper trail for both sides.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Estructura fija de recargos por mora" : "Specific late-fee amount and grace period",
        explanation: isEs
          ? "Indicar un monto concreto dentro de los límites estatales hace más clara y aplicable la cláusula."
          : "Listing a fixed fee within state guidelines reduces disputes over enforceability.",
        helps: "landlord" as const,
      },
      {
        title: isEs ? "Expectativas de entrega al finalizar" : "Clear move-out condition standards",
        explanation: isEs
          ? "Aclarar qué cuenta como desgaste normal reduce conflictos al cierre del contrato."
          : "Setting plain expectations around normal wear and tear lowers deposit disputes.",
        helps: "both" as const,
      },
    ],
  };

  const questions = isEs
    ? [
        "¿Puede reducirse el depósito de seguridad para cumplir con el límite estatal?",
        "¿Puede eliminarse la cláusula que permite cambiar cerraduras sin proceso judicial?",
        "¿Cuánto aviso por escrito se dará antes de entrar a la vivienda cuando no sea emergencia?",
        "¿Cuál es el monto exacto del recargo por mora y después de cuántos días aplica?",
        "¿Cómo deben enviarse las solicitudes de reparación y cuál es el tiempo habitual de respuesta?",
      ]
    : [
        "Can the security deposit be adjusted to match the state statutory cap?",
        "Can the lockout and re-entry language be removed so eviction follows court process?",
        "How much written notice will be given before non-emergency entry?",
        "Can the late fee be stated as a fixed dollar amount or percentage?",
        "What is the written channel and expected timeline for repair requests?",
      ];

  const parent_considerations = intake.isParent
    ? [
        {
          title: isEs ? "Reglas de ocupación y divulgación de plomo" : "Occupancy rules and lead paint disclosures",
          explanation: isEs
            ? "Verifica que las viviendas anteriores a 1978 incluyan la divulgación federal de pintura con plomo y que las reglas de ocupación no restrinjan indebidamente a familias con niños."
            : "Check that pre-1978 housing includes the required lead-based paint disclosure and that occupancy terms do not conflict with familial status protections.",
        },
      ]
    : undefined;

  const highCount = potential_issues.filter((i) => i.severity === "high").length;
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
    ? `Este contrato de ${stateName} tiene ${potential_issues.length} cláusulas señaladas (${highCount} de riesgo alto), ${relevantProtsCount} protecciones faltantes y ${questions.length} preguntas para plantear antes de firmar. Cada cita legal y texto citado fue verificado en código.`
    : `This ${stateName} lease has ${potential_issues.length} flagged clauses (${highCount} high severity), ${relevantProtsCount} missing protections, and ${questions.length} questions to raise. Every citation and quote below is checked in code against ${stateName} rules.`;

  const rule_ids = potential_issues.flatMap((i) => i.rule_ids);

  return {
    id,
    state: stateCode,
    mode: "mock",
    summary,
    confidence: "high",
    escalated,
    rule_ids,
    scan_warnings: escalated
      ? [
          isEs
            ? "Se encontraron cláusulas de riesgo alto. Considera revisarlas con asistencia legal local o un abogado antes de firmar."
            : "High-severity clauses were flagged. Consider having a qualified attorney or local legal aid review them before signing.",
        ]
      : [],
    key_terms: [
      { label: isEs ? "RENTA" : "RENT", value: "$3,200/month", original_quote: "Tenant agrees to pay $3,200.00 per month" },
      { label: isEs ? "DEPÓSITO" : "SECURITY DEPOSIT", value: "$9,600", original_quote: "deposit $9,600.00 (three months' rent)" },
      { label: isEs ? "PLAZO" : "LEASE TERM", value: isEs ? "12 meses" : "12 months", original_quote: "Twelve (12) months commencing March 1, 2026" },
      { label: isEs ? "AVISO DE ENTRADA" : "ENTRY NOTICE", value: isEs ? "Renunciado" : "Waived in draft", original_quote: "Tenant waives the right to notice of entry." },
      { label: isEs ? "RECARGO POR MORA" : "LATE FEE", value: isEs ? "Sin especificar" : "Unspecified", original_quote: "as determined by Landlord in Landlord's sole discretion" },
      { label: isEs ? "ESTADO" : "JURISDICTION", value: stateName },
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
