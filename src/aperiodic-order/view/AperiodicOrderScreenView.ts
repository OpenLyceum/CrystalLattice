/**
 * AperiodicOrderScreenView.ts
 *
 * The Aperiodic Order screen. Real space on the left, its diffraction pattern
 * on the right, and — when the comparison is on — a periodic lattice's pattern
 * directly beneath it.
 *
 * The side-by-side layout is deliberate. The point is not that the aperiodic
 * pattern looks strange; it is that it looks *exactly as sharp* as the periodic
 * one and yet has a symmetry no periodic lattice can have. Toggling between two
 * views would let a student remember the first as blurrier than it was, so both
 * are on screen at once. The notes sit underneath, and only the ones that are
 * true of the structure on screen are shown.
 */

import { DerivedProperty, Multilink, StringProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { Bounds2, toFixed } from "scenerystack/dot";
import { type EmptySelfOptions, optionize } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { HBox, Node, type NodeOptions, Rectangle, RichText, Text, VBox } from "scenerystack/scenery";
import { PhetFont, ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { Utterance } from "scenerystack/utterance-queue";
import CrystalLatticeColors from "../../CrystalLatticeColors.js";
import {
  CONTROL_COLUMN_SPACING,
  CONTROL_PANEL_WIDTH,
  PANEL_ROW_SPACING,
  READOUT_FONT_SIZE,
  SCREEN_VIEW_MARGIN,
} from "../../CrystalLatticeConstants.js";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/CrystalLatticeButtonOptions.js";
import { CrystalLatticePanel } from "../../common/CrystalLatticePanel.js";
import { GOLDEN_RATIO } from "../../common/model/PenroseTiling.js";
import { controlColumn, createCheckbox, createRadioGroup, createTextButton } from "../../common/view/ControlFactory.js";
import { DerivedQuantitiesPanel } from "../../common/view/DerivedQuantitiesPanel.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { CrystalLatticePreferencesModel } from "../../preferences/CrystalLatticePreferencesModel.js";
import { type AperiodicOrderModel, isRhombusMode, TilingMode } from "../model/AperiodicOrderModel.js";
import { AperiodicOrderScreenSummaryContent } from "./AperiodicOrderScreenSummaryContent.js";
import { DiffractionNode } from "./DiffractionNode.js";
import { PlacementNode } from "./PlacementNode.js";
import { symmetryPhraseStringProperty } from "./symmetryStrings.js";
import { TilingNode } from "./TilingNode.js";

/** Height reserved at the bottom-right for the Reset All button. */
const RESET_BUTTON_CLEARANCE = 60;

/** A computed pattern is a picture to a screen reader: one labelled object with nothing inside. */
const IMAGE_ROLE_OPTIONS: NodeOptions = {
  tagName: "div",
  ariaRole: "img",
  accessibleNameBehavior: (_node, options, accessibleName) => {
    options.ariaLabel = accessibleName;
    return options;
  },
};

export type AperiodicOrderScreenViewOptions = ScreenViewOptions & {
  preferences: CrystalLatticePreferencesModel;
};

export class AperiodicOrderScreenView extends ScreenView {
  public constructor(model: AperiodicOrderModel, providedOptions: AperiodicOrderScreenViewOptions) {
    const { preferences, ...screenViewOptions } = providedOptions;
    const options = optionize<ScreenViewOptions, EmptySelfOptions, ScreenViewOptions>()(
      { screenSummaryContent: new AperiodicOrderScreenSummaryContent(model) },
      screenViewOptions,
    );
    super(options);

    const strings = StringManager.getInstance();
    const screenStrings = strings.getAperiodicOrderStrings();
    const commonStrings = strings.getCommonStrings();
    const a11y = strings.getAperiodicOrderA11yStrings();
    const advancedVisibleProperty = preferences.showAdvancedReadoutsProperty;

    const rhombusModeProperty = new DerivedProperty([model.modeProperty], isRhombusMode);
    const penroseModeProperty = new DerivedProperty([model.modeProperty], (mode) => mode === TilingMode.PENROSE);
    const einsteinModeProperty = new DerivedProperty([model.modeProperty], (mode) => mode === TilingMode.EINSTEIN);
    const placementModeProperty = new DerivedProperty([model.modeProperty], (mode) => mode === TilingMode.PLACEMENT);

    this.addChild(
      new Rectangle(0, 0, this.layoutBounds.width, this.layoutBounds.height, {
        fill: CrystalLatticeColors.backgroundColorProperty,
      }),
    );

    // ── Framing text ──────────────────────────────────────────────────────────
    // Short, and above everything else: this screen only makes sense once the
    // student knows which assumption is being withdrawn.
    const intro = new RichText(screenStrings.introStringProperty, {
      font: new PhetFont(READOUT_FONT_SIZE),
      fill: CrystalLatticeColors.textColorProperty,
      lineWrap: this.layoutBounds.width - CONTROL_PANEL_WIDTH - 4 * SCREEN_VIEW_MARGIN,
      left: SCREEN_VIEW_MARGIN,
      top: SCREEN_VIEW_MARGIN,
    });
    this.addChild(intro);

    // ── Play area: real space beside reciprocal space ─────────────────────────
    const panelTop = intro.bottom + PANEL_ROW_SPACING;
    const available = this.layoutBounds.height - panelTop - SCREEN_VIEW_MARGIN;
    const tilingSize = Math.min(available, 330);
    const diffractionSize = Math.min(available / 2 - PANEL_ROW_SPACING, 170);

    const tilingNode = new TilingNode(model, tilingSize);
    // The hand-placement board shares the frame with the inflated tiling: only
    // one of them is ever on screen, and sharing the frame keeps the play area a
    // fixed size as the student switches between the two ways in.
    const placementNode = new PlacementNode(model, tilingSize, {
      tagName: "div",
      ariaRole: "group",
      ariaLabel: a11y.controls.placementBoardStringProperty,
    });
    model.modeProperty.link((mode) => {
      tilingNode.visible = mode !== TilingMode.PLACEMENT;
      placementNode.visible = mode === TilingMode.PLACEMENT;
    });

    const labelledTiling = new VBox({
      spacing: 4,
      children: [
        sectionLabel(screenStrings.realSpaceStringProperty),
        // Both are centred on their own local origin, so lay the frame out as the
        // square around it. The board's palette hangs below, outside the layout.
        new Node({
          children: [tilingNode, placementNode],
          localBounds: Bounds2.point(0, 0).dilated(tilingSize / 2),
        }),
      ],
    });

    const diffractionNode = new DiffractionNode(model.diffractionProperty, diffractionSize, {
      ...IMAGE_ROLE_OPTIONS,
      accessibleName: a11y.controls.diffractionViewStringProperty,
    });
    const comparisonNode = new DiffractionNode(model.comparisonDiffractionProperty, diffractionSize, {
      ...IMAGE_ROLE_OPTIONS,
      accessibleName: a11y.controls.compareLatticeStringProperty,
    });
    model.compareLatticeProperty.link((compare) => {
      comparisonNode.visible = compare;
    });

    const diffractionColumn = new VBox({
      spacing: 4,
      align: "left",
      children: [
        sectionLabel(screenStrings.diffractionStringProperty),
        diffractionNode,
        sectionLabel(screenStrings.compareLatticeStringProperty),
        comparisonNode,
      ],
    });

    const playArea = new HBox({
      spacing: PANEL_ROW_SPACING * 2,
      align: "top",
      children: [labelledTiling, diffractionColumn],
      left: SCREEN_VIEW_MARGIN,
      top: panelTop,
    });
    this.addChild(playArea);

    // ── Controls ──────────────────────────────────────────────────────────────
    const modeRadio = createRadioGroup(
      model.modeProperty,
      [
        {
          value: TilingMode.PENROSE,
          label: screenStrings.penroseModeStringProperty,
          accessibleName: screenStrings.penroseModeStringProperty,
        },
        {
          value: TilingMode.EINSTEIN,
          label: screenStrings.einsteinModeStringProperty,
          accessibleName: screenStrings.einsteinModeStringProperty,
        },
        {
          value: TilingMode.PERIODIC,
          label: screenStrings.periodicModeStringProperty,
          accessibleName: screenStrings.periodicModeStringProperty,
        },
        {
          value: TilingMode.PLACEMENT,
          label: screenStrings.placementModeStringProperty,
          accessibleName: screenStrings.placementModeStringProperty,
        },
      ],
      { accessibleName: a11y.controls.modeSelectorStringProperty },
    );

    const inflateButton = createTextButton(
      screenStrings.inflateStringProperty,
      () => model.inflate(),
      a11y.controls.inflateStringProperty,
    );
    const deflateButton = createTextButton(
      screenStrings.deflateStringProperty,
      () => model.deflate(),
      a11y.controls.deflateStringProperty,
    );

    // Inflation is capped so the direct-sum transform stays in its cheap regime;
    // disabling the button says so more clearly than a silent frame-rate cliff.
    const updateStepButtons = () => {
      inflateButton.enabled = model.canInflate();
      deflateButton.enabled = model.canDeflate();
    };
    model.modeProperty.link(updateStepButtons);
    model.inflationStepsProperty.link(updateStepButtons);
    model.hatStepsProperty.link(updateStepButtons);

    const undoButton = createTextButton(
      screenStrings.undoPlacementStringProperty,
      () => model.undoPlacement(),
      a11y.controls.undoPlacementStringProperty,
    );
    const clearButton = createTextButton(
      screenStrings.clearPlacementsStringProperty,
      () => model.clearPlacements(),
      a11y.controls.clearPlacementsStringProperty,
    );
    const updateUndoEnabled = () => {
      undoButton.enabled = model.canUndoPlacement();
    };
    model.placedRhombiProperty.link(updateUndoEnabled);

    const orientationsCheckbox = createCheckbox(
      screenStrings.highlightOrientationsStringProperty,
      model.highlightOrientationsProperty,
      a11y.controls.highlightOrientationsStringProperty,
    );
    const metatilesCheckbox = createCheckbox(
      screenStrings.showMetatilesStringProperty,
      model.showMetatilesProperty,
      a11y.controls.showMetatilesStringProperty,
    );
    const reflectedCheckbox = createCheckbox(
      screenStrings.showReflectedStringProperty,
      model.showReflectedProperty,
      a11y.controls.showReflectedStringProperty,
    );
    const compareCheckbox = createCheckbox(
      screenStrings.compareLatticeStringProperty,
      model.compareLatticeProperty,
      a11y.controls.compareLatticeStringProperty,
    );

    // Each mode's overlays only make sense in that mode. Substitution and hand
    // placement are the two opposite ways of reaching the same tiling, so their
    // buttons never appear together.
    const substitutionRow = new HBox({ spacing: 4, children: [deflateButton, inflateButton] });
    const placementRow = new HBox({ spacing: 4, children: [undoButton, clearButton] });
    model.modeProperty.link((mode) => {
      orientationsCheckbox.visible = mode === TilingMode.PENROSE;
      metatilesCheckbox.visible = mode === TilingMode.EINSTEIN;
      reflectedCheckbox.visible = mode === TilingMode.EINSTEIN;
      // A periodic lattice has no substitution rule, so Inflate/Deflate would only
      // change the hidden Penrose step count there.
      substitutionRow.visible = mode === TilingMode.PENROSE || mode === TilingMode.EINSTEIN;
      placementRow.visible = mode === TilingMode.PLACEMENT;
    });

    const controlsPanel = new CrystalLatticePanel(
      controlColumn([
        modeRadio,
        substitutionRow,
        placementRow,
        orientationsCheckbox,
        metatilesCheckbox,
        reflectedCheckbox,
        compareCheckbox,
      ]),
    );

    // ── Live quantities ───────────────────────────────────────────────────────
    const quantitiesPanel = new DerivedQuantitiesPanel(
      [
        // Each row shows only in the modes it describes.
        {
          label: screenStrings.thickTilesStringProperty,
          value: new DerivedProperty([model.tileCountsProperty], (counts) => `${counts.thick}`),
          visibleProperty: rhombusModeProperty,
        },
        {
          label: screenStrings.thinTilesStringProperty,
          value: new DerivedProperty([model.tileCountsProperty], (counts) => `${counts.thin}`),
          visibleProperty: rhombusModeProperty,
        },
        {
          label: screenStrings.tileRatioStringProperty,
          value: new DerivedProperty(
            [model.tileCountsProperty, commonStrings.notApplicableStringProperty],
            (counts, notApplicable) => (Number.isFinite(counts.ratio) ? toFixed(counts.ratio, 4) : notApplicable),
          ),
          valueFill: CrystalLatticeColors.successColorProperty,
          visibleProperty: rhombusModeProperty,
        },
        {
          label: screenStrings.goldenRatioStringProperty,
          // A mathematical constant, so a fixed StringProperty rather than a
          // locale-driven or model-driven one.
          value: new StringProperty(toFixed(GOLDEN_RATIO, 4)),
          visibleProperty: rhombusModeProperty,
        },
        {
          label: screenStrings.placedTilesStringProperty,
          value: new DerivedProperty([model.placedRhombiProperty], (placed) => `${placed.length}`),
          visibleProperty: placementModeProperty,
        },
        {
          label: screenStrings.legalSlotsStringProperty,
          value: new DerivedProperty([model.legalSlotCountProperty], (count) => `${count}`),
          valueFill: CrystalLatticeColors.successColorProperty,
          visibleProperty: placementModeProperty,
        },
        {
          label: screenStrings.hatCountStringProperty,
          value: new DerivedProperty([model.hatCountsProperty], (counts) => `${counts.total}`),
          visibleProperty: einsteinModeProperty,
        },
        {
          label: screenStrings.reflectedCountStringProperty,
          value: new DerivedProperty([model.hatCountsProperty], (counts) => `${counts.reflected}`),
          visibleProperty: einsteinModeProperty,
        },
        {
          label: screenStrings.pointCountStringProperty,
          value: new DerivedProperty([model.scatterersProperty], (points) => `${points.length}`),
        },
        {
          label: screenStrings.peakCountStringProperty,
          value: new DerivedProperty([model.peakCountProperty], (count) => `${count}`),
          visibleProperty: advancedVisibleProperty,
        },
        {
          label: screenStrings.symmetryOrderStringProperty,
          value: new DerivedProperty(
            [model.symmetryOrderProperty, screenStrings.symmetryNotDeterminedStringProperty],
            (order, notDetermined) => (order === null ? notDetermined : `${order}`),
          ),
          valueFill: CrystalLatticeColors.warningColorProperty,
        },
      ],
      { titleProperty: commonStrings.quantitiesStringProperty },
    );

    // ── Placement feedback ────────────────────────────────────────────────────
    // One line, under the board where the refusal happened: what the outlines
    // mean, or — when a drop has just been refused, or the board has run out of
    // legal moves — what went wrong. A dead end is not a failure state to be
    // hidden; it is the reason nobody grows large Penrose tilings this way.
    const placementFeedback = new RichText(
      new DerivedProperty(
        [
          model.placementRefusedProperty,
          model.legalSlotCountProperty,
          model.candidatesProperty,
          screenStrings.illegalPlacementStringProperty,
          screenStrings.stuckNoteStringProperty,
          screenStrings.placementHintStringProperty,
          screenStrings.noSlotsForShapeStringProperty,
        ],
        (refused, legalSlots, candidates, illegal, stuck, hint, otherShape) => {
          if (refused) {
            return illegal;
          }
          if (legalSlots > 0) {
            return hint;
          }
          return candidates.some((candidate) => candidate.legal) ? otherShape : stuck;
        },
      ),
      {
        font: new PhetFont(READOUT_FONT_SIZE - 1),
        fill: CrystalLatticeColors.textColorProperty,
        lineWrap: tilingSize + diffractionSize,
        left: SCREEN_VIEW_MARGIN,
        bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
      },
    );
    model.placementRefusedProperty.link(() => {
      placementFeedback.fill = model.placementRefusedProperty.value
        ? CrystalLatticeColors.warningColorProperty
        : CrystalLatticeColors.textColorProperty;
    });
    model.modeProperty.link((mode) => {
      placementFeedback.visible = mode === TilingMode.PLACEMENT;
    });
    this.addChild(placementFeedback);

    // ── Notes ─────────────────────────────────────────────────────────────────
    // Shechtman's measurement is what turns this screen from a geometry puzzle
    // into physics, but it belongs to the ten-fold pattern alone, so each note
    // appears only beside the structure it is true of. Hand placement has its own
    // feedback line in this space.
    const notesWidth = this.layoutBounds.width - CONTROL_PANEL_WIDTH - 5 * SCREEN_VIEW_MARGIN;
    const notes = new VBox({
      align: "left",
      spacing: 6,
      children: [
        wrappedNote(
          screenStrings.forbiddenNoteStringProperty,
          notesWidth,
          new DerivedProperty(
            [model.modeProperty],
            (mode) => mode === TilingMode.PENROSE || mode === TilingMode.PERIODIC,
          ),
        ),
        wrappedNote(screenStrings.shechtmanNoteStringProperty, notesWidth, penroseModeProperty),
        wrappedNote(screenStrings.hatSpectreNoteStringProperty, notesWidth, einsteinModeProperty),
      ],
      left: SCREEN_VIEW_MARGIN,
      top: playArea.bottom + 2 * PANEL_ROW_SPACING,
      maxHeight: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN - playArea.bottom - 2 * PANEL_ROW_SPACING,
    });
    this.addChild(notes);

    this.addChild(
      new VBox({
        align: "left",
        spacing: CONTROL_COLUMN_SPACING,
        children: [controlsPanel, quantitiesPanel],
        right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
        top: SCREEN_VIEW_MARGIN,
        maxWidth: CONTROL_PANEL_WIDTH + 2 * PANEL_ROW_SPACING,
        // Stop short of the Reset All button's corner so the readouts never sit
        // underneath it.
        maxHeight: this.layoutBounds.height - 3 * SCREEN_VIEW_MARGIN - RESET_BUTTON_CLEARANCE,
      }),
    );

    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => model.reset(),
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(resetAllButton);

    this.addChild(
      new Node({
        pdomOrder: [
          modeRadio,
          // The board's own pdomOrder names its layers, so the palette and the
          // slots keep a stable place here even though the slots are rebuilt
          // after every placement.
          placementNode,
          deflateButton,
          inflateButton,
          undoButton,
          clearButton,
          orientationsCheckbox,
          metatilesCheckbox,
          reflectedCheckbox,
          compareCheckbox,
          diffractionNode,
          resetAllButton,
        ],
      }),
    );

    // ── Accessibility: context responses ──────────────────────────────────────
    const symmetryPhraseProperty = symmetryPhraseStringProperty(model.symmetryOrderProperty);
    const tilingUtterance = new Utterance();
    const tilingMultilink = Multilink.lazyMultilink(
      // The pattern itself, not the mode and step count behind it: by the time it
      // changes, the numbers read below are already the new ones.
      [model.diffractionProperty],
      () => {
        if (model.modeProperty.value === TilingMode.PLACEMENT) {
          return;
        }
        tilingUtterance.alert = StringUtils.fillIn(a11y.responses.tilingUpdatedStringProperty.value, {
          symmetry: symmetryPhraseProperty.value,
          peaks: model.peakCountProperty.value,
        });
        this.addAccessibleContextResponse(tilingUtterance);
      },
    );

    const placementUtterance = new Utterance();
    const onPlacedChange = () => {
      if (model.modeProperty.value !== TilingMode.PLACEMENT) {
        return;
      }
      placementUtterance.alert = StringUtils.fillIn(a11y.responses.tilePlacedStringProperty.value, {
        placed: model.placedRhombiProperty.value.length,
        legal: model.legalSlotCountProperty.value,
      });
      this.addAccessibleContextResponse(placementUtterance);
    };
    model.placedRhombiProperty.lazyLink(onPlacedChange);

    // The emitter rather than the flag, so that a second refusal in a row speaks too.
    const onRefused = () => {
      placementUtterance.alert = screenStrings.illegalPlacementStringProperty.value;
      this.addAccessibleContextResponse(placementUtterance);
    };
    model.placementRefusedEmitter.addListener(onRefused);

    this.addDisposable({
      dispose: () => {
        tilingMultilink.dispose();
        model.placedRhombiProperty.unlink(onPlacedChange);
        model.placementRefusedEmitter.removeListener(onRefused);
        symmetryPhraseProperty.dispose();
      },
    });
  }

  /** No view-side state beyond what the model drives. */
  public reset(): void {
    // Intentionally empty — every visible piece of this screen is model-driven.
  }
}

/** A small caption over one half of the play area. */
function sectionLabel(labelProperty: TReadOnlyProperty<string>): Text {
  return new Text(labelProperty, {
    font: new PhetFont({ size: READOUT_FONT_SIZE, weight: "bold" }),
    fill: CrystalLatticeColors.textColorProperty,
  });
}

/** One of the explanatory notes, wrapped to the width under the play area. */
function wrappedNote(
  textProperty: TReadOnlyProperty<string>,
  lineWrap: number,
  visibleProperty: TReadOnlyProperty<boolean>,
): RichText {
  return new RichText(textProperty, {
    font: new PhetFont(READOUT_FONT_SIZE),
    fill: CrystalLatticeColors.textColorProperty,
    lineWrap,
    visibleProperty,
  });
}
