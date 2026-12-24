/**
 * symmetryStrings.ts
 *
 * The measured symmetry order as a spoken phrase, shared by the screen summary
 * and the context responses. A pattern with no clear symmetry has a wording of its
 * own, since "null-fold" is no order at all.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { StringManager } from "../../i18n/StringManager.js";

/** A live phrase such as "10-fold rotational symmetry". */
export function symmetryPhraseStringProperty(
  symmetryOrderProperty: TReadOnlyProperty<number | null>,
): TReadOnlyProperty<string> {
  const a11y = StringManager.getInstance().getAperiodicOrderA11yStrings();
  return new DerivedProperty(
    [symmetryOrderProperty, a11y.symmetryFoldStringProperty, a11y.symmetryNotDeterminedStringProperty],
    (order, pattern, notDetermined) => (order === null ? notDetermined : StringUtils.fillIn(pattern, { order })),
  );
}
