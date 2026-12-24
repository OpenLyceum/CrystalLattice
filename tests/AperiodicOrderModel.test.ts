import { afterEach, describe, expect, it, vi } from "vitest";
import { AperiodicOrderModel, TilingMode } from "../src/aperiodic-order/model/AperiodicOrderModel.js";
import { RhombusType } from "../src/common/model/PenroseTiling.js";

const transform = vi.hoisted(() => ({ calls: 0 }));

vi.mock("../src/common/model/DiffractionPattern.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/common/model/DiffractionPattern.js")>();
  return {
    ...original,
    computeDiffraction: (...args: Parameters<typeof original.computeDiffraction>) => {
      transform.calls++;
      return original.computeDiffraction(...args);
    },
  };
});

afterEach(() => {
  transform.calls = 0;
});

describe("symmetry order in every mode", () => {
  it("is ten at every Penrose step", () => {
    const model = new AperiodicOrderModel();
    for (let steps = 1; steps <= 6; steps++) {
      model.inflationStepsProperty.value = steps;
      expect(model.symmetryOrderProperty.value).toBe(10);
    }
  });

  it("is six at every hat step", () => {
    const model = new AperiodicOrderModel();
    model.modeProperty.value = TilingMode.EINSTEIN;
    for (let steps = 0; steps <= 2; steps++) {
      model.hatStepsProperty.value = steps;
      expect(model.symmetryOrderProperty.value).toBe(6);
    }
  });

  it("is four for the periodic lattice", () => {
    const model = new AperiodicOrderModel();
    model.modeProperty.value = TilingMode.PERIODIC;
    expect(model.symmetryOrderProperty.value).toBe(4);
  });

  it("is undetermined for a small hand-laid patch", () => {
    const model = new AperiodicOrderModel();
    model.modeProperty.value = TilingMode.PLACEMENT;
    for (let turn = 0; turn < 12; turn++) {
      expect(model.symmetryOrderProperty.value).toBeNull();
      const legal = model.candidatesProperty.value.filter((candidate) => candidate.legal);
      const choice = legal[(turn * 5) % legal.length]!;
      model.selectedTileProperty.value = choice.rhombus.type;
      expect(model.placeTile(choice)).toBe(true);
    }
  });
});

describe("the cost of a change", () => {
  it("runs one transform per step, mode change and reset, and none for a tiling off screen", () => {
    const model = new AperiodicOrderModel();
    const countDuring = (change: () => void): number => {
      transform.calls = 0;
      change();
      return transform.calls;
    };
    expect(countDuring(() => model.deflate())).toBe(1);
    expect(countDuring(() => model.modeProperty.set(TilingMode.EINSTEIN))).toBe(1);
    expect(countDuring(() => model.deflate())).toBe(1);
    expect(countDuring(() => model.inflationStepsProperty.set(3))).toBe(0);
    expect(countDuring(() => model.reset())).toBe(1);
    expect(countDuring(() => model.reset())).toBe(0);
    expect(model.symmetryOrderProperty.value).toBe(10);
  });
});

describe("stepping back", () => {
  it("is unavailable at the coarsest tiling of each mode", () => {
    const model = new AperiodicOrderModel();
    expect(model.canDeflate()).toBe(true);
    model.inflationStepsProperty.value = 1;
    expect(model.canDeflate()).toBe(false);
    model.modeProperty.value = TilingMode.EINSTEIN;
    expect(model.canDeflate()).toBe(true);
    model.hatStepsProperty.value = 0;
    expect(model.canDeflate()).toBe(false);
  });
});

describe("refused placements", () => {
  it("notify every time, not only the first", () => {
    const model = new AperiodicOrderModel();
    let refusals = 0;
    model.placementRefusedEmitter.addListener(() => refusals++);
    const illegal = model.selectedCandidatesProperty.value.find((candidate) => !candidate.legal)!;
    model.placeTile(illegal);
    model.placeTile(illegal);
    expect(refusals).toBe(2);
  });

  it("are forgotten when the shape or the mode changes", () => {
    const model = new AperiodicOrderModel();
    const illegal = model.selectedCandidatesProperty.value.find((candidate) => !candidate.legal)!;
    model.placeTile(illegal);
    model.selectedTileProperty.value = RhombusType.THIN;
    expect(model.placementRefusedProperty.value).toBe(false);
    model.placeTile(illegal);
    expect(model.placementRefusedProperty.value).toBe(true);
    model.modeProperty.value = TilingMode.PERIODIC;
    expect(model.placementRefusedProperty.value).toBe(false);
  });
});
