/**
 * Print-production renderer.
 *
 * The screen renderer stays colourful and labelled for teaching. This renderer
 * applies the math-graphics v2.2 rules instead:
 *  - no visible text, numbers or formulas;
 *  - 1 SVG user unit = 1 mm, with explicit mm width/height;
 *  - fixed 0.4 pt / 0.8 pt black strokes and 2 pt dashed guides;
 *  - Arrow 3 heads as filled paths (not markers);
 *  - real clipping of function graphs to the axis window;
 *  - 1.25 mm point markers and 2 mm right-angle marks;
 *  - a visible-bounds artboard plus the 0.4 pt margin.
 *
 * One {@link DiagramScene} drives both renderers so the print output can never
 * drift away from the geometry the user sees in the preview.
 */

import type { DiagramSpec } from './schema.ts';
import {
  ARROW3_HEIGHT_MM,
  ARROW3_LENGTH_MM,
  ARROW3_PATH,
  AXIS_STROKE_MM,
  CURVE_STROKE_MM,
  DASH_MM,
  INK_COLOR,
  MARGIN_MM,
  POINT_DIAMETER_MM,
  RIGHT_ANGLE_ARM_MM,
  SHADE_FILL,
  computePngSize,
  formatMm,
  type PrintTargetMm,
} from './printSpec.ts';
import {
  renderDiagram,
  type DiagramPrimitive,
  type DiagramScene,
} from './svgEngine.ts';

export interface PrintRenderOptions {
  targetMm: PrintTargetMm;
  /** Honour the preview toggle; when omitted the spec default is used. */
  showAxes?: boolean;
}

export interface PrintDiagnostics {
  targetMm: PrintTargetMm;
  scaleMmPerUnit: number;
  widthMm: number;
  heightMm: number;
  pngWidth: number;
  pngHeight: number;
  textFree: boolean;
  clippedPathCount: number;
  clippedSubpathCount: number;
  shapeCount: number;
  pointCount: number;
  arrowCount: number;
  axisStrokeMm: number;
  curveStrokeMm: number;
}

export interface PrintDiagram {
  svg: string;
  widthMm: number;
  heightMm: number;
  pngWidth: number;
  pngHeight: number;
  targetMm: PrintTargetMm;
  diagnostics: PrintDiagnostics;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface ClipRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const EPSILON = 1e-9;
const MAX_PNG_EDGE = 16384;

function emptyBounds(): Bounds {
  return {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
}

function isEmptyBounds(bounds: Bounds): boolean {
  return (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxY)
  );
}

function addPoint(bounds: Bounds, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < bounds.minX) bounds.minX = x;
  if (x > bounds.maxX) bounds.maxX = x;
  if (y < bounds.minY) bounds.minY = y;
  if (y > bounds.maxY) bounds.maxY = y;
}

function addBox(bounds: Bounds, minX: number, minY: number, maxX: number, maxY: number): void {
  addPoint(bounds, minX, minY);
  addPoint(bounds, maxX, maxY);
}

function padBounds(bounds: Bounds, amount: number): Bounds {
  return {
    minX: bounds.minX - amount,
    maxX: bounds.maxX + amount,
    minY: bounds.minY - amount,
    maxY: bounds.maxY + amount,
  };
}

