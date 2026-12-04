import type { Lang } from "@/contexts/LanguageContext";

export const T = {
  /* ── Navigation ── */
  nav_state_guides: {
    en: "State rules",
    es: "Reglas por estado",
  },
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
  footer_state_guides: {
    en: "State rules",
    es: "Reglas por estado",
  },
  footer_sample_report: {
    en: "Sample report",
    es: "Reporte de ejemplo",
  },
  footer_how_it_works: { en: "How it works", es: "Cómo funciona" },
  footer_how_its_built: { en: "How it's built", es: "Cómo está hecho" },
  footer_build_log: {
    en: "Build log",
    es: "Registro",
  },
  footer_about: { en: "About", es: "Acerca de" },
  footer_privacy: { en: "Privacy", es: "Privacidad" },
  footer_terms: { en: "Terms", es: "Términos" },
  footer_usage_counts: { en: "Usage counts", es: "Conteo de uso" },
  footer_tagline: {
    en: "Check your lease. Free. No account.",
    es: "Revisa tu contrato. Gratis. Sin cuenta.",
  },
  footer_copyright: {
    en: "© 2026 Check the Lease.",
    es: "© 2026 Check the Lease.",
  },

  /* ── Legal Notice ── */
  notice_title: { en: "Information, not legal advice.", es: "Información, no asesoría legal." },
  notice_body: {
    en: "We are not a law firm. For advice, talk to a lawyer or free legal aid.",
    es: "No somos un bufete de abogados. Para asesoría, habla con un abogado o con ayuda legal gratis.",
  },

  /* ── Consent Banner ── */
  consent_title: {
    en: "Help us improve?",
    es: "¿Nos ayudas a mejorar?",
  },
  consent_body: {
    en: "Can we count how people use this site? We do not include your lease text.",
    es: "¿Podemos contar cómo se usa este sitio? No incluimos el texto de tu contrato.",
  },
  consent_accept: { en: "Allow", es: "Permitir" },
  consent_reject: { en: "No thanks", es: "No, gracias" },

  /* ── Home: Hero & Product Sections ── */
  home_h1_line1: { en: "Check your lease.", es: "Revisa tu contrato." },
  home_lead: {
    en: "Upload it. See what breaks your state's rules, in plain words.",
    es: "Súbelo. Mira qué rompe las reglas de tu estado, en palabras simples.",
  },
  home_cta: { en: "Check my lease", es: "Revisar mi contrato" },
  home_sample_link: {
    en: "See the full sample report",
    es: "Ver el reporte de ejemplo completo",
  },
  home_example_label: {
    en: "Example",
    es: "Ejemplo",
  },
  home_what_you_get_heading: {
    en: "What you get",
    es: "Lo que obtienes",
  },
  home_what_we_check_heading: {
    en: "What we check",
    es: "Qué revisamos",
  },
  home_topic_deposit: { en: "Deposit", es: "Depósito" },
  home_topic_entry: { en: "Entry", es: "Entrada" },
  home_topic_repairs: { en: "Repairs", es: "Reparaciones" },
  home_topic_late_fees: { en: "Late fees", es: "Cargos por atraso" },
  home_topic_ending: { en: "Ending the lease", es: "Terminar el contrato" },
  home_topic_eviction: { en: "Eviction notice", es: "Aviso de desalojo" },
  home_who_heading: { en: "Who it is for", es: "Para quién es" },
  home_who_line: { en: "Before you sign or after.", es: "Antes o después de firmar." },
  home_who_renter_title: { en: "Renting", es: "Inquilinos" },
  home_who_renter_body: {
    en: "Spot unfair lines, learn your state rules, and get clear questions to ask.",
    es: "Detecta líneas injustas, conoce las reglas de tu estado y obtén preguntas claras.",
  },
  home_who_landlord_title: { en: "Landlord", es: "Dueños" },
  home_who_landlord_body: {
    en: "Spot lines that may not match state rules so you can review them with a lawyer.",
    es: "Detecta líneas que pueden no coincidir con las reglas para revisarlas con un abogado.",
  },
  home_trust_heading: { en: "Why trust it", es: "Por qué confiar" },
  home_trust_1: { en: "We do not keep your file.", es: "No guardamos tu archivo." },
  home_trust_2: { en: "Every rule links to the law.", es: "Cada regla enlaza a la ley." },
  home_trust_3: { en: "Information, not legal advice.", es: "Información, no consejo legal." },
  home_faq_heading: { en: "Common questions", es: "Preguntas comunes" },
  home_faq_1_q: { en: "Is it free?", es: "¿Es gratis?" },
  home_faq_1_a: {
    en: "Yes. There is no fee and no account to make.",
    es: "Sí. No cuesta nada y no necesitas crear una cuenta.",
  },
  home_faq_2_q: { en: "Do you keep my lease?", es: "¿Guardan mi contrato?" },
  home_faq_2_a: {
    en: "No. We read your file to make your report and do not keep it.",
    es: "No. Leemos tu archivo para hacer tu reporte y no lo guardamos.",
  },
  home_faq_3_q: { en: "Is this legal advice?", es: "¿Esto es consejo legal?" },
  home_faq_3_a: {
    en: "No. This is plain information. For legal advice, talk to a lawyer or free legal aid.",
    es: "No. Es información simple. Para consejo legal, habla con un abogado o ayuda legal gratis.",
  },
  home_faq_4_q: {
    en: "I already signed, can I still use it?",
    es: "Ya firmé, ¿aún puedo usarlo?",
  },
  home_faq_4_a: {
    en: "Yes. Signing does not change what the law says. Get free legal help before you act.",
    es: "Sí. Firmar no cambia lo que dice la ley. Busca ayuda legal gratis antes de actuar.",
  },
  home_faq_5_q: {
    en: "I am a landlord, can I use it?",
    es: "Soy dueño, ¿puedo usarlo?",
  },
  home_faq_5_a: {
    en: "Yes. It flags lines that may not match state rules so you can check them with a lawyer.",
    es: "Sí. Señala líneas que pueden no coincidir con las reglas para revisarlas con un abogado.",
  },
  home_closing_heading: {
    en: "Ready to check your lease?",
    es: "¿Listo para revisar tu contrato?",
  },
  state_law_unchecked_title: {
    en: "Not confirmed yet",
    es: "Sin confirmar",
  },
  home_quiet: {
    en: "Free. No account. File not kept.",
    es: "Gratis. Sin cuenta. No guardamos tu archivo.",
  },

  /* ── Home: How it works (3 steps) ── */
  home_how_heading: { en: "How it works", es: "Cómo funciona" },
  home_step1_title: { en: "Pick your state", es: "Elige tu estado" },
  home_step2_title: { en: "Upload your lease", es: "Sube tu contrato" },
  home_step3_title: {
    en: "See what looks risky",
    es: "Ve qué puede ser riesgoso",
  },

  /* ── Home: Map ── */
  home_map_heading: {
    en: "Find your state",
    es: "Busca tu estado",
  },
  home_map_sub: {
    en: "Tap your state.",
    es: "Toca tu estado.",
  },
  map_territories_label: {
    en: "DC and territories",
    es: "DC y territorios",
  },
  map_hover_hint: {
    en: "Tap to see rules",
    es: "Toca para ver reglas",
  },
  map_legend_label: {
    en: "Map key",
    es: "Clave del mapa",
  },
  coverage_status_confirmed: {
    en: "Confirmed",
    es: "Confirmado",
  },
  coverage_status_checking: {
    en: "Being checked",
    es: "En revisión",
  },

  /* ── Check Flow (/check, <= 30 words per step) ── */
  check_step_of: { en: "of 3", es: "de 3" },
  check_step_of_4: { en: "of 4", es: "de 4" },
  check_q_signed_heading: { en: "Have you signed it?", es: "¿Ya lo firmaste?" },
  check_q_signed_no: { en: "Not yet", es: "Todavía no" },
  check_q_signed_yes: { en: "Already signed", es: "Ya lo firmé" },
  check_q_role_heading: { en: "Who are you?", es: "¿Quién eres?" },
  check_q_role_renter: { en: "I am renting", es: "Estoy rentando" },
  check_q_role_landlord: { en: "I am the landlord", es: "Soy el dueño" },
  check_step_word: { en: "Step", es: "Paso" },
  check_step_name_1: { en: "State", es: "Estado" },
  check_step_name_2: { en: "Upload", es: "Subir" },
  check_step_name_3: { en: "Details", es: "Detalles" },
  check_s1_heading: { en: "Which state is the home in?", es: "¿En qué estado está la casa?" },
  check_s1_search: { en: "Search state", es: "Buscar estado" },
  check_s1_placeholder: { en: "Type a state name", es: "Escribe un estado" },
  check_s1_err: {
    en: "Pick a state first.",
    es: "Elige un estado primero.",
  },

  check_s2_heading: { en: "Upload your lease.", es: "Sube tu contrato." },
  check_s2_hint: { en: "PDF, Word or text.", es: "PDF, Word o texto." },
  check_s2_paper_tip: {
    en: "Paper only? Scan with Notes or Files.",
    es: "¿Solo en papel? Escanéalo en Notas o Archivos.",
  },
  check_s2_sample: {
    en: "Try our sample lease",
    es: "Prueba un contrato de ejemplo",
  },
  check_unchecked_guide: {
    en: "We have not confirmed {state}'s rules yet. Use the report as a rough guide.",
    es: "Todavía no confirmamos las reglas de {state}. Usa el reporte como guía.",
  },
  check_s2_err_missing: {
    en: "Add your lease first.",
    es: "Sube tu contrato primero.",
  },

  check_s3_heading: {
    en: "A bit about you.",
    es: "Un poco sobre ti.",
  },
  check_s3_role_label: { en: "I am the", es: "Yo soy" },
  check_s3_stage_label: { en: "The lease is", es: "El contrato está" },
  check_persp_renter: { en: "Renter", es: "Inquilino" },
  check_persp_landlord: { en: "Landlord", es: "Dueño" },
  check_stage_before: {
    en: "Not signed",
    es: "Sin firmar",
  },
  check_stage_already: {
    en: "Signed",
    es: "Ya firmé",
  },
  check_opt_parent: {
    en: "I have kids",
    es: "Tengo niños",
  },
  check_opt_aid: {
    en: "I get rent help",
    es: "Recibo ayuda de renta",
  },
  check_opt_student: {
    en: "Student",
    es: "Estudiante",
  },
  check_opt_other: { en: "For someone else", es: "Para otra persona" },

  check_back: { en: "Back", es: "Atrás" },
  check_next: { en: "Next", es: "Siguiente" },
  check_submit: { en: "Check my lease", es: "Revisar mi contrato" },

  check_progress_1: { en: "Reading your lease", es: "Leyendo tu contrato" },
  check_progress_2_prefix: { en: "Finding the rules for", es: "Buscando reglas para" },
  check_progress_3: {
    en: "Checking each part",
    es: "Revisando cada parte",
  },
  check_progress_4: {
    en: "Almost done",
    es: "Casi listo",
  },
  check_progress_wait: {
    en: "Keep this page open.",
    es: "Deja esta página abierta.",
  },
  check_progress_slow: {
    en: "Taking longer than usual. You can wait or cancel.",
    es: "Tarda más de lo normal. Puedes esperar o cancelar.",
  },
  check_cancel: { en: "Cancel", es: "Cancelar" },
  check_place_unsupported: {
    en: "We do not cover that place yet. Pick a state or territory below.",
    es: "Todavía no cubrimos ese lugar. Elige un estado o territorio abajo.",
  },

  /* ── FileDrop ── */
  filedrop_label: { en: "Lease file", es: "Archivo del contrato" },
  filedrop_prompt: { en: "Choose your lease file", es: "Elige el archivo de tu contrato" },
  filedrop_hint: { en: "PDF, Word or text.", es: "PDF, Word o texto." },
  filedrop_drop_now: { en: "Drop file now", es: "Suelta el archivo" },
  filedrop_remove: { en: "Remove file", es: "Quitar archivo" },
  filedrop_err_type: {
    en: "We can't read that file type. Use PDF, Word or text.",
    es: "No podemos leer ese tipo de archivo. Usa PDF, Word o texto.",
  },
  filedrop_err_size: {
    en: "That file is too big. The limit is 25 MB.",
    es: "Ese archivo es muy grande. El límite es 25 MB.",
  },
  filedrop_err_missing: {
    en: "Add your lease first.",
    es: "Sube tu contrato primero.",
  },

  /* ── Severity & FlagCard ── */
  sev_high: {
    en: "High risk",
    es: "Riesgo alto",
  },
  sev_medium: {
    en: "Medium risk",
    es: "Riesgo medio",
  },
  sev_low: {
    en: "Low risk",
    es: "Riesgo bajo",
  },
  sure_label: {
    en: "Match",
    es: "Coincidencia",
  },
  sure_high: {
    en: "Exact wording match",
    es: "Coincide palabra por palabra",
  },
  sure_medium: {
    en: "Close match",
    es: "Coincidencia cercana",
  },
  sure_low: {
    en: "Rough match, double-check this line",
    es: "Coincidencia aproximada, revisa esta línea",
  },
  sure_high_tip: {
    en: "These exact words are in your lease.",
    es: "Estas palabras exactas están en tu contrato.",
  },
  sure_medium_tip: {
    en: "This is close to a state rule. Read the exact words.",
    es: "Se parece a una regla del estado. Lee las palabras exactas.",
  },
  sure_low_tip: {
    en: "We are not sure about this one. Read this part closely.",
    es: "No estamos seguros de esta. Lee bien esta parte.",
  },
  flag_show_why: { en: "Show why", es: "Ver por qué" },
  flag_hide_why: {
    en: "Hide why",
    es: "Ocultar por qué",
  },
  flag_quote_heading: { en: "Your lease says", es: "Tu contrato dice" },
  flag_law_heading: { en: "The law says", es: "La ley dice" },
  flag_cost_heading: { en: "What it could cost", es: "Lo que podría costarte" },
  flag_what_to_do_heading: { en: "What to do", es: "Qué hacer" },
  flag_what_this_means: { en: "What this means", es: "Qué significa esto" },
  flag_what_you_can_do: { en: "What to do", es: "Qué hacer" },
  flag_default_renter_action: {
    en: "Ask for this line to be changed or removed.",
    es: "Pide que cambien o quiten esta línea.",
  },
  flag_signed_renter_action: {
    en: "Signing does not change what the law says. Get free legal help before you act.",
    es: "Firmar no cambia lo que dice la ley. Busca ayuda legal gratis antes de actuar.",
  },
  flag_landlord_action: {
    en: "This clause may not match the law. Check it with a lawyer before you rely on it.",
    es: "Esta cláusula podría no coincidir con la ley. Revísala con un abogado antes de usarla.",
  },
  flag_status_unverified_tag: { en: "Not confirmed", es: "Sin confirmar" },
  flag_get_help_note: {
    en: "Get help before you act on this one.",
    es: "Busca ayuda antes de actuar.",
  },
  flag_status_unverified: {
    en: "Not confirmed yet. We have not compared this rule with the law's text.",
    es: "Sin confirmar. No hemos comparado esta regla con el texto de la ley.",
  },
  flag_status_verified: {
    en: "Rule confirmed.",
    es: "Regla confirmada.",
  },
  flag_status_corrected: {
    en: "Rule confirmed.",
    es: "Regla confirmada.",
  },
  flag_status_superseded: {
    en: "This rule has changed. Ask free legal aid.",
    es: "Esta regla cambió. Pregunta a ayuda legal gratis.",
  },
  citation_view_rule: { en: "See the law", es: "Ver la ley" },
  citation_hide_rule: { en: "Hide the law", es: "Ocultar la ley" },
  rule_full_heading: { en: "Full rule", es: "Regla completa" },
  rule_quotes_heading: { en: "The law's own words", es: "Palabras exactas de la ley" },
  rule_official_link: { en: "Read the official page", es: "Leer la página oficial" },
  rule_last_checked: { en: "Last checked", es: "Última revisión" },
  rule_changes_on: {
    en: "This rule changes on {date}.",
    es: "Esta regla cambia el {date}.",
  },

  /* ── Results Page ── */
  results_eyebrow: { en: "Your report", es: "Tu reporte" },
  results_demo_badge: {
    en: "Sample report",
    es: "Reporte de ejemplo",
  },
  results_tile_flags: {
    en: "To check",
    es: "Por revisar",
  },
  results_tile_missing: { en: "Missing", es: "Lo que falta" },
  results_tile_questions: {
    en: "To ask",
    es: "Para preguntar",
  },
  results_tab_flags: {
    en: "To check",
    es: "Por revisar",
  },
  results_tab_terms: {
    en: "Key facts",
    es: "Datos clave",
  },
  results_tab_missing: { en: "Missing", es: "Falta" },
  results_tab_questions: {
    en: "To ask",
    es: "Preguntas",
  },
  results_tab_ask: { en: "Ask", es: "Preguntar" },
  results_copy: { en: "Copy", es: "Copiar" },
  results_copied: { en: "Copied", es: "Copiado" },
  results_print: {
    en: "Save as PDF",
    es: "Guardar PDF",
  },
  results_report_wrong: { en: "Report a mistake", es: "Reportar error" },
  results_check_another: { en: "Check another lease", es: "Revisar otro contrato" },
  results_show_more: { en: "Show more", es: "Ver más" },
  results_show_less: { en: "Show less", es: "Ver menos" },
  results_section_flags: {
    en: "Things to check",
    es: "Cosas por revisar",
  },
  results_section_terms: {
    en: "Your lease at a glance",
    es: "Tu contrato de un vistazo",
  },
  results_section_missing: {
    en: "Missing from the lease",
    es: "Lo que falta en el contrato",
  },
  results_actions_heading: {
    en: "Next steps",
    es: "Siguientes pasos",
  },
  results_section_questions: { en: "Questions to ask", es: "Preguntas para hacer" },
  results_section_parents: {
    en: "If you have kids",
    es: "Si tienes niños",
  },
  results_ask_heading: {
    en: "Ask about your state's rules",
    es: "Pregunta sobre las reglas de tu estado",
  },
  results_empty_title: {
    en: "No report here.",
    es: "No hay reporte aquí.",
  },
  results_empty_body: {
    en: "We do not save reports. Check your lease again to see one.",
    es: "No guardamos reportes. Revisa tu contrato otra vez para ver uno.",
  },
  results_clean_title: {
    en: "We did not flag anything.",
    es: "No marcamos nada.",
  },
  results_clean_body: {
    en: "We can miss things, so read your full lease carefully.",
    es: "Podemos pasar cosas por alto, así que lee todo tu contrato con cuidado.",
  },
  results_not_lease_title: { en: "This does not look like a lease.", es: "Esto no parece un contrato de renta." },
  results_not_lease_body: {
    en: "We only check home rental leases.",
    es: "Solo revisamos contratos de renta de casas.",
  },
  results_not_lease_cta: {
    en: "Try another file",
    es: "Probar otro archivo",
  },
  results_wrong_state_title: {
    en: "The state does not match.",
    es: "El estado no coincide.",
  },
  results_wrong_state_body: {
    en: "Pick the state in your lease and try again.",
    es: "Elige el estado de tu contrato y prueba otra vez.",
  },
  results_wrong_state_cta: {
    en: "Change state",
    es: "Cambiar estado",
  },
  results_error_body: {
    en: "We could not finish your check.",
    es: "No pudimos terminar tu revisión.",
  },
  results_unreadable_title: { en: "We could not read this file.", es: "No pudimos leer este archivo." },
  results_unreadable_body: {
    en: "Try a clearer PDF, Word, or text file.",
    es: "Prueba con un PDF, Word o texto más claro.",
  },
  results_unreadable_cta: {
    en: "Try another file",
    es: "Probar otro archivo",
  },
  results_unsupported_place_title: {
    en: "We do not cover that place yet.",
    es: "Todavía no cubrimos ese lugar.",
  },
  results_unsupported_place_body: {
    en: "Pick a US state or territory and try again.",
    es: "Elige un estado o territorio de EE. UU. y prueba otra vez.",
  },
  results_report_heading: { en: "Report a mistake", es: "Reportar un error" },
  results_report_note_label: {
    en: "What did we get wrong?",
    es: "¿Qué está mal?",
  },
  results_report_include: {
    en: "Send my report too. We delete it in 30 days.",
    es: "Enviar mi reporte también. Lo borramos en 30 días.",
  },
  results_report_submit: {
    en: "Send",
    es: "Enviar",
  },
  results_report_sent: {
    en: "Thanks. We got it.",
    es: "Gracias. La recibimos.",
  },
  results_state_help_cta: {
    en: "Find free legal help",
    es: "Buscar ayuda legal gratis",
  },

  /* ── Ask Panel ── */
  ask_placeholder: {
    en: "Ask about deposits, entry, repairs, or late fees",
    es: "Pregunta sobre depósitos, entrada o reparaciones",
  },
  ask_label: { en: "Your question", es: "Tu pregunta" },
  ask_submit: { en: "Ask", es: "Preguntar" },
  ask_loading: {
    en: "Looking…",
    es: "Buscando…",
  },
  ask_helper: {
    en: "Answers use the state rules we have. They can be wrong.",
    es: "Las respuestas usan las reglas del estado que tenemos. Pueden fallar.",
  },
  ask_mock_disabled: {
    en: "Live answers switch on at launch.",
    es: "Las respuestas en vivo se activan al lanzar.",
  },
  results_unconfirmed_banner: {
    en: "Some rules in this report are not confirmed yet. Get free legal help before you act.",
    es: "Algunas reglas de este reporte están sin confirmar. Busca ayuda legal gratis antes de actuar.",
  },
  results_msg_edit_label: {
    en: "Edit your message before copying",
    es: "Edita tu mensaje antes de copiarlo",
  },

  /* ── State Pages ── */
  states_title: {
    en: "State rules",
    es: "Reglas por estado",
  },
  states_lead: {
    en: "Renter rules and free legal help for every state.",
    es: "Reglas para inquilinos y ayuda legal gratis en cada estado.",
  },
  states_search_label: { en: "Find your state", es: "Busca tu estado" },
  states_search_placeholder: { en: "Type a state name", es: "Escribe un estado" },
  states_national_heading: {
    en: "Free help anywhere in the US",
    es: "Ayuda gratis en todo Estados Unidos",
  },
  states_national_desc: {
    en: "Free hotlines and guides for anyone in the US.",
    es: "Líneas y guías gratis en todo Estados Unidos.",
  },
  state_back_all: {
    en: "All states and territories",
    es: "Todos los estados y territorios",
  },
  state_rules_heading: {
    en: "Renter rules",
    es: "Reglas para inquilinos",
  },
  state_show_all: { en: "Show all rules", es: "Ver todas las reglas" },
  state_show_less: {
    en: "Show less",
    es: "Ver menos",
  },
  state_show_more: { en: "Show {count} more", es: "Ver {count} más" },
  state_legalaid_heading: { en: "Free legal help", es: "Ayuda legal gratis" },
  state_programs_heading: { en: "Housing help", es: "Ayuda de vivienda" },
  state_law_checked_prefix: {
    en: "Rules confirmed",
    es: "Reglas confirmadas",
  },
  state_law_checked_count: {
    en: "{checked} of {total} rules confirmed",
    es: "{checked} de {total} reglas confirmadas",
  },
  state_rule_checked: {
    en: "Confirmed",
    es: "Confirmada",
  },
  state_rule_provisional_badge: {
    en: "Provisional",
    es: "En revisión final",
  },
  state_rule_provisional_note: {
    en: "Checked against the official law text. Final review pending.",
    es: "Comparada con el texto oficial de la ley. Falta revisión final.",
  },
  state_rule_unchecked: {
    en: "Not confirmed yet",
    es: "Sin confirmar",
  },
  state_rule_retired: {
    en: "Retired",
    es: "Retirada",
  },
  state_confirmed_only_count: {
    en: "{count} rules confirmed",
    es: "{count} reglas confirmadas",
  },
  state_confirmed_only_one: {
    en: "1 rule confirmed",
    es: "1 regla confirmada",
  },
  state_confirmed_none: {
    en: "We are still checking the rules for {place}.",
    es: "Todavía estamos revisando las reglas de {place}.",
  },
  state_see_legal_help: {
    en: "See free legal help",
    es: "Ver ayuda legal gratis",
  },
  state_law_unchecked: {
    en: "We have not matched these rules to the law yet. Get free legal help before you act.",
    es: "Todavía no comparamos estas reglas con la ley. Busca ayuda legal gratis antes de actuar.",
  },

  /* ── Feedback / Error / Busy States ── */
  state_busy_title: {
    en: "We are busy.",
    es: "Estamos ocupados.",
  },
  state_busy_body: {
    en: "Try again in a minute.",
    es: "Prueba en un minuto.",
  },
  state_error_title: { en: "Something went wrong.", es: "Algo salió mal." },
  err_network: {
    en: "We could not connect. Check your internet and try again.",
    es: "No pudimos conectar. Revisa tu internet y prueba otra vez.",
  },
  err_server: {
    en: "Something went wrong. Try again.",
    es: "Algo salió mal. Prueba otra vez.",
  },
  check_s2_keep: { en: "We do not keep your file.", es: "No guardamos tu archivo." },
  results_save_note: {
    en: "We do not save this report. Save a copy before you leave.",
    es: "No guardamos este reporte. Guarda una copia antes de salir.",
  },
  results_msg_cta: { en: "Copy message", es: "Copiar mensaje" },
  results_msg_landlord_cta: {
    en: "Copy notes for my lawyer",
    es: "Copiar notas para mi abogado",
  },
  results_msg_landlord_edit_label: {
    en: "Notes for yourself or your lawyer",
    es: "Notas para ti o para tu abogado",
  },
  results_msg_landlord_intro_checked: {
    en: "Notes for my lawyer on this {place} lease (rules last checked {date}):",
    es: "Notas para mi abogado sobre este contrato de {place} (reglas revisadas el {date}):",
  },
  results_msg_landlord_intro_unchecked: {
    en: "Notes for my lawyer on this {place} lease (rules not confirmed yet):",
    es: "Notas para mi abogado sobre este contrato de {place} (reglas sin confirmar todavía):",
  },
  results_msg_landlord_close: {
    en: "Check these clauses with a lawyer before relying on them.",
    es: "Revisa estas cláusulas con un abogado antes de usarlas.",
  },
  results_msg_signed_intro_checked: {
    en: "Hi. I have a few questions about my {place} lease (rules last checked {date}):",
    es: "Hola. Tengo unas preguntas sobre mi contrato de {place} (reglas revisadas el {date}):",
  },
  results_msg_signed_intro_unchecked: {
    en: "Hi. I have a few questions about my {place} lease (rules not confirmed yet):",
    es: "Hola. Tengo unas preguntas sobre mi contrato de {place} (reglas sin confirmar todavía):",
  },
  results_msg_intro: {
    en: "Hi. I have a few questions about the lease:",
    es: "Hola. Tengo unas preguntas sobre el contrato:",
  },
  results_msg_intro_checked: {
    en: "Hi. I have a few questions about this {place} lease (rules last checked {date}):",
    es: "Hola. Tengo unas preguntas sobre este contrato de {place} (reglas revisadas el {date}):",
  },
  results_msg_intro_unchecked: {
    en: "Hi. I have a few questions about this {place} lease (rules not confirmed yet):",
    es: "Hola. Tengo unas preguntas sobre este contrato de {place} (reglas sin confirmar todavía):",
  },
  results_print_checked_meta: {
    en: "{place} · Last checked {date}",
    es: "{place} · Última revisión: {date}",
  },
  results_print_unchecked_meta: {
    en: "{place} · Rules not confirmed yet",
    es: "{place} · Reglas sin confirmar",
  },
  results_loading_title: {
    en: "Loading your report.",
    es: "Cargando tu reporte.",
  },
  results_slow_body: {
    en: "The connection is slow. Keep waiting or try again.",
    es: "La conexión está lenta. Sigue esperando o prueba otra vez.",
  },
  results_msg_thanks: { en: "Thank you.", es: "Gracias." },
  flag_get_help_link: { en: "Find free legal help", es: "Buscar ayuda legal gratis" },
  state_retry: { en: "Try again", es: "Intentar de nuevo" },
  action_dismiss: { en: "Dismiss", es: "Cerrar" },
  error_boundary_body: {
    en: "This page hit a snag. Try again or go back home.",
    es: "Esta página tuvo un fallo. Prueba otra vez o vuelve al inicio.",
  },
  not_found_title: {
    en: "Page not found.",
    es: "Página no encontrada.",
  },
  not_found_body: {
    en: "Go back home or start a lease check.",
    es: "Vuelve al inicio o revisa un contrato.",
  },
  not_found_back_home: {
    en: "Back home",
    es: "Ir al inicio",
  },
  state_not_found_title: {
    en: "We could not find that place.",
    es: "No encontramos ese lugar.",
  },
  state_not_found_body: {
    en: "Pick one from the list.",
    es: "Elige uno de la lista.",
  },

  /* ── Page Meta Titles & Descriptions ── */
  meta_home_title: {
    en: "Check the Lease · Check your lease",
    es: "Check the Lease · Revisa tu contrato",
  },
  meta_home_desc: {
    en: "We read your lease and show you what looks risky using your state's rules. Free, no account, not stored.",
    es: "Leemos tu contrato y te mostramos qué puede ser riesgoso con las reglas de tu estado. Gratis y sin cuenta.",
  },
  meta_check_title: {
    en: "Check my lease · Check the Lease",
    es: "Revisar mi contrato · Check the Lease",
  },
  meta_check_desc: {
    en: "Pick your state, upload your lease, and see what looks risky.",
    es: "Elige tu estado, sube tu contrato y revisa las partes riesgosas.",
  },
  meta_states_title: {
    en: "State rules and free legal help · Check the Lease",
    es: "Reglas por estado y ayuda gratis · Check the Lease",
  },
  meta_state_title: {
    en: "{place} renter rules · Check the Lease",
    es: "Reglas de renta en {place} · Check the Lease",
  },
  meta_state_desc: {
    en: "Renter rules and free legal help in {place}.",
    es: "Reglas para inquilinos y ayuda legal gratis en {place}.",
  },
  meta_state_not_found_title: {
    en: "Place not found · Check the Lease",
    es: "Lugar no encontrado · Check the Lease",
  },
  meta_results_title: {
    en: "Your {place} lease report · Check the Lease",
    es: "Tu reporte de contrato de {place} · Check the Lease",
  },
  meta_results_generic_title: {
    en: "Your lease report · Check the Lease",
    es: "Tu reporte de contrato · Check the Lease",
  },
  meta_results_desc: {
    en: "See what looks risky in your lease, what is missing, and questions to ask.",
    es: "Ve las partes riesgosas de tu contrato, lo que falta y preguntas para hacer.",
  },
  meta_how_it_works_title: {
    en: "How it works · Check the Lease",
    es: "Cómo funciona · Check the Lease",
  },
  meta_how_it_works_desc: {
    en: "How Check the Lease reads your lease and shows what looks risky.",
    es: "Cómo Check the Lease lee tu contrato y muestra qué se ve riesgoso.",
  },
  meta_how_its_built_title: {
    en: "For developers · How Check the Lease is built",
    es: "Para desarrolladores · Cómo está hecho Check the Lease",
  },
  meta_how_its_built_desc: {
    en: "How Check the Lease is built, checked, and tested.",
    es: "Cómo está hecho, revisado y probado Check the Lease.",
  },
  meta_about_title: {
    en: "About · Check the Lease",
    es: "Acerca de · Check the Lease",
  },
  meta_about_desc: {
    en: "Why Check the Lease was made. A free lease check for US renters.",
    es: "Por qué hicimos Check the Lease. Una revisión de contratos gratis para inquilinos en Estados Unidos.",
  },
  meta_build_log_title: {
    en: "Build log · Check the Lease",
    es: "Registro · Check the Lease",
  },
  meta_build_log_desc: {
    en: "Dated notes on how Check the Lease 2.0 was built, what broke, and what we fixed.",
    es: "Notas con fecha sobre cómo hicimos Check the Lease 2.0, qué falló y cómo lo arreglamos.",
  },
  meta_privacy_title: {
    en: "Privacy Policy · Check the Lease",
    es: "Política de privacidad · Check the Lease",
  },
  meta_privacy_desc: {
    en: "How Check the Lease handles uploaded files and privacy.",
    es: "Cómo Check the Lease maneja los archivos subidos y la privacidad.",
  },
  meta_terms_title: {
    en: "Terms of Use · Check the Lease",
    es: "Términos de uso · Check the Lease",
  },
  meta_terms_desc: {
    en: "Terms of use for Check the Lease. Information, not legal advice.",
    es: "Términos de uso de Check the Lease. Información, no asesoría legal.",
  },
  meta_not_found_title: {
    en: "Page not found · Check the Lease",
    es: "Página no encontrada · Check the Lease",
  },
  meta_not_found_desc: {
    en: "We could not find that page on Check the Lease.",
    es: "No pudimos encontrar esa página en Check the Lease.",
  },
} as const;

export type TranslationKey = keyof typeof T;

export function useT(lang: Lang) {
  return function t(key: TranslationKey): string {
    return T[key][lang];
  };
}
