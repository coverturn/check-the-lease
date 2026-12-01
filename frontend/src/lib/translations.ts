import type { Lang } from "@/contexts/LanguageContext";

export const T = {
  /* ── Navigation ── */
  nav_state_guides: { en: "State guides", es: "Guías por estado" },
  nav_check_lease: { en: "Check my lease", es: "Revisar mi contrato" },
  nav_skip: { en: "Skip to main content", es: "Ir al contenido" },
  nav_open_menu: { en: "Open menu", es: "Abrir menú" },
  nav_close_menu: { en: "Close menu", es: "Cerrar menú" },
  nav_lang_label: { en: "Switch language", es: "Cambiar idioma" },

  /* ── Footer ── */
  footer_col_product: { en: "Product", es: "Producto" },
  footer_col_project: { en: "Project", es: "Proyecto" },
  footer_col_legal: { en: "Legal", es: "Legal" },
  footer_check_lease: { en: "Check my lease", es: "Revisar mi contrato" },
  footer_state_guides: { en: "State guides", es: "Guías por estado" },
  footer_sample_report: { en: "Sample report", es: "Ver ejemplo" },
  footer_how_it_works: { en: "How it works", es: "Cómo funciona" },
  footer_how_its_built: { en: "How it's built", es: "Cómo está hecho" },
  footer_build_log: { en: "Build log", es: "Diario" },
  footer_about: { en: "About", es: "Acerca de" },
  footer_privacy: { en: "Privacy", es: "Privacidad" },
  footer_terms: { en: "Terms", es: "Términos" },
  footer_tagline: {
    en: "Free lease check. No account. We are still checking our rules against the law.",
    es: "Revisión gratis. Sin cuenta. Aún estamos revisando nuestras reglas contra la ley.",
  },
  footer_copyright: {
    en: "© 2026 Check the Lease.",
    es: "© 2026 Check the Lease.",
  },

  /* ── Legal Notice ── */
  notice_title: { en: "Information, not legal advice.", es: "Información, no asesoría legal." },
  notice_body: {
    en: "We flag risky parts and show state rules. We are not a law firm. Talk to a lawyer or free legal aid for advice.",
    es: "Mostramos partes riesgosas y reglas de tu estado. No somos abogados. Habla con un abogado o ayuda legal gratis.",
  },

  /* ── Consent Banner ── */
  consent_title: { en: "Site counts", es: "Conteo de visitas" },
  consent_body: {
    en: "Can we count visits with PostHog? We never send lease text, file names, or personal details.",
    es: "¿Podemos contar visitas con PostHog? Nunca enviamos tu contrato ni tus datos.",
  },
  consent_accept: { en: "Allow", es: "Permitir" },
  consent_reject: { en: "No thanks", es: "No, gracias" },

  /* ── Home: Screen 1 (<= 25 words total) ── */
  home_h1_line1: { en: "Check your lease", es: "Revisa tu contrato" },
  home_h1_line2: { en: "before you sign.", es: "antes de firmar." },
  home_lead: {
    en: "We read it and show you what looks risky.",
    es: "Lo leemos y te mostramos qué puede ser riesgoso.",
  },
  home_cta: { en: "Check my lease", es: "Revisar mi contrato" },
  home_sample_link: { en: "See a sample report", es: "Ver un informe de ejemplo" },
  state_law_unchecked_title: { en: "Not checked yet", es: "Aún sin revisar" },
  state_law_unchecked_body: {
    en: "Treat these rules as a rough guide. Ask free legal help before you act.",
    es: "Usa estas reglas como guía general. Pide ayuda legal gratis antes de actuar.",
  },
  home_quiet: {
    en: "Free. No account. Not stored.",
    es: "Gratis. Sin cuenta. No se guarda.",
  },

  /* ── Home: Screen 2 (3 steps) ── */
  home_how_heading: { en: "How it works", es: "Cómo funciona" },
  home_step1_title: { en: "Pick your state", es: "Elige tu estado" },
  home_step2_title: { en: "Upload your lease", es: "Sube tu contrato" },
  home_step3_title: { en: "See what's risky", es: "Ve qué es riesgoso" },

  /* ── Home: Screen 3 (Map) ── */
  home_map_heading: { en: "Pick your state", es: "Elige tu estado" },
  home_map_sub: {
    en: "Tap a state to see its rules.",
    es: "Toca un estado para ver sus reglas.",
  },
  map_territories_label: {
    en: "DC and territories",
    es: "DC y territorios",
  },
  map_hover_hint: { en: "Tap to open", es: "Toca para abrir" },

  /* ── Check Flow (/check, <= 30 words per step) ── */
  check_step_of: { en: "of 3", es: "de 3" },
  check_s1_heading: { en: "Which state is the home in?", es: "¿En qué estado está la casa?" },
  check_s1_search: { en: "Search state", es: "Buscar estado" },
  check_s1_placeholder: { en: "Type a state name", es: "Escribe un estado" },
  check_s1_err: { en: "Pick a state to keep going.", es: "Elige un estado para seguir." },

  check_s2_heading: { en: "Upload your lease.", es: "Sube tu contrato." },
  check_s2_hint: { en: "PDF, Word or text. Up to 25 MB.", es: "PDF, Word o texto. Hasta 25 MB." },
  check_s2_err_missing: { en: "Choose a file first, then tap Next.", es: "Elige un archivo primero y toca Siguiente." },

  check_s3_heading: { en: "Anything we should know?", es: "¿Algo más que debamos saber?" },
  check_persp_renter: { en: "Renter", es: "Inquilino" },
  check_persp_landlord: { en: "Landlord", es: "Dueño" },
  check_stage_before: { en: "Before signing", es: "Antes de firmar" },
  check_stage_already: { en: "Already signed", es: "Ya firmé" },
  check_opt_parent: { en: "Parent", es: "Padre o madre" },
  check_opt_aid: { en: "Housing aid", es: "Ayuda de renta" },
  check_opt_student: { en: "Student", es: "Estudiante" },
  check_opt_other: { en: "For someone else", es: "Para otra persona" },

  check_back: { en: "Back", es: "Atrás" },
  check_next: { en: "Next", es: "Siguiente" },
  check_skip: { en: "Skip", es: "Omitir" },
  check_submit: { en: "Check my lease", es: "Revisar mi contrato" },

  check_progress_1: { en: "Reading your lease", es: "Leyendo tu contrato" },
  check_progress_2_prefix: { en: "Finding the rules for", es: "Buscando reglas para" },
  check_progress_3: { en: "Checking each clause", es: "Revisando cada parte" },
  check_progress_4: { en: "Double-checking", es: "Revisando dos veces" },

  /* ── FileDrop ── */
  filedrop_label: { en: "Lease file", es: "Archivo del contrato" },
  filedrop_prompt: { en: "Drop file here or tap to choose", es: "Suelta tu archivo o toca para elegir" },
  filedrop_hint: { en: "PDF, Word or text. Up to 25 MB.", es: "PDF, Word o texto. Hasta 25 MB." },
  filedrop_drop_now: { en: "Drop file now", es: "Suelta el archivo" },
  filedrop_remove: { en: "Remove file", es: "Quitar archivo" },
  filedrop_err_type: {
    en: "Wrong file type. Pick a PDF, Word or text file.",
    es: "Tipo no válido. Elige un archivo PDF, Word o de texto.",
  },
  filedrop_err_size: {
    en: "File is over 25 MB. Pick a smaller copy.",
    es: "Pasa de 25 MB. Elige una copia más pequeña.",
  },
  filedrop_err_missing: {
    en: "Pick a file first.",
    es: "Elige un archivo primero.",
  },

  /* ── Agent Steps (plain words, self-check before score) ── */
  step_ingest_label: { en: "Read file", es: "Leer archivo" },
  step_ingest_desc: { en: "Pull out the text safely.", es: "Sacar el texto de forma segura." },
  step_plan_label: { en: "Check state", es: "Ver estado" },
  step_plan_desc: { en: "Make sure this is a lease and check the state.", es: "Confirmar el contrato y el estado." },
  step_extract_label: { en: "Find parts", es: "Buscar partes" },
  step_extract_desc: { en: "Pull key dates, fees, and rules with exact quotes.", es: "Sacar rentas, cargos y citas exactas." },
  step_analyse_label: { en: "Match rules", es: "Comparar reglas" },
  step_analyse_desc: { en: "Compare each part to your state's rules.", es: "Comparar con las reglas de tu estado." },
  step_self_check_label: { en: "Double-check", es: "Revisar dos veces" },
  step_self_check_desc: { en: "Check every quote and law in code.", es: "Confirmar cada cita y ley en código." },
  step_score_label: { en: "Rank risk", es: "Medir riesgo" },
  step_score_desc: { en: "Mark each item high, medium, or low.", es: "Marcar riesgo alto, medio o bajo." },
  step_escalate_label: { en: "Flag for help", es: "Pedir ayuda" },
  step_escalate_desc: { en: "Mark big issues for a lawyer or legal aid.", es: "Marcar temas graves para ayuda legal." },
  step_output_label: { en: "Write report", es: "Crear reporte" },
  step_output_desc: { en: "Put everything in plain words.", es: "Escribir todo en palabras claras." },
  steps_summary_done: {
    en: "All 8 steps checked.",
    es: "Los 8 pasos están listos.",
  },
  steps_show_details: { en: "Show steps", es: "Ver pasos" },
  steps_hide_details: { en: "Hide steps", es: "Ocultar pasos" },

  /* ── Severity & FlagCard ── */
  sev_high: { en: "High", es: "Alto" },
  sev_medium: { en: "Medium", es: "Medio" },
  sev_low: { en: "Low", es: "Bajo" },
  sure_label: { en: "How sure we are", es: "Qué tan seguros estamos" },
  sure_high: { en: "High", es: "Alta" },
  sure_medium: { en: "Medium", es: "Media" },
  sure_low: { en: "Low", es: "Baja" },
  sure_high_tip: {
    en: "We matched exact words in your lease to a state rule.",
    es: "Encontramos palabras exactas en tu contrato y una regla estatal.",
  },
  sure_medium_tip: {
    en: "This looks close to a state rule. Check the exact words.",
    es: "Se parece a una regla estatal. Revisa las palabras exactas.",
  },
  sure_low_tip: {
    en: "We are not sure. Read this part of your lease closely.",
    es: "No estamos seguros. Lee bien esta parte del contrato.",
  },
  flag_show_why: { en: "Show why", es: "Ver por qué" },
  flag_hide_why: { en: "Hide details", es: "Ocultar detalles" },
  flag_quote_heading: { en: "In your lease", es: "En tu contrato" },
  flag_law_heading: { en: "The rule", es: "La regla" },
  flag_get_help_note: {
    en: "Get help. Talk to a lawyer or free legal aid before you act on this.",
    es: "Busca ayuda. Habla con un abogado o ayuda legal gratis antes de actuar.",
  },
  flag_status_unverified: {
    en: "We have not yet checked this rule against the law.",
    es: "Todavía no hemos revisado esta regla contra la ley.",
  },
  flag_status_verified: {
    en: "Checked against state law.",
    es: "Revisado contra la ley estatal.",
  },
  flag_status_corrected: {
    en: "Checked and updated against state law.",
    es: "Revisado y actualizado contra la ley estatal.",
  },
  flag_status_superseded: {
    en: "This rule was replaced by a newer law.",
    es: "Esta regla fue reemplazada por una ley más nueva.",
  },
  citation_view_rule: { en: "See the law", es: "Ver la ley" },
  citation_hide_rule: { en: "Hide the law", es: "Ocultar la ley" },

  /* ── Results Page ── */
  results_eyebrow: { en: "Your report", es: "Tu reporte" },
  results_demo_badge: { en: "Sample", es: "Ejemplo" },
  results_tile_flags: { en: "Things to check", es: "Cosas por revisar" },
  results_tile_missing: { en: "Missing", es: "Lo que falta" },
  results_tile_questions: { en: "Questions", es: "Preguntas" },
  results_tab_flags: { en: "Flags", es: "Alertas" },
  results_tab_terms: { en: "Key terms", es: "Datos clave" },
  results_tab_missing: { en: "Missing", es: "Falta" },
  results_tab_questions: { en: "Questions", es: "Preguntas" },
  results_tab_ask: { en: "Ask", es: "Preguntar" },
  results_copy: { en: "Copy", es: "Copiar" },
  results_copied: { en: "Copied", es: "Copiado" },
  results_print: { en: "Save PDF", es: "Guardar PDF" },
  results_report_wrong: { en: "Report a mistake", es: "Reportar error" },
  results_check_another: { en: "Check another lease", es: "Revisar otro contrato" },
  results_show_more: { en: "Show more", es: "Ver más" },
  results_show_less: { en: "Show less", es: "Ver menos" },
  results_section_flags: { en: "Things to look at", es: "Cosas para revisar" },
  results_section_terms: { en: "Key terms", es: "Datos clave" },
  results_section_missing: { en: "What is missing", es: "Lo que falta" },
  results_section_questions: { en: "Questions to ask", es: "Preguntas para hacer" },
  results_section_parents: { en: "For parents", es: "Para padres" },
  results_ask_heading: { en: "Ask about this lease", es: "Pregunta sobre este contrato" },
  results_empty_title: { en: "No report yet.", es: "Todavía no hay reporte." },
  results_empty_body: {
    en: "Upload a lease to see what looks risky.",
    es: "Sube un contrato para ver qué parece riesgoso.",
  },
  results_clean_title: { en: "No big problems found.", es: "No vimos problemas grandes." },
  results_clean_body: {
    en: "We checked your lease against your state's rules and saw no risky lines.",
    es: "Revisamos tu contrato con las reglas de tu estado y no vimos líneas riesgosas.",
  },
  results_not_lease_title: { en: "This does not look like a lease.", es: "Esto no parece un contrato de renta." },
  results_not_lease_body: {
    en: "Upload a home rental lease so we can check it.",
    es: "Sube un contrato de alquiler de vivienda para poder revisarlo.",
  },
  results_not_lease_cta: { en: "Upload a lease", es: "Subir un contrato" },
  results_wrong_state_title: { en: "Wrong state picked.", es: "Elegiste otro estado." },
  results_wrong_state_body: {
    en: "Your lease names a different state than the one you picked.",
    es: "Tu contrato menciona un estado distinto al que elegiste.",
  },
  results_wrong_state_cta: { en: "Pick the right state", es: "Elegir el estado correcto" },
  results_error_body: {
    en: "We could not finish checking your lease right now.",
    es: "No pudimos terminar de revisar tu contrato ahora.",
  },
  results_unreadable_title: { en: "We could not read this file.", es: "No pudimos leer este archivo." },
  results_unreadable_body: {
    en: "Upload a clear PDF, Word, or text copy instead.",
    es: "Sube una copia clara en PDF, Word o texto.",
  },
  results_unreadable_cta: { en: "Upload another file", es: "Subir otro archivo" },
  results_report_heading: { en: "Report a mistake", es: "Reportar un error" },
  results_report_note_label: { en: "What looked wrong?", es: "¿Qué se vio mal?" },
  results_report_include: {
    en: "Send this check so we can fix it (deleted in 30 days).",
    es: "Enviar esta revisión para corregirla (se borra en 30 días).",
  },
  results_report_submit: { en: "Send report", es: "Enviar" },
  results_report_sent: {
    en: "Thank you. Your note was sent.",
    es: "Gracias. Tu nota fue enviada.",
  },
  results_state_help_cta: { en: "See state rules and free help", es: "Ver reglas y ayuda gratis" },

  /* ── Ask Panel ── */
  ask_placeholder: {
    en: "Ask about deposits, entry, repairs, or late fees",
    es: "Pregunta sobre depósitos, entrada o reparaciones",
  },
  ask_label: { en: "Your question", es: "Tu pregunta" },
  ask_submit: { en: "Ask", es: "Preguntar" },
  ask_loading: { en: "Checking rules…", es: "Buscando reglas…" },
  ask_helper: {
    en: "Answers come only from rules on file for this state.",
    es: "Las respuestas vienen solo de las reglas de este estado.",
  },

  /* ── State Pages ── */
  states_title: { en: "State guides", es: "Guías por estado" },
  states_lead: {
    en: "527 renter rules across 56 states and territories, plus free legal help.",
    es: "527 reglas en 56 estados y territorios, más ayuda legal gratis.",
  },
  states_search_label: { en: "Find your state", es: "Busca tu estado" },
  states_search_placeholder: { en: "Type a state name", es: "Escribe un estado" },
  states_national_heading: { en: "National legal help", es: "Ayuda legal nacional" },
  states_national_desc: {
    en: "Free hotlines and guides for anyone in the US.",
    es: "Líneas y guías gratis en todo Estados Unidos.",
  },
  state_back_all: { en: "All states and territories", es: "Todos los estados y territorios" },
  state_rules_heading: { en: "Main rules", es: "Reglas principales" },
  state_show_all: { en: "Show all rules", es: "Ver todas las reglas" },
  state_show_less: { en: "Show fewer", es: "Ver menos" },
  state_show_more: { en: "Show {count} more", es: "Ver {count} más" },
  state_legalaid_heading: { en: "Free legal help", es: "Ayuda legal gratis" },
  state_programs_heading: { en: "Housing help", es: "Ayuda de vivienda" },
  state_law_checked_prefix: { en: "Checked against the law", es: "Revisado contra la ley" },
  state_law_checked_count: {
    en: "{checked} of {total} rules checked against the law",
    es: "{checked} de {total} reglas revisadas contra la ley",
  },
  state_rule_checked: { en: "Checked", es: "Revisada" },
  state_rule_unchecked: { en: "Not yet checked", es: "Aún sin revisar" },
  state_law_unchecked: {
    en: "We have not yet checked these rules against the law.",
    es: "Todavía no hemos revisado estas reglas contra la ley.",
  },

  /* ── Feedback / Error / Busy States ── */
  state_busy_title: { en: "Busy right now.", es: "Ocupado ahora." },
  state_busy_body: {
    en: "Too many checks are running. Wait a minute and try again.",
    es: "Hay muchas revisiones ahora. Espera un minuto y prueba otra vez.",
  },
  state_error_title: { en: "Something went wrong.", es: "Algo salió mal." },
  state_retry: { en: "Try again", es: "Intentar de nuevo" },
} as const;

export type TranslationKey = keyof typeof T;

export function useT(lang: Lang) {
  return function t(key: TranslationKey): string {
    return T[key][lang];
  };
}
