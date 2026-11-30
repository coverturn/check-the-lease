import type { Lang } from "@/contexts/LanguageContext";

const T = {
  /* ── Navigation ── */
  nav_state_guides: { en: "State guides", es: "Guías estatales" },
  nav_check_lease: { en: "Check my lease", es: "Revisar mi contrato" },
  nav_skip: { en: "Skip to main content", es: "Ir al contenido principal" },
  nav_open_menu: { en: "Open navigation menu", es: "Abrir menú de navegación" },
  nav_close_menu: { en: "Close navigation menu", es: "Cerrar menú de navegación" },
  nav_lang_label: { en: "Switch language", es: "Cambiar idioma" },

  /* ── Footer ── */
  footer_col_product: { en: "Product", es: "Producto" },
  footer_col_project: { en: "Project", es: "Proyecto" },
  footer_col_legal: { en: "Legal", es: "Legal" },
  footer_check_lease: { en: "Check my lease", es: "Revisar mi contrato" },
  footer_state_guides: { en: "State guides", es: "Guías estatales" },
  footer_sample_report: { en: "Sample report", es: "Ver ejemplo de reporte" },
  footer_how_it_works: { en: "How it works", es: "Cómo funciona" },
  footer_how_its_built: { en: "How it's built", es: "Cómo está hecho" },
  footer_build_log: { en: "Build log", es: "Registro de construcción" },
  footer_about: { en: "About", es: "Acerca de" },
  footer_privacy: { en: "Privacy", es: "Privacidad" },
  footer_terms: { en: "Terms", es: "Términos" },
  footer_tagline: {
    en: "Free lease reader · 527 rules across 56 states and territories · No account required",
    es: "Lector gratuito de contratos · 527 reglas en 56 estados y territorios · Sin cuenta",
  },
  footer_copyright: {
    en: "© 2026 Check the Lease.",
    es: "© 2026 Check the Lease.",
  },

  /* ── Legal Notice ── */
  notice_title: { en: "Information, not legal advice.", es: "Información, no asesoría legal." },
  notice_body: {
    en: "Check the Lease flags and explains lease terms alongside state rules. It is not a law firm and does not give legal advice. For advice about your situation, talk to a qualified attorney or local legal aid.",
    es: "Check the Lease señala y explica cláusulas del contrato junto con las reglas estatales. No es un bufete de abogados ni brinda asesoría legal. Para asesoramiento sobre tu situación, consulta a un abogado calificado o asistencia legal local.",
  },

  /* ── Consent Banner ── */
  consent_title: { en: "Analytics preferences", es: "Preferencias de analítica" },
  consent_body: {
    en: "We use PostHog to count page visits and scan completions. We never send lease text, questions, file names, or personal details. Nothing is sent unless you accept.",
    es: "Usamos PostHog para contar visitas y análisis completados. Nunca enviamos el texto de tu contrato, preguntas, nombres de archivo ni datos personales. No se envía nada a menos que aceptes.",
  },
  consent_accept: { en: "Accept analytics", es: "Aceptar analítica" },
  consent_reject: { en: "Reject analytics", es: "Rechazar analítica" },

  /* ── FileDrop ── */
  filedrop_label: { en: "Your lease file", es: "Tu archivo de contrato" },
  filedrop_prompt: {
    en: "Drop your lease here, or click to choose a file",
    es: "Arrastra tu contrato aquí o haz clic para elegir un archivo",
  },
  filedrop_hint: {
    en: "PDF, Word (.docx), text, or image · up to 25 MB · stays in memory only",
    es: "PDF, Word (.docx), texto o imagen · máx. 25 MB · solo se procesa en memoria",
  },
  filedrop_drop_now: { en: "Drop file to attach", es: "Suelta el archivo aquí" },
  filedrop_remove: { en: "Remove file", es: "Quitar archivo" },
  filedrop_err_type: {
    en: "Unsupported file type. Upload a PDF, Word (.docx), text file, or photo (PNG/JPG).",
    es: "Tipo de archivo no compatible. Sube un PDF, Word (.docx), archivo de texto o foto (PNG/JPG).",
  },
  filedrop_err_size: {
    en: "This file is larger than 25 MB. Compress it or upload a smaller copy.",
    es: "Este archivo supera los 25 MB. Comprímelo o sube una copia más pequeña.",
  },
  filedrop_err_missing: {
    en: "Choose a lease file first.",
    es: "Elige un archivo de contrato primero.",
  },

  /* ── Home Hero & Intake ── */
  home_h1_line1: { en: "Check your lease", es: "Revisa tu contrato" },
  home_h1_line2: { en: "before you sign.", es: "antes de firmar." },
  home_lead: {
    en: "Upload it. See what's risky, and the state law that says so.",
    es: "Súbelo. Ve qué es riesgoso y la ley estatal que lo respalda.",
  },
  home_state_label: { en: "State or territory", es: "Estado o territorio" },
  home_state_placeholder: { en: "Choose your state or territory", es: "Elige tu estado o territorio" },
  home_state_err: { en: "Choose a state or territory.", es: "Elige un estado o territorio." },
  home_details_toggle: { en: "Add details (optional)", es: "Agregar detalles (opcional)" },
  home_details_hide: { en: "Hide optional details", es: "Ocultar detalles opcionales" },
  home_cta: { en: "Check my lease", es: "Revisar mi contrato" },
  home_cta_running: { en: "Checking your lease…", es: "Revisando tu contrato…" },
  home_sample_link: { en: "See a sample report", es: "Ver un reporte de muestra" },
  home_persp_label: { en: "Perspective", es: "Perspectiva" },
  home_persp_renter: { en: "Renter", es: "Inquilino/a" },
  home_persp_landlord: { en: "Landlord", es: "Propietario/a" },
  home_persp_both: { en: "Both", es: "Ambos" },
  home_stage_label: { en: "Signing stage", es: "Etapa" },
  home_stage_before: { en: "Before signing", es: "Antes de firmar" },
  home_stage_already: { en: "Already signed", es: "Ya firmé" },
  home_opt_parent: { en: "I'm a parent or guardian", es: "Soy padre, madre o tutor/a" },
  home_opt_aid: { en: "I receive housing assistance", es: "Recibo asistencia de vivienda" },
  home_opt_student: { en: "I'm a student or young renter", es: "Soy estudiante o inquilino/a joven" },
  home_opt_other: { en: "Reviewing for someone else", es: "Revisando para otra persona" },
  home_mock_note: {
    en: "Preview mode: runs the 8-step flow on a sample fixture.",
    es: "Modo de vista previa: ejecuta los 8 pasos con un ejemplo de muestra.",
  },

  /* ── Hero Example Pair ── */
  example_from_lease: { en: "From your lease", es: "De tu contrato" },
  example_clause: {
    en: '"Tenant waives the right to notice of entry. Landlord may enter the premises at any time for any purpose."',
    es: '"El inquilino renuncia al derecho de aviso previo de entrada. El propietario podrá entrar en cualquier momento y por cualquier motivo."',
  },
  example_risk_badge: { en: "High risk", es: "Riesgo alto" },
  example_risk_title: {
    en: "Your landlord can enter without any notice.",
    es: "Tu propietario podría entrar sin ningún aviso.",
  },
  example_risk_body: {
    en: "Many states require written notice before non-emergency entry. This clause tries to waive that protection.",
    es: "Muchos estados exigen aviso por escrito antes de entrar cuando no es emergencia. Esta cláusula intenta eliminar esa protección.",
  },
  example_caption: {
    en: "Real output: the lease quote paired with the rule that governs it.",
    es: "Resultado real: la cita del contrato junto a la regla que la regula.",
  },

  /* ── Home Map Section ── */
  map_eyebrow: { en: "56 states and territories", es: "56 estados y territorios" },
  map_heading_1: { en: "Real law.", es: "Ley real." },
  map_heading_2: { en: "Your state.", es: "Tu estado." },
  map_desc: {
    en: "Pick a state or territory to fill the form above and preview its tenant rules, legal aid, and support programs.",
    es: "Elige un estado o territorio para completar el formulario arriba y ver sus reglas, asistencia legal y programas de apoyo.",
  },
  map_open_guide: { en: "Open full state guide", es: "Abrir guía completa del estado" },
  map_use_state: { en: "Check a lease in this state", es: "Revisar un contrato en este estado" },
  map_territories_label: {
    en: "DC & US Territories — click to select",
    es: "DC y territorios de EE. UU. — haz clic para elegir",
  },
  map_hover_hint: { en: "Click to select", es: "Haz clic para elegir" },

  /* ── Home Agent Section ── */
  agent_eyebrow: { en: "How the agent works", es: "Cómo trabaja el agente" },
  agent_heading: {
    en: "Eight checked steps from upload to cited flags.",
    es: "Ocho pasos verificados desde la carga hasta las alertas citadas.",
  },
  agent_lead: {
    en: "Every citation and lease quote is checked in code before anything reaches your screen.",
    es: "Cada cita legal y fragmento del contrato se verifica en código antes de mostrarse.",
  },
  agent_replay: { en: "Replay the 8 steps", es: "Repetir los 8 pasos" },
  agent_proof_1_n: { en: "527", es: "527" },
  agent_proof_1_l: { en: "rules across 56 states & territories", es: "reglas en 56 estados y territorios" },
  agent_proof_2_n: { en: "100%", es: "100%" },
  agent_proof_2_l: { en: "citations & quotes checked in code", es: "citas y textos verificados en código" },
  agent_proof_3_n: { en: "Free", es: "Gratis" },
  agent_proof_3_l: { en: "no account · English & Spanish", es: "sin cuenta · inglés y español" },

  /* ── Agent Step Labels ── */
  step_ingest_label: { en: "Ingest", es: "Ingesta" },
  step_ingest_desc: { en: "Read file text safely", es: "Leer el texto del archivo" },
  step_plan_label: { en: "Plan", es: "Plan" },
  step_plan_desc: { en: "Confirm lease type and state", es: "Confirmar contrato y estado" },
  step_extract_label: { en: "Extract", es: "Extraer" },
  step_extract_desc: { en: "Pull clauses and exact quotes", es: "Extraer cláusulas y citas exactas" },
  step_analyse_label: { en: "Analyse", es: "Analizar" },
  step_analyse_desc: { en: "Compare clauses to state rules", es: "Comparar con reglas estatales" },
  step_score_label: { en: "Score", es: "Puntuar" },
  step_score_desc: { en: "Set severity and confidence", es: "Asignar severidad y confianza" },
  step_self_check_label: { en: "Self-check", es: "Verificación" },
  step_self_check_desc: { en: "Verify every quote and citation", es: "Verificar cada cita y estatuto" },
  step_escalate_label: { en: "Escalate", es: "Escalar" },
  step_escalate_desc: { en: "Mark items for professional review", es: "Marcar alertas para revisión profesional" },
  step_output_label: { en: "Output", es: "Resultado" },
  step_output_desc: { en: "Write plain-language summary", es: "Redactar resumen claro" },
  steps_summary_done: {
    en: "8 steps completed · Citations and quotes verified",
    es: "8 pasos completados · Citas y textos verificados",
  },
  steps_show_details: { en: "Show steps", es: "Ver pasos" },
  steps_hide_details: { en: "Hide steps", es: "Ocultar pasos" },

  /* ── Home Who It Is For ── */
  who_eyebrow: { en: "Who it is for", es: "Para quién es" },
  who_heading_1: { en: "Built for both sides", es: "Hecho para ambos lados" },
  who_heading_2: { en: "of the door.", es: "de la puerta." },
  who_renter_tag: { en: "For renters", es: "Para inquilinos" },
  who_renter_title: { en: "Know your rights before you sign.", es: "Conoce tus derechos antes de firmar." },
  who_renter_body: {
    en: "Spot clauses that conflict with state law and see what questions to raise before signing.",
    es: "Detecta cláusulas que chocan con la ley estatal y ve qué preguntas hacer antes de firmar.",
  },
  who_renter_cta: { en: "Check as a renter", es: "Revisar como inquilino/a" },
  who_landlord_tag: { en: "For landlords", es: "Para propietarios" },
  who_landlord_title: { en: "Catch compliance gaps before issuing.", es: "Detecta vacíos legales antes de emitir." },
  who_landlord_body: {
    en: "Find unenforceable language and missing disclosures so your template stays fair and clear.",
    es: "Encuentra lenguaje inaplicable y avisos faltantes para que tu contrato sea claro y justo.",
  },
  who_landlord_cta: { en: "Check as a landlord", es: "Revisar como propietario/a" },

  /* ── Home Photo Band ── */
  photo_band_title: { en: "Every move starts with a lease.", es: "Cada mudanza empieza con un contrato." },
  photo_band_sub: { en: "Make sure you know what you signed.", es: "Asegúrate de entender lo que firmas." },

  /* ── Severity & FlagCard ── */
  sev_high: { en: "High", es: "Alto" },
  sev_medium: { en: "Medium", es: "Medio" },
  sev_low: { en: "Low", es: "Bajo" },
  confidence_label: { en: "Confidence", es: "Confianza" },
  conf_high: { en: "High", es: "Alta" },
  conf_medium: { en: "Medium", es: "Media" },
  conf_low: { en: "Low", es: "Baja" },
  flag_quote_heading: { en: "Quote from lease", es: "Cita del contrato" },
  flag_law_heading: { en: "What the rule says", es: "Qué dice la regla" },
  flag_escalate_note: {
    en: "Get this checked by a qualified attorney or local legal aid before acting on it.",
    es: "Consulta esto con un abogado calificado o asistencia legal local antes de actuar.",
  },
  citation_view_rule: { en: "Show rule text", es: "Ver texto de la regla" },
  citation_hide_rule: { en: "Hide rule text", es: "Ocultar regla" },

  /* ── Results Page ── */
  results_eyebrow: { en: "Lease check report", es: "Reporte de revisión" },
  results_demo_badge: { en: "Sample report", es: "Reporte de muestra" },
  results_tile_flags: { en: "Flagged clauses", es: "Cláusulas señaladas" },
  results_tile_missing: { en: "Missing protections", es: "Protecciones faltantes" },
  results_tile_questions: { en: "Questions to ask", es: "Preguntas para hacer" },
  results_copy: { en: "Copy summary", es: "Copiar resumen" },
  results_copied: { en: "Copied", es: "Copiado" },
  results_print: { en: "Export PDF", es: "Exportar PDF" },
  results_report_wrong: { en: "Report a wrong result", es: "Reportar un error" },
  results_check_another: { en: "Check another lease", es: "Revisar otro contrato" },
  results_section_flags: { en: "Flagged clauses", es: "Cláusulas señaladas" },
  results_section_terms: { en: "Key terms", es: "Términos clave" },
  results_section_missing: { en: "Missing protections", es: "Protecciones faltantes" },
  results_section_questions: { en: "Questions to ask", es: "Preguntas para hacer" },
  results_section_parents: { en: "For parents and guardians", es: "Para padres y tutores" },
  results_ask_heading: { en: "Ask about this lease or state law", es: "Pregunta sobre este contrato o la ley estatal" },
  results_empty_title: { en: "No scan loaded yet", es: "Todavía no hay una revisión cargada" },
  results_empty_body: {
    en: "Upload a lease on the home page or open the California sample report.",
    es: "Sube un contrato en la página principal o abre el reporte de muestra de California.",
  },
  results_report_heading: { en: "Report a wrong result", es: "Reportar un resultado incorrecto" },
  results_report_note_label: { en: "What looked wrong?", es: "¿Qué pareció incorrecto?" },
  results_report_include: {
    en: "Send this scan so it can be checked (deleted after 30 days)",
    es: "Enviar esta revisión para poder verificarla (se elimina a los 30 días)",
  },
  results_report_submit: { en: "Send report", es: "Enviar reporte" },
  results_report_sent: {
    en: "Thank you — your report has been recorded.",
    es: "Gracias: tu reporte ha sido registrado.",
  },
  results_state_help_cta: { en: "See state rules & free legal aid", es: "Ver reglas estatales y asistencia legal" },

  /* ── Ask Panel ── */
  ask_placeholder: {
    en: "Ask about deposits, entry notice, repairs, or late fees…",
    es: "Pregunta sobre depósitos, aviso de entrada, reparaciones o recargos…",
  },
  ask_label: { en: "Your question", es: "Tu pregunta" },
  ask_submit: { en: "Ask", es: "Preguntar" },
  ask_loading: { en: "Checking rules…", es: "Consultando reglas…" },
  ask_helper: {
    en: "Answers come only from rules on file for this state, with citations.",
    es: "Las respuestas provienen únicamente de las reglas registradas para este estado, con citas.",
  },

  /* ── State Pages ── */
  states_title: { en: "State guides", es: "Guías estatales" },
  states_lead: {
    en: "527 rules across 56 states and territories, plus free legal aid and housing support programs.",
    es: "527 reglas en 56 estados y territorios, además de asistencia legal gratuita y programas de apoyo.",
  },
  states_search_label: { en: "Find a state or territory", es: "Buscar un estado o territorio" },
  states_search_placeholder: { en: "Search by name or 2-letter code…", es: "Busca por nombre o código…" },
  states_national_heading: { en: "National legal aid and housing help", es: "Asistencia legal y apoyo nacional" },
  states_national_desc: {
    en: "Free national directories and hotlines available across the United States.",
    es: "Directorios y líneas gratuitas disponibles en todo Estados Unidos.",
  },
  state_back_all: { en: "All 56 state guides", es: "Las 56 guías estatales" },
  state_check_cta: { en: "Check a lease from this state", es: "Revisar un contrato de este estado" },
  state_rules_heading: { en: "State rules and statutes", es: "Reglas estatales y estatutos" },
  state_legalaid_heading: { en: "Free legal aid", es: "Asistencia legal gratuita" },
  state_programs_heading: { en: "Housing support programs", es: "Programas de apoyo de vivienda" },
  state_ask_heading: { en: "Ask about this state's law", es: "Pregunta sobre la ley de este estado" },

  /* ── Feedback / Error / Busy States ── */
  state_busy_title: { en: "The service is busy right now", es: "El servicio está ocupado ahora" },
  state_busy_body: {
    en: "Too many checks are running at once. Wait a minute and try again.",
    es: "Hay demasiadas revisiones al mismo tiempo. Espera un minuto e inténtalo de nuevo.",
  },
  state_error_title: { en: "Something went wrong", es: "Algo salió mal" },
  state_retry: { en: "Try again", es: "Intentar de nuevo" },
} as const;

export type TranslationKey = keyof typeof T;

export function useT(lang: Lang) {
  return function t(key: TranslationKey): string {
    return T[key][lang];
  };
}
