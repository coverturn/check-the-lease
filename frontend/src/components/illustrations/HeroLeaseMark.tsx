/**
 * Original brand-style hero illustration:
 * A cream lease page with a hard 4px ink offset shadow, one highlighted risky
 * line, and a burgundy warning badge. Strictly decorative (aria-hidden) so it
 * adds zero words to the Home hero word budget.
 */
export function HeroLeaseMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 150"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {/* Hard offset shadow matching --shadow-card */}
      <rect
        x="34"
        y="14"
        width="108"
        height="128"
        rx="10"
        fill="var(--ink)"
      />

      {/* Main cream lease page */}
      <rect
        x="28"
        y="8"
        width="108"
        height="128"
        rx="10"
        fill="var(--paper)"
        stroke="var(--ink)"
        strokeWidth="3"
      />

      {/* Top editorial accent bar */}
      <rect
        x="42"
        y="22"
        width="44"
        height="8"
        rx="4"
        fill="var(--navy)"
      />

      {/* Normal lease lines */}
      <rect x="42" y="40" width="80" height="6" rx="3" fill="var(--ink)" opacity="0.22" />
      <rect x="42" y="52" width="66" height="6" rx="3" fill="var(--ink)" opacity="0.22" />

      {/* Highlighted risky clause band */}
      <rect
        x="36"
        y="66"
        width="92"
        height="24"
        rx="6"
        fill="var(--tint-burgundy)"
        stroke="var(--burgundy)"
        strokeWidth="2.2"
      />
      <rect x="44" y="75" width="68" height="6" rx="3" fill="var(--burgundy)" />

      {/* Remaining lease lines + signature line */}
      <rect x="42" y="100" width="76" height="6" rx="3" fill="var(--ink)" opacity="0.22" />
      <rect x="42" y="112" width="52" height="6" rx="3" fill="var(--ink)" opacity="0.22" />
      <path
        d="M44 126 C52 121, 58 129, 66 124 C72 121, 78 127, 84 124"
        stroke="var(--action)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Warning mark badge with offset shadow */}
      <g transform="translate(114, 52)">
        <path
          d="M27 7 L51 49 Q53 53 48 53 L6 53 Q1 53 3 49 Z"
          fill="var(--ink)"
        />
        <path
          d="M24 3 L48 45 Q50 49 45 49 L3 49 Q-2 49 0 45 Z"
          fill="var(--burgundy)"
          stroke="var(--ink)"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M24 18 V32"
          stroke="var(--paper)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="24" cy="40" r="2.6" fill="var(--paper)" />
      </g>
    </svg>
  );
}