/** Six-decimal rounding keeps mm coordinates exact enough for print. */
function fmt(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function normalizeRange(range: [number, number], fallback: [number, number]): [number, number] {
  let [min, max] = range;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return fallback;
  if (min > max) [min, max] = [max, min];
  if (max - min < EPSILON) {
    min -= 1;
    max += 1;
  }
  return [min, max];
}

/**
 * Clip an open polyline against an axis-aligned rectangle.
 *
 * Returns one or more subpaths. A discontinuity (a segment that leaves and
 * later re-enters the window) starts a new subpath, which is what the print
 * spec requires for restricted domains and separated branches.
 */
export function clipPolylineToRect(
  points: Array<{ x: number; y: number }>,
  rect: ClipRect
): Array<Array<{ x: number; y: number }>> {
  if (points.length < 2) return [];
  if (rect.maxX - rect.minX <= EPSILON || rect.maxY - rect.minY <= EPSILON) return [];

  const output: Array<Array<{ x: number; y: number }>> = [];
  let current: Array<{ x: number; y: number }> = [];

  const push = (point: { x: number; y: number }) => {
    const last = current[current.length - 1];
    if (!last || Math.abs(last.x - point.x) > 1e-9 || Math.abs(last.y - point.y) > 1e-9) {
      current.push(point);
    }
  };

  const flush = () => {
    if (current.length >= 2) output.push(current);
    current = [];
  };

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;

    let t0 = 0;
    let t1 = 1;
    let accept = true;

    const clipTest = (p: number, q: number): boolean => {
      if (Math.abs(p) < EPSILON) return q >= -EPSILON;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };

    accept =
      clipTest(-dx, a.x - rect.minX) &&
      clipTest(dx, rect.maxX - a.x) &&
      clipTest(-dy, a.y - rect.minY) &&
      clipTest(dy, rect.maxY - a.y);

    if (!accept || t1 - t0 < -EPSILON) {
      flush();
      continue;
    }

    const start = {
      x: a.x + dx * t0,
      y: a.y + dy * t0,
    };
    const end = {
      x: a.x + dx * t1,
      y: a.y + dy * t1,
    };

    const last = current[current.length - 1];
    const continues =
      last !== undefined &&
      Math.abs(last.x - start.x) <= 1e-6 &&
      Math.abs(last.y - start.y) <= 1e-6;

    if (!continues) {
      flush();
      push(start);
    }
    push(end);
  }

  flush();
  return output;
}

function arcBounds(
  bounds: Bounds,
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  includeCenter: boolean
): void {
  addPoint(bounds, cx + r * Math.cos((startDeg * Math.PI) / 180), cy + r * Math.sin((startDeg * Math.PI) / 180));
  addPoint(bounds, cx + r * Math.cos((endDeg * Math.PI) / 180), cy + r * Math.sin((endDeg * Math.PI) / 180));

  let sweep = endDeg - startDeg;
  while (sweep < 0) sweep += 360;
  const start = ((startDeg % 360) + 360) % 360;
  for (const cardinal of [0, 90, 180, 270]) {
    let delta = cardinal - start;
    while (delta < 0) delta += 360;
    if (delta <= sweep + EPSILON) {
      addPoint(bounds, cx + r * Math.cos((cardinal * Math.PI) / 180), cy + r * Math.sin((cardinal * Math.PI) / 180));
    }
  }
  if (includeCenter) addPoint(bounds, cx, cy);
}

interface ArrowGeometry {
  markup: string;
  bounds: Bounds;
}

function arrowHead(
  tipX: number,
  tipY: number,
  angleDeg: number,
  scale = 1
): ArrowGeometry {
  const angleRad = (angleDeg * Math.PI) / 180;
  const dirX = Math.cos(angleRad);
  const dirY = Math.sin(angleRad);
  const perpX = -dirY;
  const perpY = dirX;
  const backX = tipX - dirX * ARROW3_LENGTH_MM * scale;
  const backY = tipY - dirY * ARROW3_LENGTH_MM * scale;
  const halfHeight = (ARROW3_HEIGHT_MM / 2) * scale;

  const bounds = emptyBounds();
  addPoint(bounds, tipX, tipY);
  addPoint(bounds, backX + perpX * halfHeight, backY + perpY * halfHeight);
  addPoint(bounds, backX - perpX * halfHeight, backY - perpY * halfHeight);

  const transform =
    scale === 1
      ? `translate(${fmt(tipX)} ${fmt(tipY)}) rotate(${fmt(angleDeg)})`
      : `translate(${fmt(tipX)} ${fmt(tipY)}) rotate(${fmt(angleDeg)}) scale(${fmt(scale)})`;

  return {
    markup: `<path d="${ARROW3_PATH}" transform="${transform}" fill="${INK_COLOR}" />`,
    bounds,
  };
}

function polylinePath(points: Array<{ x: number; y: number }>): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point.x)} ${fmt(point.y)}`)
    .join(' ');
}

function pointMarkup(x: number, y: number): string {
  return `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(POINT_DIAMETER_MM / 2)}" fill="${INK_COLOR}" />`;
}

