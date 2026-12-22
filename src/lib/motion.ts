export type MotionBox = { x: number; y: number; w: number; h: number };

export const CHIP_THUMB_MOTION = {
  durationMs: 280,
  easing: "cubic-bezier(.32, .72, 0, 1)",
  stretchCap: 1.12,
  squashHeight: 0.94,
  lead: 0.88,
  trail: 0.38,
  midOffset: 0.4,
  midY: 0.6,
} as const;

const transformFor = (box: MotionBox, baseW: number, baseH: number): string => {
  const sx = box.w / baseW;
  const sy = box.h / baseH;
  const ty = box.y - (baseH * (1 - sy)) / 2;
  return `translate(${box.x}px, ${ty}px) scale(${sx}, ${sy})`;
};

export function buildChipThumbKeyframes(
  from: MotionBox,
  to: MotionBox,
): Keyframe[] {
  const m = CHIP_THUMB_MOTION;
  const fromRight = from.x + from.w;
  const toRight = to.x + to.w;
  const rightward = to.x + to.w / 2 >= from.x + from.w / 2;
  let midLeft: number;
  let midRight: number;
  if (rightward) {
    midLeft = from.x + (to.x - from.x) * m.trail;
    midRight = fromRight + (toRight - fromRight) * m.lead;
  } else {
    midLeft = from.x + (to.x - from.x) * m.lead;
    midRight = fromRight + (toRight - fromRight) * m.trail;
  }
  const cap = Math.max(from.w, to.w) * m.stretchCap;
  if (midRight - midLeft > cap) {
    const center = (midLeft + midRight) / 2;
    midLeft = center - cap / 2;
    midRight = center + cap / 2;
  }
  const mid: MotionBox = {
    x: midLeft,
    y: from.y + (to.y - from.y) * m.midY,
    w: midRight - midLeft,
    h: to.h * m.squashHeight,
  };
  return [
    { offset: 0, easing: m.easing, transform: transformFor(from, to.w, to.h) },
    {
      offset: m.midOffset,
      easing: m.easing,
      transform: transformFor(mid, to.w, to.h),
    },
    { offset: 1, transform: transformFor(to, to.w, to.h) },
  ];
}

export const STAR_PULSE_MOTION = {
  stiffness: 1024,
  damping: 28.8,
  mass: 1,
  durationMs: 320,
  steps: 28,
  saveDepth: 0.2,
  unsaveDepth: 0.1,
} as const;

export function buildStarPulseKeyframes(
  depth: number,
  fromScale = 1,
): Keyframe[] {
  const { stiffness, damping, mass, durationMs, steps } = STAR_PULSE_MOTION;
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const omegaD = omega * Math.sqrt(1 - zeta * zeta);
  const total = durationMs / 1000;
  const wave = (t: number) => Math.exp(-zeta * omega * t) * Math.sin(omegaD * t);
  let peak = 0;
  for (let i = 1; i <= steps; i += 1) {
    peak = Math.max(peak, wave((i / steps) * total));
  }
  const settle = fromScale - 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * total;
    const scale = 1 + settle * (1 - t / total) - (depth * wave(t)) / peak;
    return {
      offset: i / steps,
      transform: `scale(${Number(scale.toFixed(4))})`,
    };
  });
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
