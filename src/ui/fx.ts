// Lightweight one-shot animation helpers (Web Animations API).
//
// Rules that keep the browser smooth:
// - Only `transform` and `opacity` are animated, so work stays on the compositor.
// - Nothing loops forever; every effect runs once and cleans up after itself.
// - Effects are triggered from effects/handlers, never by re-rendering React trees.
// - `prefers-reduced-motion: reduce` and environments without `Element.animate`
//   (JSDOM tests) skip animation entirely.

import { useEffect, useRef } from 'react';
import type { CardColor } from '@/game/types';
import { trainCardStyle } from './svgArt';

const EASE_OUT = 'cubic-bezier(0.22, 0.78, 0.28, 1)';

export function canAnimate(): boolean {
  if (typeof window === 'undefined' || typeof Element === 'undefined') return false;
  if (typeof Element.prototype.animate !== 'function') return false;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  return true;
}

/** Pulse an element whenever `value` changes (up = lift, down = brief dip). Transform-only. */
export function useValuePulse<T extends HTMLElement = HTMLElement>(value: number) {
  const ref = useRef<T | null>(null);
  const prev = useRef(value);
  useEffect(() => {
    const delta = value - prev.current;
    prev.current = value;
    if (delta === 0 || !ref.current || !canAnimate()) return;
    ref.current.animate(
      [
        { transform: 'scale(1)' },
        { transform: delta > 0 ? 'translateY(-2px) scale(1.14)' : 'scale(0.9)', offset: 0.4 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  }, [value]);
  return ref;
}

/** Run `keyframes` on the ref'd element whenever `trigger` changes after the first render. */
export function useChangeAnimation<T extends HTMLElement = HTMLElement>(
  trigger: unknown,
  keyframes: Keyframe[],
  duration: number,
) {
  const ref = useRef<T | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ref.current && canAnimate()) {
      ref.current.animate(keyframes, { duration, easing: EASE_OUT });
    }
    // keyframes/duration are static per call site, so only `trigger` matters
  }, [trigger]);
  return ref;
}

/* ------------------------------------------------------------------ */
/* Card flight: a single ghost card from the clicked pile to the hand   */
/* ------------------------------------------------------------------ */

let armedFlight: { from: DOMRect; at: number } | null = null;

/** Remember where the player just drew from; the receiving hand card consumes it. */
export function armCardFlight(source: Element | null): void {
  if (!source || !canAnimate()) return;
  armedFlight = { from: source.getBoundingClientRect(), at: performance.now() };
}

/** Fly a ghost of `color` from the armed source into `target` (no-op if nothing was armed recently). */
export function flyArmedCardTo(target: HTMLElement | null, color: CardColor): void {
  const flight = armedFlight;
  armedFlight = null;
  if (!flight || !target || performance.now() - flight.at > 1500 || !canAnimate()) return;
  const to = target.getBoundingClientRect();
  if (to.width === 0 && to.height === 0) return;

  const ghost = document.createElement('div');
  ghost.className = 'tcard tcard-ghost';
  const vars = trainCardStyle(color) as Record<string, string>;
  for (const [k, v] of Object.entries(vars)) ghost.style.setProperty(k, v);
  ghost.style.left = `${to.left}px`;
  ghost.style.top = `${to.top}px`;
  ghost.style.width = `${to.width}px`;
  ghost.style.height = `${to.height}px`;
  if (color === 'locomotive') ghost.classList.add('is-loco');
  document.body.appendChild(ghost);

  const dx = flight.from.left + flight.from.width / 2 - (to.left + to.width / 2);
  const dy = flight.from.top + flight.from.height / 2 - (to.top + to.height / 2);
  const anim = ghost.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(0.9) rotate(-6deg)`, opacity: 0.95 },
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 0.9, offset: 0.85 },
      { transform: 'translate(0, 0) scale(1)', opacity: 0 },
    ],
    { duration: 520, easing: EASE_OUT },
  );
  const cleanup = () => ghost.remove();
  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
}
