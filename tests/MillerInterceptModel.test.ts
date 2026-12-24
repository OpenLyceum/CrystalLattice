import { describe, expect, it } from "vitest";
import { MAX_MILLER_INDEX } from "../src/CrystalLatticeConstants.js";
import { MillerIndicesModel, MillerMode } from "../src/miller-indices/model/MillerIndicesModel.js";

const INDICES = Array.from({ length: 2 * MAX_MILLER_INDEX + 1 }, (_unused, index) => index - MAX_MILLER_INDEX);

describe("intercept handles", () => {
  it("reach every stop on every axis, and move nothing else", () => {
    for (const axis of [0, 1, 2] as const) {
      for (const start of [
        [1, 1, 1],
        [2, 2, 1],
        [1, 0, 0],
        [0, 2, 0],
      ] as const) {
        for (const index of INDICES) {
          const model = new MillerIndicesModel();
          model.applyIndices(start);
          const expected: number[] = [...start];
          expected[axis] = index;
          const applied = model.setIntercept(axis, index === 0 ? null : 1 / index);
          expect(applied).toBe(expected.some((value) => value !== 0));
          expect(model.planeIndicesProperty.value).toEqual(applied ? expected : start);
        }
      }
    }
  });

  it("agree with the (200) preset about the plane that cuts a at 1/2", () => {
    const model = new MillerIndicesModel();
    model.applyIndices([1, 0, 0]);
    model.setIntercept(0, 0.5);
    expect(model.modeProperty.value).toBe(MillerMode.PLANE);
    expect(model.derivationProperty.value.indices).toEqual([2, 0, 0]);
    expect(model.spacingProperty.value).toBeCloseTo(model.edgeLength / 2, 10);
  });
});
