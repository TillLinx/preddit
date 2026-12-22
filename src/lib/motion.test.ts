import { describe, expect, it } from "vitest";

import {
  buildChipThumbKeyframes,
  buildStarPulseKeyframes,
  CHIP_THUMB_MOTION,
  STAR_PULSE_MOTION,
} from "./motion";

const parseThumbTransform = (transform: string) => {
  const match =
    /^translate\(([-0-9.]+)px, ([-0-9.]+)px\) scale\(([-0-9.]+), ([-0-9.]+)\)$/.exec(
      transform,
    );
  if (!match) throw new Error(`unexpected thumb transform: ${transform}`);
  return {
    x: Number(match[1]),
    y: Number(match[2]),
    sx: Number(match[3]),
    sy: Number(match[4]),
  };
};

const parseScale = (transform: string) => {
  const match = /^scale\(([-0-9.]+)\)$/.exec(transform);
  if (!match) throw new Error(`unexpected scale transform: ${transform}`);
  return Number(match[1]);
};

describe("buildChipThumbKeyframes", () => {
  const from = { x: 4, y: 4, w: 76, h: 40 };
  const to = { x: 88, y: 4, w: 70, h: 40 };

  it("moves a single plate with transform-only keyframes", () => {
    const frames = buildChipThumbKeyframes(from, to);
    expect(frames.map((frame) => frame.offset)).toEqual([
      0,
      CHIP_THUMB_MOTION.midOffset,
      1,
    ]);
    for (const frame of frames) {
      expect(Object.keys(frame).sort()).toEqual(
        expect.arrayContaining(["offset"]),
      );
      expect(Object.keys(frame).every((key) =>
        ["offset", "easing", "transform"].includes(key),
      )).toBe(true);
      expect(frame.transform).toMatch(/^translate\(.+\) scale\(.+\)$/);
    }

    const [start, middle, end] = frames.map((frame) =>
      parseThumbTransform(frame.transform as string),
    );
    expect(start.x).toBeCloseTo(from.x);
    expect(start.y).toBeCloseTo(from.y);
    expect(start.sx * to.w).toBeCloseTo(from.w);
    expect(start.sy * to.h).toBeCloseTo(from.h);
    expect(end.x).toBeCloseTo(to.x);
    expect(end.y).toBeCloseTo(to.y);
    expect(end.sx).toBeCloseTo(1);
    expect(end.sy).toBeCloseTo(1);

    const midWidth = middle.sx * to.w;
    expect(midWidth).toBeGreaterThan(to.w);
    expect(midWidth).toBeLessThanOrEqual(
      Math.max(from.w, to.w) * CHIP_THUMB_MOTION.stretchCap + 1e-6,
    );
    expect(middle.sy).toBeCloseTo(CHIP_THUMB_MOTION.squashHeight);
  });

  it("moves the leading edge ahead of the trailing edge when travelling left", () => {
    const leftFrom = { x: 200, y: 4, w: 70, h: 40 };
    const leftTo = { x: 88, y: 4, w: 110, h: 40 };
    const frames = buildChipThumbKeyframes(leftFrom, leftTo);
    const middle = parseThumbTransform(frames[1].transform as string);
    const midLeftEdge = middle.x;
    const midRightEdge = middle.x + middle.sx * leftTo.w;
    const leftProgress = (leftFrom.x - midLeftEdge) / (leftFrom.x - leftTo.x);
    const rightProgress =
      (leftFrom.x + leftFrom.w - midRightEdge) /
      (leftFrom.x + leftFrom.w - (leftTo.x + leftTo.w));
    expect(leftProgress).toBeGreaterThan(rightProgress);
    expect(middle.sx * leftTo.w).toBeLessThanOrEqual(
      Math.max(leftFrom.w, leftTo.w) * CHIP_THUMB_MOTION.stretchCap + 1e-6,
    );
  });

  it("keeps and squashes the plate when chips wrap onto another row", () => {
    const frames = buildChipThumbKeyframes(
      { x: 4, y: 4, w: 76, h: 40 },
      { x: 4, y: 52, w: 76, h: 40 },
    );
    const middle = parseThumbTransform(frames[1].transform as string);
    expect(middle.x).toBeCloseTo(4);
    expect(middle.sx).toBeCloseTo(1);
    expect(middle.sy).toBeCloseTo(CHIP_THUMB_MOTION.squashHeight);
    const end = parseThumbTransform(frames[2].transform as string);
    expect(end.x).toBeCloseTo(4);
    expect(end.y).toBeCloseTo(52);
  });
});

describe("buildStarPulseKeyframes", () => {
  const scalesFor = (depth: number) =>
    buildStarPulseKeyframes(depth).map((frame) =>
      parseScale(frame.transform as string),
    );

  it("presses to the configured depth and settles after one overshoot", () => {
    const frames = buildStarPulseKeyframes(STAR_PULSE_MOTION.saveDepth);
    expect(frames).toHaveLength(STAR_PULSE_MOTION.steps + 1);
    const scales = scalesFor(STAR_PULSE_MOTION.saveDepth);
    expect(scales[0]).toBe(1);
    expect(Math.min(...scales)).toBeCloseTo(1 - STAR_PULSE_MOTION.saveDepth, 3);
    expect(Math.max(...scales)).toBeGreaterThan(1.03);
    expect(Math.max(...scales)).toBeLessThan(1.05);
    expect(scales[scales.length - 1]).toBeCloseTo(1, 2);
  });

  it("uses a lighter press when unsaving", () => {
    const scales = scalesFor(STAR_PULSE_MOTION.unsaveDepth);
    expect(Math.min(...scales)).toBeCloseTo(
      1 - STAR_PULSE_MOTION.unsaveDepth,
      3,
    );
    expect(Math.max(...scales)).toBeGreaterThan(1.01);
    expect(Math.max(...scales)).toBeLessThan(1.03);
  });

  it("takes over from the current frame scale when clicked mid-pulse", () => {
    const frames = buildStarPulseKeyframes(STAR_PULSE_MOTION.saveDepth, 0.86);
    const scales = frames.map((frame) => parseScale(frame.transform as string));
    expect(scales[0]).toBeCloseTo(0.86, 3);
    expect(scales[scales.length - 1]).toBeCloseTo(1, 2);
  });

  it("only animates scale with evenly spaced sample offsets", () => {
    const frames = buildStarPulseKeyframes(STAR_PULSE_MOTION.saveDepth);
    frames.forEach((frame, index) => {
      expect(frame.offset).toBeCloseTo(index / STAR_PULSE_MOTION.steps);
      expect(Object.keys(frame).sort()).toEqual(["offset", "transform"]);
      expect(frame.transform).toMatch(/^scale\([0-9.]+\)$/);
    });
  });
});
