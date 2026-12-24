/**
 * PlacementNode.ts
 *
 * The hand-placement board: the tiles a student has laid down, an outlined slot
 * at every place a next tile could go, and a two-tile palette to drag from.
 *
 * ── Why the slots are enumerated rather than free-form ────────────────────────
 * Free dragging would make the student fight the pointer for a fit that is
 * already determined — a rhombus attached to a boundary edge has only one
 * position per shape per side. So the model enumerates those positions and the
 * board snaps a drag to the nearest one. What is left for the student to decide
 * is the thing that matters: *which* slot, and therefore whether the vertex it
 * closes is one a Penrose tiling contains.
 *
 * ── Why the forbidden slots are drawn ─────────────────────────────────────────
 * The illegal candidates are exactly the point of the screen. They fit the shapes
 * flush and are still refused, which is the whole content of "matching rules":
 * geometry alone does not forbid periodicity, the vertex atlas does. Hiding them
 * would leave a student thinking the tiles simply do not fit.
 *
 * ── When the board rescales ───────────────────────────────────────────────────
 * The board opens at a comfortable scale and keeps it while every slot fits in
 * the frame. Once a slot would fall outside, the board refits after each
 * placement, so that no slot is ever out of reach or clipped. The fit counts the
 * slots of both shapes, which means that it changes only when a tile is placed or
 * removed: never during a drag, and never when the other shape is picked up.
 */

