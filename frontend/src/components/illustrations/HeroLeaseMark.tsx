/**
 * Signature brand illustration:
 * A cream lease card with an ink outline and hard offset shadow, where one
 * risky clause line gets swept by a yellow highlighter and a burgundy warning
 * tag pops in. Strictly decorative (aria-hidden, no text nodes) so it adds
 * zero words to the Home hero word budget and respects prefers-reduced-motion.
 */
export function HeroLeaseMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 200"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {/* Hard offset shadow matching --shadow-card */}
      <rect x="26" y="18" width="176" height="168" rx="12" fill="var(--ink)" />

      {/* Main cream lease page */}
      <rect
        x="20"
        y="12"
        width="176"
        height="168"
        rx="12"
        fill="var(--paper)"
        stroke="var(--ink)"
        strokeWidth="3"
      />

      {/* Header bar + fold notch */}
      <rect x="36" y="28" width="66" height="10" rx="5" fill="var(--navy)" />
      <rect x="110" y="30" width="32" height="6" rx="3" fill="var(--ink)" opacity="0.18" />

      {/* Ordinary lease lines */}
      <rect x="36" y="50" width="136" height="7" rx="3.5" fill="var(--ink)" opacity="0.2" />
      <rect x="36" y="64" width="114" height="7" rx="3.5" fill="var(--ink)" opacity="0.2" />

      {/* Signature yellow highlighter sweep across the risky line */}
      <rect
        x="32"
        y="80"
        width="150"
        height="30"
        rx="6"
        fill="var(--sun)"
        className="ctl-svg-highlight-sweep"
      />
      <rect
        x="32"
        y="80"
        width="150"
        height="30"
        rx="6"
        stroke="var(--ink)"
        strokeWidth="2.2"
        strokeDasharray="4 4"
        opacity="0.35"
      />
      <rect x="42" y="88" width="108" height="6" rx="3" fill="var(--ink)" />
      <rect x="42" y="99" width="76" height="5" rx="2.5" fill="var(--burgundy)" />

      {/* Lower lease lines + signature squiggle */}
      <rect x="36" y="124" width="128" height="7" rx="3.5" fill="var(--ink)" opacity="0.2" />
      <rect x="36" y="138" width="92" height="7" rx="3.5" fill="var(--ink)" opacity="0.2" />
      <path
        d="M38 162 C50 155, 60 167, 74 159 C84 154, 94 164, 108 158"
        stroke="var(--action)"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Popping burgundy callout badge (top-right overlap) */}
      <g className="ctl-svg-tag-pop" transform="translate(154, 62)">
        {/* Shadow */}
        <rect x="4" y="4" width="88" height="54" rx="10" fill="var(--ink)" />
        {/* Card */}
        <rect
          x="0"
          y="0"
          width="88"
          height="54"
          rx="10"
          fill="var(--burgundy)"
          stroke="var(--ink)"
          strokeWidth="3"
        />
        {/* Warning triangle */}
        <path
          d="M23 14 L35 37 H11 Z"
          fill="var(--sun)"
          stroke="var(--ink)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M23 22 V29" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="23" cy="33.5" r="1.5" fill="var(--ink)" />
        {/* Graphic lines inside tag */}
        <rect x="44" y="18" width="32" height="6" rx="3" fill="var(--paper)" />
        <rect x="44" y="30" width="24" height="5" rx="2.5" fill="var(--sun)" />
      </g>
    </svg>
  );
}
