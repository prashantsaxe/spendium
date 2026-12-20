/** Shared motion constants for Framer Motion, mirroring the CSS motion tokens
 * in globals.css (transitions.dev scale). Durations in ms.
 *
 * Rules (Emil Kowalski / transitions.dev):
 * - Nothing triggered from the keyboard animates.
 * - Enter with ease-out-style curves; exits are faster than enters.
 * - Only transform and opacity (and a little blur) — never layout props.
 * - Framer is for layout, drag and list presence; everything else is CSS.
 * - prefers-reduced-motion is honoured globally via <MotionConfig>. */
import type { Easing, Transition } from 'framer-motion';

export const DURATION_STAGGER = 40;
export const DURATION_FAST = 150; // --duration-quick: closes, text swaps
export const DURATION_BASE = 250; // --duration-fast: opens, tab slides
export const DURATION_SLOW = 400; // --duration-slow: panels, reveals

/** --ease-smooth-out */
export const EASE: Easing = [0.22, 1, 0.36, 1];
/** iOS-style drawer curve for sheets and the copilot dock. */
export const EASE_DRAWER: Easing = [0.32, 0.72, 0, 1];
/** --ease-bounce: a small overshoot, for success marks only. */
export const EASE_BOUNCE: Easing = [0.34, 1.36, 0.64, 1];

export const enter: Transition = { duration: DURATION_BASE / 1000, ease: EASE };
export const exit: Transition = { duration: DURATION_FAST / 1000, ease: EASE };
