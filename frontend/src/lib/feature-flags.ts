/**
 * Compile-time feature flags for upcoming UI slots.
 * Flags that are OFF render nothing in the DOM.
 */
export const FEATURE_FLAGS = {
  /** Future "Email me a private link" box inside the report action block. */
  emailPrivateLink: false,
  /** Future product walkthrough video slot in the Home "What you get" section. */
  homeSampleVideo: false,
  /** Live "Ask about your state's rules" panel on results and state pages (OFF until live answers exist). */
  liveAsk: false,
} as const;
