/**
 * Lattice2DNode.ts
 *
 * The play area of the 2D Lattices screen: the lattice points themselves, the
 * two draggable primitive-vector handles anchored at the highlighted origin
 * atom, and the optional overlays (primitive cell, Wigner–Seitz cell and its
 * bisector construction, nearest-neighbour shell).
 *
 * Model coordinates are nanometres with +y up; view coordinates are pixels with
 * +y down, so a single ModelViewTransform2 handles the flip and the scale, and
 * every geometry function stays in model units.
 *
 * The handles live in a layer outside the rebuilt vector arrows. Recreating a
 * handle inside `rebuild()` would replace it on every drag sample and kill the
 * pointer / keyboard gesture mid-stroke (the same trap Screen 4 documents for
 * Miller intercept handles).
 */

import { Multilink, type TReadOnlyProperty, type UnknownMultilink } from "scenerystack/axon";
import { Bounds2, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { ModelViewTransform2 } from "scenerystack/phetcommon";
import { Circle, DragListener, KeyboardDragListener, Node, type NodeOptions, Path } from "scenerystack/scenery";
import { AccessibleInteractiveOptions, ArrowNode } from "scenerystack/scenery-phet";
import CrystalLatticeColors from "../../CrystalLatticeColors.js";
import { DEFAULT_LATTICE_VECTOR_NM, OUTLINE_LINE_WIDTH } from "../../CrystalLatticeConstants.js";
import {
  firstCoordinationShell,
  generateCenteringPoints,
  generateLatticePoints,
  type Lattice2DParameters,
  primitiveCellCorners,
  primitiveVector1,
  primitiveVector2,
  rangeCovering,
  wignerSeitzBisectors,
  wignerSeitzCell,
} from "../../common/model/Lattice2D.js";
import { AtomNode } from "../../common/view/AtomNode.js";
import { replaceChildren } from "../../common/view/replaceChildren.js";
import { LATTICE_VECTOR_RANGE, type Lattices2DModel } from "../model/Lattices2DModel.js";

/** Radius of an ordinary lattice point, in view pixels. */
const POINT_RADIUS = 6;

/** Radius of the origin atom, drawn larger since it anchors the two handles. */
const ORIGIN_RADIUS = 9;

/** Radius of a draggable vector handle, sized for a comfortable touch target. */
const HANDLE_RADIUS = 11;

/**
 * How far a handle's touch and mouse areas extend past its drawn edge, px. The
 * drawn circle is small; the larger target makes it easy to grab by touch.
 */
const HANDLE_TOUCH_DILATION = 10;
const HANDLE_MOUSE_DILATION = 4;

/** View-pixel step for a vector tip under the arrow keys. Shift uses a quarter of this. */
const KEYBOARD_DRAG_DELTA_PX = 8;

const KEYBOARD_SHIFT_DRAG_DELTA_PX = KEYBOARD_DRAG_DELTA_PX / 4;

export type Lattice2DNodeOptions = NodeOptions;

export class Lattice2DNode extends Node {
  private readonly model: Lattices2DModel;
  private readonly modelViewTransform: ModelViewTransform2;
  /** The visible square in model units, grown by an atom's radius so edge atoms still show. */
  private readonly frameBounds: Bounds2;

  private readonly overlayLayer = new Node();
  private readonly pointLayer = new Node();
  private readonly vectorLayer = new Node();
  /** Persistent handles — never children of a rebuilt layer. */
  private readonly handleLayer = new Node();
  private readonly handleA1: Circle;
  private readonly handleA2: Circle;
  /**
   * Disposed with the node: the KeyboardDragListeners' hotkeys link to scenery's
   * module-level key-string Properties, which would otherwise pin the handles.
   */
  private readonly handleListeners: { node: Node; listener: DragListener | KeyboardDragListener }[] = [];

  private readonly multilink: UnknownMultilink;

  /**
   * @param model - the screen model
   * @param viewSize - the square play-area size in pixels
   * @param handleA1Name - accessible name for the first-vector tip
   * @param handleA2Name - accessible name for the second-vector tip
   * @param providedOptions
   */
  public constructor(
    model: Lattices2DModel,
    viewSize: number,
    handleA1Name: TReadOnlyProperty<string>,
    handleA2Name: TReadOnlyProperty<string>,
    providedOptions?: Lattice2DNodeOptions,
  ) {
    super(providedOptions);
    this.model = model;

    // Fix the scale once, from the default vector length, rather than fitting
    // the current lattice: a scale that rescaled as the sliders moved would
    // hide the very thing the sliders change. Six default-length cells fill
    // the half-width, so the widest lattice still shows several cells either side.
    const modelExtent = 6 * DEFAULT_LATTICE_VECTOR_NM;
    const scale = viewSize / (2 * modelExtent);
    this.modelViewTransform = ModelViewTransform2.createSinglePointScaleInvertedYMapping(
      Vector2.ZERO,
      new Vector2(viewSize / 2, viewSize / 2),
      scale,
    );
    const frameHalfWidth = modelExtent + POINT_RADIUS / scale;
    this.frameBounds = new Bounds2(-frameHalfWidth, -frameHalfWidth, frameHalfWidth, frameHalfWidth);

    this.handleA1 = this.createHandle(CrystalLatticeColors.vectorAColorProperty, handleA1Name, true);
    this.handleA2 = this.createHandle(CrystalLatticeColors.vectorBColorProperty, handleA2Name, false);
    this.handleLayer.children = [this.handleA1, this.handleA2];

    this.addChild(this.overlayLayer);
    this.addChild(this.pointLayer);
    this.addChild(this.vectorLayer);
    this.addChild(this.handleLayer);

    this.multilink = Multilink.multilink(
      [
        model.parametersProperty,
        model.showPrimitiveCellProperty,
        model.showWignerSeitzProperty,
        model.showBisectorsProperty,
        model.showCoordinationProperty,
      ],
      () => this.rebuild(),
    );
  }

  /** The two tip handles, for ScreenView PDOM order. */
  public getHandles(): readonly Node[] {
    return [this.handleA1, this.handleA2];
  }

  /** Rebuilds every layer for the current parameters and overlay toggles. */
  private rebuild(): void {
    const parameters = this.model.parametersProperty.value;
    this.rebuildOverlays(parameters);
    this.rebuildPoints(parameters);
    this.rebuildVectors(parameters);
  }

  /** Unit cell, Wigner–Seitz cell, bisector construction, coordination shell. */
  private rebuildOverlays(parameters: Lattice2DParameters): void {
    const children: Node[] = [];

    if (this.model.showPrimitiveCellProperty.value) {
      children.push(
        new Path(this.polygonShape(primitiveCellCorners(parameters)), {
          fill: CrystalLatticeColors.cellFillColorProperty,
          stroke: CrystalLatticeColors.cellOutlineColorProperty,
          lineWidth: OUTLINE_LINE_WIDTH,
          lineDash: [6, 4],
        }),
      );
    }

    if (this.model.showBisectorsProperty.value) {
      // Each contributing neighbour gets a spoke out to it and the perpendicular
      // bisector of that spoke — the construction as it is drawn by hand.
      for (const { neighbor, midpoint } of wignerSeitzBisectors(parameters)) {
        const perpendicular = new Vector2(-neighbor.y, neighbor.x).normalized().timesScalar(neighbor.magnitude);
        children.push(
          new Path(this.lineShape(Vector2.ZERO, neighbor), {
            stroke: CrystalLatticeColors.wignerSeitzColorProperty,
            lineWidth: 1,
            opacity: 0.5,
          }),
          new Path(this.lineShape(midpoint.minus(perpendicular), midpoint.plus(perpendicular)), {
            stroke: CrystalLatticeColors.wignerSeitzColorProperty,
            lineWidth: 1,
            lineDash: [3, 3],
            opacity: 0.7,
          }),
        );
      }
    }

    if (this.model.showWignerSeitzProperty.value) {
      const cell = wignerSeitzCell(parameters);
      if (cell.length > 0) {
        children.push(
          new Path(this.polygonShape(cell), {
            fill: CrystalLatticeColors.cellFillColorProperty,
            stroke: CrystalLatticeColors.wignerSeitzColorProperty,
            lineWidth: OUTLINE_LINE_WIDTH,
          }),
        );
      }
    }

    if (this.model.showCoordinationProperty.value) {
      const shell = firstCoordinationShell(parameters);
      children.push(
        new Circle(this.modelViewTransform.modelToViewDeltaX(shell.distance), {
          center: this.modelViewTransform.modelToViewPosition(Vector2.ZERO),
          stroke: CrystalLatticeColors.successColorProperty,
          lineWidth: OUTLINE_LINE_WIDTH,
          lineDash: [5, 5],
        }),
      );
    }

    replaceChildren(this.overlayLayer, children);
  }

  /** The lattice points, plus the centring basis atoms when the motif has two. */
  private rebuildPoints(parameters: Lattice2DParameters): void {
    const children: Node[] = [];

    // Fill the whole frame whatever the vectors are, or a lattice of short ones
    // would look like a finite crystal. One extra cell covers the centring atoms.
    const frame = this.frameBounds;
    const range = rangeCovering(parameters, frame.width / Math.SQRT2) + 1;
    const inFrame = (point: Vector2): boolean => frame.containsPoint(point);

    for (const point of generateLatticePoints(parameters, range).filter(inFrame)) {
      const isOrigin = point.magnitude < 1e-9;
      children.push(
        new AtomNode(isOrigin ? ORIGIN_RADIUS : POINT_RADIUS, {
          center: this.modelViewTransform.modelToViewPosition(point),
          baseColor: isOrigin ? CrystalLatticeColors.originAtomColorProperty : CrystalLatticeColors.atomColorProperty,
        }),
      );
    }

    if (parameters.centered === true) {
      for (const point of generateCenteringPoints(parameters, range).filter(inFrame)) {
        children.push(
          new AtomNode(POINT_RADIUS, {
            center: this.modelViewTransform.modelToViewPosition(point),
            baseColor: CrystalLatticeColors.centeringAtomColorProperty,
          }),
        );
      }
    }

    replaceChildren(this.pointLayer, children);
  }

  /** The two primitive-vector arrows; handle positions update in place. */
  private rebuildVectors(parameters: Lattice2DParameters): void {
    const origin = this.modelViewTransform.modelToViewPosition(Vector2.ZERO);
    const tip1 = this.modelViewTransform.modelToViewPosition(primitiveVector1(parameters));
    const tip2 = this.modelViewTransform.modelToViewPosition(primitiveVector2(parameters));

    replaceChildren(this.vectorLayer, [
      new ArrowNode(origin.x, origin.y, tip1.x, tip1.y, {
        fill: CrystalLatticeColors.vectorAColorProperty,
        stroke: CrystalLatticeColors.vectorAColorProperty,
        headHeight: 12,
        headWidth: 12,
        tailWidth: 3,
      }),
      new ArrowNode(origin.x, origin.y, tip2.x, tip2.y, {
        fill: CrystalLatticeColors.vectorBColorProperty,
        stroke: CrystalLatticeColors.vectorBColorProperty,
        headHeight: 12,
        headWidth: 12,
        tailWidth: 3,
      }),
    ]);

    this.handleA1.center = tip1;
    this.handleA2.center = tip2;
  }

  /**
   * A draggable handle at a vector's tip.
   *
   * Dragging a₁'s handle changes only |a₁| — a₁ is the frame's reference
   * direction and is always along +x, so letting it rotate would just spin the
   * whole picture without changing the lattice. Dragging a₂'s handle changes
   * both |a₂| and γ, which is where the interesting exploration lives.
   */
  private createHandle(
    fill: (typeof CrystalLatticeColors)["vectorAColorProperty"],
    accessibleName: TReadOnlyProperty<string>,
    isFirstVector: boolean,
  ): Circle {
    const handle = new Circle(HANDLE_RADIUS, {
      fill,
      stroke: CrystalLatticeColors.atomStrokeColorProperty,
      lineWidth: 2,
      cursor: "pointer",
      ...AccessibleInteractiveOptions,
      accessibleName,
      focusHighlight: Shape.circle(0, 0, HANDLE_RADIUS + 5),
    });
    handle.touchArea = handle.localBounds.dilated(HANDLE_TOUCH_DILATION);
    handle.mouseArea = handle.localBounds.dilated(HANDLE_MOUSE_DILATION);

    const dragListener = new DragListener({
      applyOffset: false,
      drag: (event) => {
        this.applyTipFromView(this.globalToLocalPoint(event.pointer.point), isFirstVector);
      },
    });

    // Same model write as the pointer drag. Arrows are not also bound by a KeyboardListener.
    const keyboardDragListener = new KeyboardDragListener({
      dragDelta: KEYBOARD_DRAG_DELTA_PX,
      shiftDragDelta: KEYBOARD_SHIFT_DRAG_DELTA_PX,
      drag: (_event, listener) => {
        this.applyTipFromView(handle.center.plus(listener.modelDelta), isFirstVector);
      },
    });

    for (const listener of [dragListener, keyboardDragListener]) {
      handle.addInputListener(listener);
      this.handleListeners.push({ node: handle, listener });
    }

    return handle;
  }

  /** Writes a tip's view position back into the corresponding model Properties. */
  private applyTipFromView(localPoint: Vector2, isFirstVector: boolean): void {
    const modelPoint = this.modelViewTransform.viewToModelPosition(localPoint);
    if (isFirstVector) {
      this.model.a1Property.value = LATTICE_VECTOR_RANGE.constrainValue(Math.abs(modelPoint.x));
    } else {
      this.model.setSecondVectorTip(modelPoint);
    }
  }

  /** A closed Kite Shape through model-space points, mapped to view space. */
  private polygonShape(points: readonly Vector2[]): Shape {
    const shape = new Shape();
    points.forEach((point, index) => {
      const view = this.modelViewTransform.modelToViewPosition(point);
      if (index === 0) {
        shape.moveTo(view.x, view.y);
      } else {
        shape.lineTo(view.x, view.y);
      }
    });
    return shape.close();
  }

  /** A single model-space segment, mapped to view space. */
  private lineShape(from: Vector2, to: Vector2): Shape {
    const start = this.modelViewTransform.modelToViewPosition(from);
    const end = this.modelViewTransform.modelToViewPosition(to);
    return new Shape().moveTo(start.x, start.y).lineTo(end.x, end.y);
  }

  public override dispose(): void {
    this.multilink.dispose();
    for (const { node, listener } of this.handleListeners) {
      node.removeInputListener(listener);
      listener.dispose();
    }
    // The handles link to their accessible-name Properties and the rebuilt
    // layers hold AtomNodes that link color Properties; Node.dispose() does not
    // dispose children.
    for (const layer of [this.overlayLayer, this.pointLayer, this.vectorLayer, this.handleLayer]) {
      layer.disposeSubtree();
    }
    super.dispose();
  }
}