import { Multilink, PatternStringProperty, type TReadOnlyProperty, type UnknownMultilink } from "scenerystack/axon";
import { Bounds2, toFixed, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { DragListener, FireListener, Node, type NodeOptions, Path } from "scenerystack/scenery";
import CrystalLatticeColors from "../../CrystalLatticeColors.js";
import {
  type PenroseRhombus,
  type PlacementCandidate,
  RhombusType,
  rhombusAt,
} from "../../common/model/PenroseTiling.js";
import { replaceChildren } from "../../common/view/replaceChildren.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { AperiodicOrderModel } from "../model/AperiodicOrderModel.js";

/** Model units the board spans across its width at its opening scale — about six tile edges. */
const BOARD_EXTENT = 6;

/** Outline width of a candidate slot, in view pixels. */
const SLOT_LINE_WIDTH = 2;

/** How near a dropped ghost must land to a slot's centre to count, in tile edges. */
const SNAP_RADIUS = 0.9;

/** Gap between the board and the palette below it, and between the palette tiles, in view pixels. */
const PALETTE_MARGIN = 10;

/** Gap left between a refitted patch and the edge of the board, in view pixels. */
const FIT_MARGIN = 4;

/** How far a pointer must travel, in view pixels, before a press on the palette counts as a drag. */
const DRAG_THRESHOLD = 8;

/** Distance added to a forbidden slot when choosing where focus goes; larger than any board. */
const FORBIDDEN_SLOT_PENALTY = 1000;

export type PlacementNodeOptions = NodeOptions;

export class PlacementNode extends Node {
  private readonly model: AperiodicOrderModel;

  /** Side of the square board, in view pixels. */
  private readonly viewSize: number;

  /** Model units → view pixels before any refit, and always on the palette. */
  private readonly baseScale: number;

  /** Model units → view pixels on the board now. Named to avoid Node's own `scale` method. */
  private modelScale: number;

  /** The model point drawn at the centre of the board. */
  private modelCenter = Vector2.ZERO;

  /** Holds what is clipped to the board: the tiles and the slots. */
  private readonly boardLayer = new Node();
  private readonly tileLayer = new Node();
  private readonly slotLayer = new Node();
  /** The candidate behind each child of the slot layer, in the same order. */
  private slotCandidates: readonly PlacementCandidate[] = [];
  private readonly paletteLayer = new Node();
  /** Holds the tile being dragged, above everything else. */
  private readonly ghostLayer = new Node();

  private readonly multilink: UnknownMultilink;

  /** Unlinks the palette tiles' pressed state from the model. */
  private readonly disposePalette: () => void;

  public constructor(model: AperiodicOrderModel, viewSize: number, providedOptions?: PlacementNodeOptions) {
    super(providedOptions);
    this.model = model;
    this.viewSize = viewSize;
    this.baseScale = viewSize / BOARD_EXTENT;
    this.modelScale = this.baseScale;

    this.boardLayer.children = [this.tileLayer, this.slotLayer];
    this.boardLayer.clipArea = Shape.rectangle(-viewSize / 2, -viewSize / 2, viewSize, viewSize);
    this.children = [this.boardLayer, this.paletteLayer, this.ghostLayer];
    // Layers, not their contents: the slots are rebuilt after every placement,
    // and naming the layer keeps the traversal order stable across that. Palette
    // first, because choosing a shape comes before choosing where to put it.
    this.pdomOrder = [this.paletteLayer, this.slotLayer];
    this.disposePalette = this.buildPalette(viewSize);

    this.multilink = Multilink.multilink([model.placedRhombiProperty, model.selectedCandidatesProperty], () =>
      this.rebuild(),
    );
  }

  /** Redraws the placed tiles and the slots on offer. */
  private rebuild(): void {
    this.fitBoard();
    replaceChildren(
      this.tileLayer,
      this.model.placedRhombiProperty.value.map((rhombus) => this.createTilePath(rhombus)),
    );

    const a11y = StringManager.getInstance().getAperiodicOrderA11yStrings();
    const slots = inReadingOrder(this.model.selectedCandidatesProperty.value);
    this.slotCandidates = slots;
    replaceChildren(
      this.slotLayer,
      slots.map((candidate, index) => {
        // Dozens of slots can be on offer, so each name carries a number and a
        // position to tell them apart.
        const centre = centroidOf(candidate.rhombus);
        const accessibleName = new PatternStringProperty(
          candidate.legal ? a11y.controls.legalSlotStringProperty : a11y.controls.illegalSlotStringProperty,
          { number: index + 1, total: slots.length, x: toFixed(centre.x, 1), y: toFixed(centre.y, 1) },
        );
        const slotShape = this.rhombusShape(candidate.rhombus);
        const slot = new Path(slotShape, {
          // No fill: a slot is a place, not a tile, and a filled one reads as
          // already played.
          fill: null,
          stroke: candidate.legal
            ? CrystalLatticeColors.successColorProperty
            : CrystalLatticeColors.warningColorProperty,
          lineWidth: SLOT_LINE_WIDTH,
          lineDash: candidate.legal ? [] : [4, 3],
          cursor: "pointer",
          tagName: "button",
          focusable: true,
          focusHighlight: slotShape,
          accessibleName,
        });
        slot.addDisposable(accessibleName);

        // FireListener rather than a press handler: it fires on a click and on
        // Enter or Space from the PDOM, so the keyboard path is the same code.
        slot.addInputListener(
          new FireListener({
            fire: (event) => {
              // Placing a tile rebuilds every slot, this one included, so keyboard
              // focus has to be handed on or it falls back to the page body.
              if (this.model.placeTile(candidate) && event?.isFromPDOM()) {
                this.focusNear(candidate);
              }
            },
          }),
        );

        return slot;
      }),
    );
  }

  /** Chooses the board's scale and centre so that every tile and slot is inside the frame. */
  private fitBoard(): void {
    const bounds = Bounds2.NOTHING.copy();
    for (const rhombus of [
      ...this.model.placedRhombiProperty.value,
      ...this.model.candidatesProperty.value.map((candidate) => candidate.rhombus),
    ]) {
      for (const vertex of rhombus.vertices) {
        bounds.addPoint(vertex);
      }
    }

    const available = this.viewSize - 2 * FIT_MARGIN;
    const halfExtent = available / 2 / this.baseScale;
    if (new Bounds2(-halfExtent, -halfExtent, halfExtent, halfExtent).containsBounds(bounds)) {
      this.modelScale = this.baseScale;
      this.modelCenter = Vector2.ZERO;
    } else {
      this.modelScale = Math.min(this.baseScale, available / Math.max(bounds.width, bounds.height));
      this.modelCenter = bounds.center;
    }
  }

  /**
   * Focuses the slot nearest a tile that has just been placed, a legal one if
   * there is any. With no slot left for this shape, focus goes to the palette,
   * where the other shape is.
   */
  private focusNear(placed: PlacementCandidate): void {
    const target = centroidOf(placed.rhombus);
    let nearest: Node | null = null;
    let nearestCost = Number.POSITIVE_INFINITY;

    this.slotCandidates.forEach((candidate, index) => {
      const distance = centroidOf(candidate.rhombus).distance(target);
      // Legal slots come before every forbidden one, however far away they are.
      const cost = candidate.legal ? distance : distance + FORBIDDEN_SLOT_PENALTY;
      if (cost < nearestCost) {
        nearest = this.slotLayer.getChildAt(index);
        nearestCost = cost;
      }
    });
    (nearest ?? this.paletteLayer.getChildAt(0)).focus();
  }

  /**
   * The two draggable source tiles, parked below the board so that they never
   * cover a slot.
   *
   * They are laid out from their measured bounds rather than from a nominal
   * inset: the two rhombi have very different widths, and a fixed inset either
   * clips the wide one or strands the narrow one.
   */
  private buildPalette(viewSize: number): () => void {
    const strings = StringManager.getInstance().getAperiodicOrderA11yStrings();
    const thick = this.createPaletteTile(RhombusType.THICK, strings.controls.paletteThickStringProperty);
    const thin = this.createPaletteTile(RhombusType.THIN, strings.controls.paletteThinStringProperty);

    // Each tile is a toggle button: aria-pressed tells a screen-reader user
    // which shape the slot buttons will place.
    const updatePressed = (selected: RhombusType): void => {
      thick.setPDOMAttribute("aria-pressed", selected === RhombusType.THICK);
      thin.setPDOMAttribute("aria-pressed", selected === RhombusType.THIN);
    };
    this.model.selectedTileProperty.link(updatePressed);
    this.paletteLayer.children = [thick, thin];

    const top = viewSize / 2 + PALETTE_MARGIN;
    thick.right = -PALETTE_MARGIN / 2;
    thick.top = top;
    thin.left = PALETTE_MARGIN / 2;
    thin.centerY = thick.centerY;

    return () => this.model.selectedTileProperty.unlink(updatePressed);
  }

  /**
   * One palette tile. Dragging it moves a ghost, and releasing hands the nearest
   * slot of the same shape to the model; the palette tile itself never moves, so
   * the source is always where the student left it.
   */
  private createPaletteTile(type: RhombusType, accessibleName: TReadOnlyProperty<string>): Node {
    const shape = polygonShape(
      rhombusAt(type, Vector2.ZERO, 0).vertices.map(
        (vertex) => new Vector2(vertex.x * this.baseScale, -vertex.y * this.baseScale),
      ),
    );
    const tile = new Path(shape, {
      fill: fillFor(type),
      stroke: CrystalLatticeColors.tileStrokeColorProperty,
      lineWidth: 1.5,
      cursor: "pointer",
      tagName: "button",
      focusable: true,
      focusHighlight: shape,
      accessibleName,
    });
    const ghost = new Path(shape, { fill: fillFor(type), opacity: 0.7, visible: false });
    this.ghostLayer.addChild(ghost);

    // Pointer-only: dragging a tile to a slot. Tiles and slots are buttons with FireListeners, so
    // Enter or Space arms a shape and places it.
    let pressPoint = Vector2.ZERO;
    tile.addInputListener(
      new DragListener({
        applyOffset: false,
        press: (event) => {
          // Selecting on press means a drag and a plain click agree about which
          // shape is armed, so the keyboard path and the pointer path never
          // disagree about what a slot is about to receive.
          this.model.selectedTileProperty.value = type;
          pressPoint = this.globalToLocalPoint(event.pointer.point);
          // Match the board, so that the ghost is the size of the slot it goes into.
          ghost.setScaleMagnitude(this.modelScale / this.baseScale);
        },
        drag: (event) => {
          const point = this.globalToLocalPoint(event.pointer.point);
          ghost.visible ||= point.distance(pressPoint) >= DRAG_THRESHOLD;
          ghost.center = point;
        },
        release: (event) => {
          // The ghost shows only once the pointer has really travelled. Without
          // that, the press was a click to pick a shape and drops nothing.
          const wasDragged = ghost.visible;
          ghost.visible = false;
          if (event !== null && wasDragged) {
            this.dropAt(this.globalToLocalPoint(event.pointer.point), type);
          }
        },
      }),
    );

    // Enter or Space (and a click) arm this shape without a drag, so the tile is
    // a working control from the keyboard rather than a dead tab stop.
    tile.addInputListener(
      new FireListener({
        fire: () => {
          this.model.selectedTileProperty.value = type;
        },
      }),
    );

    return tile;
  }

  /** Places the nearest slot of the dragged shape, if the drop landed near one. */
  private dropAt(localPoint: Vector2, type: RhombusType): void {
    let nearest: PlacementCandidate | null = null;
    let nearestDistance = SNAP_RADIUS * this.modelScale;

    for (const candidate of this.model.candidatesProperty.value) {
      if (candidate.rhombus.type !== type) {
        continue;
      }
      const distance = this.toView(centroidOf(candidate.rhombus)).distance(localPoint);
      if (distance < nearestDistance) {
        nearest = candidate;
        nearestDistance = distance;
      }
    }

    if (nearest !== null) {
      this.model.placeTile(nearest);
    }
  }

  /** A placed tile, filled by shape. */
  private createTilePath(rhombus: PenroseRhombus): Path {
    return new Path(this.rhombusShape(rhombus), {
      fill: fillFor(rhombus.type),
      stroke: CrystalLatticeColors.tileStrokeColorProperty,
      lineWidth: 1.5,
    });
  }

  /** A rhombus as a closed view-space Shape. */
  private rhombusShape(rhombus: PenroseRhombus): Shape {
    return polygonShape(rhombus.vertices.map((vertex) => this.toView(vertex)));
  }

  /** Model position → board pixels. Model +y is up; view +y is down. */
  private toView(point: Vector2): Vector2 {
    const offset = point.minus(this.modelCenter);
    return new Vector2(offset.x * this.modelScale, -offset.y * this.modelScale);
  }

  public override dispose(): void {
    this.multilink.dispose();
    this.disposePalette();

    // Node.dispose() only detaches descendants. The slots and palette tiles link
    // to the shared accessible-name string Properties, and their input listeners
    // close over this node, so they must be disposed too or those strings keep
    // the board alive.
    for (const layer of [this.tileLayer, this.slotLayer, this.paletteLayer, this.ghostLayer]) {
      layer.disposeSubtree();
    }
    super.dispose();
  }
}

/** Slots from the top of the board down, and left to right within a row. */
function inReadingOrder(candidates: readonly PlacementCandidate[]): PlacementCandidate[] {
  return candidates
    .map((candidate) => ({ candidate, centre: centroidOf(candidate.rhombus) }))
    .sort((a, b) => (Math.abs(a.centre.y - b.centre.y) > 1e-6 ? b.centre.y - a.centre.y : a.centre.x - b.centre.x))
    .map(({ candidate }) => candidate);
}

/** A closed Kite Shape through view points. */
function polygonShape(points: readonly Vector2[]): Shape {
  const shape = new Shape();
  points.forEach((point, index) => {
    if (index === 0) {
      shape.moveTo(point.x, point.y);
    } else {
      shape.lineTo(point.x, point.y);
    }
  });
  return shape.close();
}

/** The fill that names a rhombus shape throughout the screen. */
function fillFor(type: RhombusType) {
  return type === RhombusType.THICK
    ? CrystalLatticeColors.thickRhombusColorProperty
    : CrystalLatticeColors.thinRhombusColorProperty;
}

/** The centre of a rhombus, in model units. */
function centroidOf(rhombus: PenroseRhombus): Vector2 {
  return rhombus.vertices.reduce((sum, vertex) => sum.plus(vertex), new Vector2(0, 0)).timesScalar(0.25);
}
