/**
 * Lattices2DScreenView.ts
 *
 * The 2D Lattices screen. The play area holds the lattice and its draggable
 * primitive vectors; the right-hand column holds the sliders that set them, the
 * overlay toggles, the "snap to" check control, and the live quantity panel.
 *
 * The lattice-type readout is the centrepiece: it is derived from the sliders,
 * never selected, so the five Bravais lattices are things a student discovers
 * by dragging rather than picks from a menu.
 */

import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { toFixed, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { type EmptySelfOptions, optionize } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { HBox, Node, Rectangle, VBox } from "scenerystack/scenery";
import { ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { Utterance } from "scenerystack/utterance-queue";
import CrystalLatticeColors from "../../CrystalLatticeColors.js";
import {
  CONTROL_COLUMN_SPACING,
  CONTROL_PANEL_WIDTH,
  PANEL_ROW_SPACING,
  SCREEN_VIEW_MARGIN,
} from "../../CrystalLatticeConstants.js";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/CrystalLatticeButtonOptions.js";
import { CrystalLatticePanel } from "../../common/CrystalLatticePanel.js";
import { Lattice2DType } from "../../common/model/Lattice2D.js";
import {
  controlColumn,
  createCheckbox,
  createHeading,
  createSlider,
  createTextButton,
} from "../../common/view/ControlFactory.js";
import { DerivedQuantitiesPanel } from "../../common/view/DerivedQuantitiesPanel.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { CrystalLatticePreferencesModel } from "../../preferences/CrystalLatticePreferencesModel.js";
import { GAMMA_RANGE, LATTICE_VECTOR_RANGE, type Lattices2DModel } from "../model/Lattices2DModel.js";
import { Lattice2DNode } from "./Lattice2DNode.js";
import { Lattices2DScreenSummaryContent } from "./Lattices2DScreenSummaryContent.js";
import { latticeTypeStringProperty } from "./latticeTypeStrings.js";

export type Lattices2DScreenViewOptions = ScreenViewOptions & {
  preferences: CrystalLatticePreferencesModel;
};

export class Lattices2DScreenView extends ScreenView {
  public constructor(model: Lattices2DModel, providedOptions: Lattices2DScreenViewOptions) {
    const { preferences, ...screenViewOptions } = providedOptions;
    const options = optionize<ScreenViewOptions, EmptySelfOptions, ScreenViewOptions>()(
      {
        screenSummaryContent: new Lattices2DScreenSummaryContent(model),
      },
      screenViewOptions,
    );
    super(options);

    const strings = StringManager.getInstance();
    const screenStrings = strings.getLattices2DStrings();
    const commonStrings = strings.getCommonStrings();
    const a11y = strings.getLattices2DA11yStrings();
    const advancedVisibleProperty = preferences.showAdvancedReadoutsProperty;

    this.addChild(
      new Rectangle(0, 0, this.layoutBounds.width, this.layoutBounds.height, {
        fill: CrystalLatticeColors.backgroundColorProperty,
      }),
    );

    // ── Play area ─────────────────────────────────────────────────────────────
    // The generated lattice always overruns the visible square, so the node is
    // wrapped in a clipping frame; without it, stray lattice points would draw
    // over the control column.
    const playAreaSize = this.layoutBounds.height - 2 * SCREEN_VIEW_MARGIN;
    const latticeNode = new Lattice2DNode(
      model,
      playAreaSize,
      a11y.controls.handleA1StringProperty,
      a11y.controls.handleA2StringProperty,
    );
    const playAreaFrame = new Node({
      children: [latticeNode],
      clipArea: Shape.rectangle(0, 0, playAreaSize, playAreaSize),
      left: SCREEN_VIEW_MARGIN,
      top: SCREEN_VIEW_MARGIN,
    });
    this.addChild(playAreaFrame);

    // ── Controls ──────────────────────────────────────────────────────────────
    const a1Slider = createSlider(
      screenStrings.vectorA1StringProperty,
      model.a1Property,
      LATTICE_VECTOR_RANGE,
      a11y.controls.vectorA1SliderStringProperty,
      { decimalPlaces: 3, unitsPattern: commonStrings.unitsNmStringProperty, delta: 0.005 },
    );
    const a2Slider = createSlider(
      screenStrings.vectorA2StringProperty,
      model.a2Property,
      LATTICE_VECTOR_RANGE,
      a11y.controls.vectorA2SliderStringProperty,
      { decimalPlaces: 3, unitsPattern: commonStrings.unitsNmStringProperty, delta: 0.005 },
    );
    const gammaSlider = createSlider(
      screenStrings.gammaStringProperty,
      model.gammaDegreesProperty,
      GAMMA_RANGE,
      a11y.controls.gammaSliderStringProperty,
      { decimalPlaces: 0, unitsPattern: commonStrings.unitsDegreesStringProperty, delta: 1 },
    );

    const centeredCheckbox = createCheckbox(
      screenStrings.centeredBasisStringProperty,
      model.centeredBasisProperty,
      a11y.controls.centeredBasisStringProperty,
    );

    // The "snap to" control is a check on an answer, not the way in, so it sits
    // below the sliders rather than at the top of the column.
    // These are actions, not persistent state: pressing the same target again
    // must reapply it after slider edits or Reset All.
    const snapButtons = [
      { value: Lattice2DType.SQUARE, label: screenStrings.types.squareStringProperty },
      { value: Lattice2DType.RECTANGULAR, label: screenStrings.types.rectangularStringProperty },
      { value: Lattice2DType.CENTERED_RECTANGULAR, label: screenStrings.types.centeredRectangularStringProperty },
      { value: Lattice2DType.HEXAGONAL, label: screenStrings.types.hexagonalStringProperty },
      { value: Lattice2DType.OBLIQUE, label: screenStrings.types.obliqueStringProperty },
    ].map(({ value, label }) =>
      createTextButton(
        label,
        () => model.snapTo(value),
        new PatternStringProperty(screenStrings.snapActionStringProperty, { type: label }),
      ),
    );
    const snapActions = new VBox({
      align: "left",
      spacing: 4,
      children: [
        new HBox({ spacing: 4, children: snapButtons.slice(0, 2) }),
        new HBox({ children: snapButtons.slice(2, 3) }),
        new HBox({ spacing: 4, children: snapButtons.slice(3) }),
      ],
    });

    const controlsPanel = new CrystalLatticePanel(
      controlColumn([
        a1Slider,
        a2Slider,
        gammaSlider,
        centeredCheckbox,
        createHeading(screenStrings.snapToStringProperty),
        snapActions,
      ]),
    );

    const overlayCheckboxes = [
      createCheckbox(
        // With a second atom at its centre the cell holds two lattice points, so it
        // is no longer primitive.
        new DerivedProperty(
          [
            model.centeredBasisProperty,
            screenStrings.primitiveCellStringProperty,
            screenStrings.conventionalCellStringProperty,
          ],
          (centered, primitive, conventional) => (centered ? conventional : primitive),
        ),
        model.showPrimitiveCellProperty,
        new DerivedProperty(
          [
            model.centeredBasisProperty,
            a11y.controls.primitiveCellStringProperty,
            a11y.controls.conventionalCellStringProperty,
          ],
          (centered, primitive, conventional) => (centered ? conventional : primitive),
        ),
      ),
      createCheckbox(
        screenStrings.wignerSeitzCellStringProperty,
        model.showWignerSeitzProperty,
        a11y.controls.wignerSeitzCellStringProperty,
      ),
      createCheckbox(
        screenStrings.bisectorsStringProperty,
        model.showBisectorsProperty,
        a11y.controls.bisectorsStringProperty,
      ),
      createCheckbox(
        screenStrings.coordinationShellStringProperty,
        model.showCoordinationProperty,
        a11y.controls.coordinationShellStringProperty,
      ),
    ];

    const overlaysPanel = new CrystalLatticePanel(
      controlColumn([createHeading(commonStrings.overlaysStringProperty), ...overlayCheckboxes]),
    );

    // ── Live quantities ───────────────────────────────────────────────────────
    const latticeTypeNameProperty = latticeTypeStringProperty(model.latticeTypeProperty);
    const quantitiesPanel = new DerivedQuantitiesPanel(
      [
        {
          label: screenStrings.latticeTypeStringProperty,
          value: latticeTypeNameProperty,
          valueFill: CrystalLatticeColors.successColorProperty,
        },
        {
          label: screenStrings.cellAreaStringProperty,
          value: new PatternStringProperty(commonStrings.valueNmSquaredStringProperty, {
            value: new DerivedProperty([model.cellAreaProperty], (area) => toFixed(area, 4)),
          }),
        },
        {
          label: commonStrings.atomsPerCellStringProperty,
          value: new DerivedProperty([model.atomsPerCellProperty], (count) => `${count}`),
        },
        {
          label: commonStrings.coordinationNumberStringProperty,
          value: new DerivedProperty([model.coordinationProperty], (shell) => `${shell.count}`),
        },
        {
          label: screenStrings.nearestNeighbourStringProperty,
          value: new PatternStringProperty(commonStrings.valueNmStringProperty, {
            value: new DerivedProperty([model.coordinationProperty], (shell) => toFixed(shell.distance, 3)),
          }),
        },
        {
          label: screenStrings.arealDensityStringProperty,
          value: new PatternStringProperty(commonStrings.valuePerNmSquaredStringProperty, {
            value: new DerivedProperty([model.arealDensityProperty], (density) => toFixed(density, 1)),
          }),
          visibleProperty: advancedVisibleProperty,
        },
        {
          label: commonStrings.packingFractionStringProperty,
          value: new DerivedProperty([model.packingFractionProperty], (fraction) => toFixed(fraction, 3)),
        },
      ],
      {
        titleProperty: commonStrings.quantitiesStringProperty,
        // The quantity panel sits over the play area's lower-left corner rather
        // than under the controls: seven live rows plus three control panels do
        // not fit in one column, and these numbers are what the student watches
        // while dragging, so they belong next to the lattice.
        leftBottomAnchor: new Vector2(SCREEN_VIEW_MARGIN, this.layoutBounds.maxY - SCREEN_VIEW_MARGIN),
      },
    );
    this.addChild(quantitiesPanel);

    const controlColumnNode = new VBox({
      align: "left",
      spacing: CONTROL_COLUMN_SPACING,
      children: [controlsPanel, overlaysPanel],
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      top: SCREEN_VIEW_MARGIN,
      maxWidth: CONTROL_PANEL_WIDTH + 2 * PANEL_ROW_SPACING,
    });
    this.addChild(controlColumnNode);

    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        model.reset();
        this.reset();
      },
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(resetAllButton);

    // ── Accessibility: traversal order ────────────────────────────────────────
    this.addChild(
      new Node({
        pdomOrder: [
          latticeNode,
          ...latticeNode.getHandles(),
          a1Slider,
          a2Slider,
          gammaSlider,
          centeredCheckbox,
          ...snapButtons,
          ...overlayCheckboxes,
          resetAllButton,
        ],
      }),
    );

    // ── Accessibility: context responses ──────────────────────────────────────
    const latticeTypeUtterance = new Utterance();
    const onLatticeTypeChange = () => {
      latticeTypeUtterance.alert = StringUtils.fillIn(a11y.responses.latticeTypeChangedStringProperty.value, {
        type: latticeTypeNameProperty.value,
        coordination: model.coordinationProperty.value.count,
      });
      this.addAccessibleContextResponse(latticeTypeUtterance);
    };
    model.latticeTypeProperty.lazyLink(onLatticeTypeChange);
    this.addDisposable({
      dispose: () => model.latticeTypeProperty.unlink(onLatticeTypeChange),
    });
  }

  /** No view-side state beyond what the model drives. */
  public reset(): void {
    // Intentionally empty — every visible piece of this screen is model-driven.
  }
}
