/**
 * stackingStrings.ts
 *
 * Localized names for the stacking classifications, and the plain rendering of
 * a sequence. Shared between the visible readouts and the accessible summary.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import type { LayerPosition } from "../../common/model/ClosePacking.js";
import { StackingType } from "../../common/model/ClosePacking.js";
import { StringManager } from "../../i18n/StringManager.js";

/**
 * A live localized name for how the current sequence classifies.
 *
 * @param typeProperty - the classification
 * @param isIdealRatioProperty - whether c/a is ideal. Away from it an ABC stack is
 *   rhombohedral, so calling it face-centred *cubic* would be wrong.
 */
export function stackingTypeStringProperty(
  typeProperty: TReadOnlyProperty<StackingType>,
  isIdealRatioProperty: TReadOnlyProperty<boolean>,
): TReadOnlyProperty<string> {
  const types = StringManager.getInstance().getClosePackingStrings().types;

  return new DerivedProperty(
    [
      typeProperty,
      isIdealRatioProperty,
      types.hcpStringProperty,
      types.fccStringProperty,
      types.rhombohedralStringProperty,
      types.mixedStringProperty,
      types.undeterminedStringProperty,
      types.invalidStringProperty,
    ],
    (type, isIdealRatio, hcp, fcc, rhombohedral, mixed, undetermined, invalid) => {
      switch (type) {
        case StackingType.HCP:
          return hcp;
        case StackingType.FCC:
          return isIdealRatio ? fcc : rhombohedral;
        case StackingType.MIXED:
          return mixed;
        case StackingType.UNDETERMINED:
          return undetermined;
        default:
          return invalid;
      }
    },
  );
}

/**
 * The Jagodzinski symbols as text, e.g. "–hcch–" for a six-layer stack. A dash marks
 * an end layer, which has a neighbour on one side only and so has no type.
 */
export function layerTypesTextProperty(
  symbolsProperty: TReadOnlyProperty<Array<"h" | "c" | null>>,
): TReadOnlyProperty<string> {
  return new DerivedProperty([symbolsProperty], (symbols) => symbols.map((symbol) => symbol ?? "–").join(""));
}

/** The sequence itself, e.g. "ABCACB". Letters, so the same in every locale. */
export function sequenceTextProperty(
  sequenceProperty: TReadOnlyProperty<readonly LayerPosition[]>,
): TReadOnlyProperty<string> {
  return new DerivedProperty([sequenceProperty], (sequence) => sequence.join(""));
}