function pointBounds(bounds: Bounds, x: number, y: number): void {
  const r = POINT_DIAMETER_MM / 2;
  addBox(bounds, x - r, y - r, x + r, y + r);
}

export function renderPrintDiagram(
  spec: DiagramSpec,
  options: PrintRenderOptions
): PrintDiagram {
  const targetMm = options.targetMm;
  // A holder avoids TypeScript narrowing the captured scene to `never`, since
  // the assignment happens inside a callback.
  const holder: { scene: DiagramScene | null } = { scene: null };

  renderDiagram(spec, {
    showLabels: false,
    showMeasurements: false,
    showGrid: false,
    ...(options.showAxes === undefined ? {} : { showAxes: options.showAxes }),
    background: 'transparent',
    onScene: (captured) => {
      holder.scene = captured;
    },
  });

  const scene = holder.scene;
  if (!scene) {
    throw new Error('인쇄용 장면을 구성하지 못했습니다.');
  }

  const contentBounds = scene.bounds;
  const fallbackX: [number, number] = [
    Number.isFinite(contentBounds.minX) ? contentBounds.minX : -5,
    Number.isFinite(contentBounds.maxX) ? contentBounds.maxX : 5,
  ];
  const fallbackY: [number, number] = [
    Number.isFinite(contentBounds.minY) ? contentBounds.minY : -5,
    Number.isFinite(contentBounds.maxY) ? contentBounds.maxY : 5,
  ];

  const xRange = normalizeRange(scene.explicitXRange ?? fallbackX, [-5, 5]);
  const yRange = normalizeRange(scene.explicitYRange ?? fallbackY, [-5, 5]);

  const originInX = 0 >= xRange[0] - EPSILON && 0 <= xRange[1] + EPSILON;
  const originInY = 0 >= yRange[0] - EPSILON && 0 <= yRange[1] + EPSILON;
  const drawXAxis = scene.showAxes && originInY;
  const drawYAxis = scene.showAxes && originInX;
  const hasAxes = drawXAxis || drawYAxis;

  const contentWidth = Math.max(EPSILON, contentBounds.maxX - contentBounds.minX);
  const contentHeight = Math.max(EPSILON, contentBounds.maxY - contentBounds.minY);
  const axisWidth = drawXAxis ? xRange[1] - xRange[0] : 0;
  const axisHeight = drawYAxis ? yRange[1] - yRange[0] : 0;
  const baseUnits = hasAxes
    ? Math.max(axisWidth, axisHeight, EPSILON)
    : Math.max(contentWidth, contentHeight, EPSILON);

  // Uniform scale: both axes use the same mm per world unit.
  const scale = targetMm / baseUnits;
  const anchorX = hasAxes ? xRange[0] : Number.isFinite(contentBounds.minX) ? contentBounds.minX : -5;
  const anchorY = hasAxes ? yRange[1] : Number.isFinite(contentBounds.maxY) ? contentBounds.maxY : 5;

  const mx = (x: number) => (x - anchorX) * scale;
  const my = (y: number) => (anchorY - y) * scale;

  const bounds = emptyBounds();
  const shading: string[] = [];
  const guides: string[] = [];
  const boundaries: string[] = [];
  const curves: string[] = [];
  const axes: string[] = [];
  const arrowheads: string[] = [];
  const points: string[] = [];
  const marks: string[] = [];

  let clippedPathCount = 0;
  let clippedSubpathCount = 0;
  let shapeCount = 0;
  let pointCount = 0;
  let arrowCount = 0;

  let clipRect: ClipRect | null = null;
  if (drawXAxis && drawYAxis) {
    const minX = mx(xRange[0]);
    const maxX = mx(xRange[1]) - ARROW3_LENGTH_MM;
    const minY = my(yRange[1]) + ARROW3_LENGTH_MM;
    const maxY = my(yRange[0]);
    if (maxX - minX > EPSILON && maxY - minY > EPSILON) {
      clipRect = { minX, maxX, minY, maxY };
    }
  }

  const addArrow = (tipX: number, tipY: number, angleDeg: number) => {
    const arrow = arrowHead(tipX, tipY, angleDeg);
    arrowheads.push(arrow.markup);
    addBox(bounds, arrow.bounds.minX, arrow.bounds.minY, arrow.bounds.maxX, arrow.bounds.maxY);
    arrowCount += 1;
  };

  for (const primitive of scene.primitives as DiagramPrimitive[]) {
    switch (primitive.kind) {
      case 'circle': {
        const cx = mx(primitive.cx);
        const cy = my(primitive.cy);
        const r = primitive.r * scale;
        const filled = primitive.fill !== 'none' && primitive.fill !== 'transparent';
        if (filled) {
          shading.push(
            `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="${SHADE_FILL}" />`
          );
        }
        const dash = primitive.dashed ? ` stroke-dasharray="${fmt(DASH_MM)} ${fmt(DASH_MM)}"` : '';
        const strokeWidth = primitive.dashed ? AXIS_STROKE_MM : CURVE_STROKE_MM;
        (primitive.dashed ? guides : boundaries).push(
          `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="none" stroke="${INK_COLOR}" stroke-width="${fmt(strokeWidth)}"${dash} />`
        );
        addBox(bounds, cx - r, cy - r, cx + r, cy + r);
        shapeCount += 1;
        break;
      }

      case 'polygon': {
        const pts = primitive.points.map((point) => ({ x: mx(point.x), y: my(point.y) }));
        if (pts.length < 2) break;
        const pointsAttr = pts.map((point) => `${fmt(point.x)},${fmt(point.y)}`).join(' ');
        const filled = primitive.fill !== 'none' && primitive.fill !== 'transparent';
        if (filled) {
          shading.push(`<polygon points="${pointsAttr}" fill="${SHADE_FILL}" />`);
        }
        const dash = primitive.dashed ? ` stroke-dasharray="${fmt(DASH_MM)} ${fmt(DASH_MM)}"` : '';
        const strokeWidth = primitive.dashed ? AXIS_STROKE_MM : CURVE_STROKE_MM;
        (primitive.dashed ? guides : boundaries).push(
          `<polygon points="${pointsAttr}" fill="none" stroke="${INK_COLOR}" stroke-width="${fmt(strokeWidth)}" stroke-linejoin="round"${dash} />`
        );
        for (const point of pts) addPoint(bounds, point.x, point.y);
        shapeCount += 1;
        break;
      }

      case 'segment': {
        const x1 = mx(primitive.x1);
        const y1 = my(primitive.y1);
        const x2 = mx(primitive.x2);
        const y2 = my(primitive.y2);
        const dash = primitive.dashed ? ` stroke-dasharray="${fmt(DASH_MM)} ${fmt(DASH_MM)}"` : '';
        const strokeWidth = primitive.dashed ? AXIS_STROKE_MM : CURVE_STROKE_MM;
        (primitive.dashed ? guides : boundaries).push(
          `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${INK_COLOR}" stroke-width="${fmt(strokeWidth)}" stroke-linecap="butt"${dash} />`
        );
        addPoint(bounds, x1, y1);
        addPoint(bounds, x2, y2);
        shapeCount += 1;

        const dx = x2 - x1;
        const dy = y2 - y1;
        if (Math.hypot(dx, dy) > EPSILON) {
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (primitive.arrowEnd || primitive.arrowBoth) addArrow(x2, y2, angle);
          if (primitive.arrowBoth) addArrow(x1, y1, angle + 180);
        }
        break;
      }

      case 'path': {
        const mapped = primitive.points.map((point) => ({ x: mx(point.x), y: my(point.y) }));
        if (mapped.length < 2) break;

        const subpaths = clipRect ? clipPolylineToRect(mapped, clipRect) : [mapped];
        if (clipRect) {
          clippedPathCount += 1;
          clippedSubpathCount += subpaths.length;
        }

        for (const subpath of subpaths) {
          if (subpath.length < 2) continue;
          const dash = primitive.dashed
            ? ` stroke-dasharray="${fmt(DASH_MM)} ${fmt(DASH_MM)}"`
            : '';
          curves.push(
            `<path d="${polylinePath(subpath)}" fill="none" stroke="${INK_COLOR}" stroke-width="${fmt(CURVE_STROKE_MM)}" stroke-linecap="butt" stroke-linejoin="round"${dash} />`
          );
          for (const point of subpath) addPoint(bounds, point.x, point.y);
        }
        break;
      }

      case 'arc': {
        const cx = mx(primitive.cx);
        const cy = my(primitive.cy);
        const r = primitive.r * scale;
        const startRad = (primitive.startDeg * Math.PI) / 180;
        const endRad = (primitive.endDeg * Math.PI) / 180;
        const sx = cx + r * Math.cos(startRad);
        const sy = cy + r * Math.sin(startRad);
        const ex = cx + r * Math.cos(endRad);
        const ey = cy + r * Math.sin(endRad);

        let diff = primitive.endDeg - primitive.startDeg;
        while (diff < 0) diff += 360;
        const largeArc = diff > 180 ? 1 : 0;
        const d = primitive.isSector
          ? `M ${fmt(cx)} ${fmt(cy)} L ${fmt(sx)} ${fmt(sy)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} 0 ${fmt(ex)} ${fmt(ey)} Z`
          : `M ${fmt(sx)} ${fmt(sy)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} 0 ${fmt(ex)} ${fmt(ey)}`;

        if (primitive.isSector || (primitive.fill !== 'none' && primitive.fill !== 'transparent')) {
          shading.push(`<path d="${d}" fill="${SHADE_FILL}" />`);
        }
        const dash = primitive.dashed ? ` stroke-dasharray="${fmt(DASH_MM)} ${fmt(DASH_MM)}"` : '';
        const strokeWidth = primitive.dashed ? AXIS_STROKE_MM : CURVE_STROKE_MM;
        (primitive.dashed ? guides : boundaries).push(
          `<path d="${d}" fill="none" stroke="${INK_COLOR}" stroke-width="${fmt(strokeWidth)}" stroke-linejoin="round"${dash} />`
        );

        const arcBox = emptyBounds();
        arcBounds(arcBox, cx, cy, r, primitive.startDeg, primitive.endDeg, primitive.isSector);
        addBox(bounds, arcBox.minX, arcBox.minY, arcBox.maxX, arcBox.maxY);
        shapeCount += 1;
        break;
      }

      case 'point': {
        const x = mx(primitive.x);
        const y = my(primitive.y);
        points.push(pointMarkup(x, y));
        pointBounds(bounds, x, y);
        pointCount += 1;
        break;
      }

      case 'rightAngle': {
        const armWorld = RIGHT_ANGLE_ARM_MM / scale;
        const vertex = { x: mx(primitive.vertex.x), y: my(primitive.vertex.y) };
        const p1 = {
          x: mx(primitive.vertex.x + primitive.dir1.x * armWorld),
          y: my(primitive.vertex.y + primitive.dir1.y * armWorld),
        };
        const p2 = {
          x: mx(primitive.vertex.x + (primitive.dir1.x + primitive.dir2.x) * armWorld),
          y: my(primitive.vertex.y + (primitive.dir1.y + primitive.dir2.y) * armWorld),
        };
        const p3 = {
          x: mx(primitive.vertex.x + primitive.dir2.x * armWorld),
          y: my(primitive.vertex.y + primitive.dir2.y * armWorld),
        };
        marks.push(
          `<path d="M ${fmt(p1.x)} ${fmt(p1.y)} L ${fmt(p2.x)} ${fmt(p2.y)} L ${fmt(p3.x)} ${fmt(p3.y)}" fill="none" stroke="${INK_COLOR}" stroke-width="${fmt(AXIS_STROKE_MM)}" stroke-linecap="butt" stroke-linejoin="round" />`
        );
        addPoint(bounds, vertex.x, vertex.y);
        addPoint(bounds, p1.x, p1.y);
        addPoint(bounds, p2.x, p2.y);
        addPoint(bounds, p3.x, p3.y);
        break;
      }

      case 'label':
        // The print contract is text-free; labels stay in the screen renderer.
        break;
    }
  }

  // Axes are generated here rather than reused from the preview so their
  // centre paths are exactly the 80 mm / 64 mm reference length.
  if (drawXAxis) {
    const xStart = mx(xRange[0]);
    const xEnd = mx(xRange[1]);
    const yAxisLine = my(0);
    axes.push(
      `<line x1="${fmt(xStart)}" y1="${fmt(yAxisLine)}" x2="${fmt(xEnd)}" y2="${fmt(yAxisLine)}" stroke="${INK_COLOR}" stroke-width="${fmt(AXIS_STROKE_MM)}" stroke-linecap="butt" />`
    );
    addPoint(bounds, xStart, yAxisLine);
    addPoint(bounds, xEnd, yAxisLine);
    addArrow(xEnd, yAxisLine, 0);
  }

  if (drawYAxis) {
    const yTop = my(yRange[1]);
    const yBottom = my(yRange[0]);
    const xAxisLine = mx(0);
    axes.push(
      `<line x1="${fmt(xAxisLine)}" y1="${fmt(yBottom)}" x2="${fmt(xAxisLine)}" y2="${fmt(yTop)}" stroke="${INK_COLOR}" stroke-width="${fmt(AXIS_STROKE_MM)}" stroke-linecap="butt" />`
    );
    addPoint(bounds, xAxisLine, yTop);
    addPoint(bounds, xAxisLine, yBottom);
    addArrow(xAxisLine, yTop, -90);
  }

  const visible = isEmptyBounds(bounds)
    ? { minX: 0, maxX: 20, minY: 0, maxY: 20 }
    : padBounds(bounds, CURVE_STROKE_MM / 2);
  const artboard = padBounds(visible, MARGIN_MM);
  const widthMm = artboard.maxX - artboard.minX;
  const heightMm = artboard.maxY - artboard.minY;

  // Keep the PNG inside browser canvas limits while preserving the 600 ppi
  // request for every normal diagram (80 mm ≈ 1890 px).
  let png = computePngSize(widthMm, heightMm, 600);
  if (png.width > MAX_PNG_EDGE || png.height > MAX_PNG_EDGE) {
    const factor = MAX_PNG_EDGE / Math.max(png.width, png.height);
    png = {
      width: Math.max(1, Math.round(png.width * factor)),
      height: Math.max(1, Math.round(png.height * factor)),
    };
  }

  const groups: string[] = [];
  if (shading.length) groups.push(`<g id="shading">${shading.join('')}</g>`);
  if (guides.length) groups.push(`<g id="guides">${guides.join('')}</g>`);
  if (boundaries.length) groups.push(`<g id="boundaries">${boundaries.join('')}</g>`);
  if (curves.length) groups.push(`<g id="curves">${curves.join('')}</g>`);
  if (axes.length) groups.push(`<g id="axes">${axes.join('')}</g>`);
  if (arrowheads.length) groups.push(`<g id="arrowheads">${arrowheads.join('')}</g>`);
  if (points.length) groups.push(`<g id="points">${points.join('')}</g>`);
  if (marks.length) groups.push(`<g id="marks">${marks.join('')}</g>`);

  const viewBox = `${fmt(artboard.minX)} ${fmt(artboard.minY)} ${fmt(widthMm)} ${fmt(heightMm)}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${formatMm(widthMm)}" height="${formatMm(heightMm)}" viewBox="${viewBox}" role="img" aria-label="인쇄용 수학 도형"><g id="artboard">${groups.join('')}</g></svg>`;

  const diagnostics: PrintDiagnostics = {
    targetMm,
    scaleMmPerUnit: scale,
    widthMm,
    heightMm,
    pngWidth: png.width,
    pngHeight: png.height,
    textFree: !/<text\b|glyph|font-family|<image\b|<use\b/i.test(svg),
    clippedPathCount,
    clippedSubpathCount,
    shapeCount,
    pointCount,
    arrowCount,
    axisStrokeMm: AXIS_STROKE_MM,
    curveStrokeMm: CURVE_STROKE_MM,
  };

  return {
    svg,
    widthMm,
    heightMm,
    pngWidth: png.width,
    pngHeight: png.height,
    targetMm,
    diagnostics,
  };
}
