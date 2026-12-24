import { describe, expect, it } from "vitest";
import { CubicStructure } from "../src/common/model/CubicCell.js";
import { CubicSystemsModel } from "../src/cubic-systems/model/CubicSystemsModel.js";

function elementOf(model: CubicSystemsModel, symbol: string) {
  return model.referenceElements.find((element) => element.symbol === symbol)!;
}

describe("comparing against an element", () => {
  it("drops the comparison and keeps the cell when none is chosen", () => {
    const model = new CubicSystemsModel();
    model.selectElement(elementOf(model, "Cu"));
    const edge = model.edgeLengthProperty.value;
    model.selectElement(null);
    expect(model.selectedElementProperty.value).toBeNull();
    expect(model.computedDensityProperty.value).toBeNull();
    expect(model.edgeLengthProperty.value).toBe(edge);
  });

  it("clears itself when the structure or edge is edited, so the element can be loaded again", () => {
    const model = new CubicSystemsModel();
    const copper = elementOf(model, "Cu");
    model.selectElement(copper);
    model.structureProperty.value = CubicStructure.BODY_CENTERED;
    expect(model.selectedElementProperty.value).toBeNull();

    model.selectElement(copper);
    expect(model.structureProperty.value).toBe(CubicStructure.FACE_CENTERED);
    model.edgeLengthProperty.value = 0.5;
    expect(model.selectedElementProperty.value).toBeNull();

    model.selectElement(copper);
    expect(model.edgeLengthProperty.value).toBe(copper.latticeConstantNm);
    expect(model.selectedElementProperty.value).toBe(copper);
  });

  it("keeps the element when only the radius changes, which does not affect the density", () => {
    const model = new CubicSystemsModel();
    model.selectElement(elementOf(model, "Cu"));
    model.atomRadiusProperty.value = 0.1;
    expect(model.selectedElementProperty.value?.symbol).toBe("Cu");
  });

  it("has the final packing factor by the time the structure change is heard", () => {
    const model = new CubicSystemsModel();
    let heard = Number.NaN;
    model.structureProperty.lazyLink(() => {
      heard = model.packingFactorProperty.value;
    });
    model.selectElement(elementOf(model, "Fe"));
    expect(heard).toBeCloseTo(0.68, 3);
    expect(heard).toBe(model.packingFactorProperty.value);
  });
});
