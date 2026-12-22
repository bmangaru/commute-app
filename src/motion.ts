import { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

/**
 * One set of timings for every motion in the app, so everything moves alike.
 * Smooth and fluid: things glide to a stop. No springs, no bounce, no stretch at the edges.
 * Lift uses the same file, so the two apps feel the same.
 */

/** Starts quick, slows gently into place. */
export const EASE = Easing.out(Easing.cubic);

export const DUR = {
  /** Small things: a fade, a list item. */
  fast: 180,
  /** Pages and sheets. */
  base: 300,
  /** The longest a glide takes (a slow drag let go). */
  slow: 380,
};

/**
 * Marked 'worklet' because the sheet and page gestures call it on iOS's animation thread.
 * (Without it the app crashed the moment you let go of the Drive sheet: round 22b fix.)
 */
export function timing(duration: number = DUR.base) {
  'worklet';
  return { duration, easing: EASE };
}

/**
 * How long a sheet or page takes to glide the rest of the way after you let go.
 * A quick flick finishes faster than a slow drag; a short distance finishes faster than a long one.
 * `velocity` is in points per second (what gesture handler reports).
 */
export function glideMs(distance: number, velocity: number) {
  'worklet';
  const d = Math.abs(distance);
  const v = Math.abs(velocity);
  if (d < 1) return 0;
  // Time to cover the distance at the flick's speed (ease-out starts about 3× faster than average).
  const byFlick = v > 50 ? (3 * d * 1000) / v : DUR.slow;
  const byDistance = DUR.fast + (d / 600) * (DUR.slow - DUR.fast);
  return Math.round(Math.max(DUR.fast, Math.min(DUR.slow, byFlick, byDistance)));
}

/** A flick faster than this (points per second) decides open or closed by itself. */
export const FLICK = 500;

/** List rows: fade in when they appear, fade out when removed; the rows around them slide to close the gap. */
export const rowIn = FadeIn.duration(DUR.fast).easing(EASE);
export const rowOut = FadeOut.duration(DUR.fast).easing(EASE);
export const rowMove = LinearTransition.duration(DUR.base).easing(EASE);

/** A card or sheet that rises a little into place as a page opens. */
export const riseIn = FadeInDown.duration(DUR.base).easing(EASE);
