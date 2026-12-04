import type {
  ArcObject,
  ChordObject,
  CircleObject,
  ColorToken,
  ComputedShapeMetric,
  CoordinatePlaneObject,
  DiagramSpec,
  EquilateralTriangleObject,
  FunctionGraphObject,
  GeometryObject,
  GeometryRelation,
  LineObject,
  PointObject,
  PolygonObject,
  RectangleObject,
  RenderDiagnostics,
  RenderOptions,
  RenderedDiagram,
  ResolvedRelationSnapshot,
  SectorObject,
  ShapeType,
  SquareObject,
  TangentObject,
  TriangleObject,
  VectorObject,
} from './schema.ts';

interface Vec2 {
  x: number;
  y: number;
}

interface PrimitiveCircle {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  stroke: string;
  fill: string;
  dashed: boolean;
}

interface PrimitiveSegment {
  kind: 'segment';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
  arrowEnd?: boolean;
  arrowBoth?: boolean;
}

interface PrimitivePolygon {
  kind: 'polygon';
  points: Vec2[];
  stroke: string;
  fill: string;
  strokeWidth: number;
  dashed: boolean;
}

interface PrimitivePath {
  kind: 'path';
  points: Vec2[];
  stroke: string;
  strokeWidth: number;
  dashed: boolean;
}

interface PrimitiveArc {
  kind: 'arc';
  cx: number;
  cy: number;
  r: number;
  startDeg: number;
  endDeg: number;
  stroke: string;
  fill: string;
  isSector: boolean;
  dashed: boolean;
}

interface PrimitivePoint {
  kind: 'point';
  x: number;
  y: number;
  color: string;
  radius: number;
}

interface PrimitiveRightAngle {
  kind: 'rightAngle';
  vertex: Vec2;
  dir1: Vec2;
  dir2: Vec2;
  sizeWorld: number;
  stroke: string;
}

interface PrimitiveLabel {
  kind: 'label';
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  text: string;
  color: string;
  variant: 'vertex' | 'measurement' | 'center';
}

type Primitive =
  | PrimitiveCircle
  | PrimitiveSegment
  | PrimitivePolygon
  | PrimitivePath
  | PrimitiveArc
  | PrimitivePoint
  | PrimitiveRightAngle
  | PrimitiveLabel;

export type DiagramPrimitive = Primitive;

/**
 * Resolved, style-independent scene graph. The screen renderer turns it into a
 * colourful SVG; the print renderer turns the same geometry into a text-free,
 * millimetre-based production SVG.
 */
export interface DiagramScene {
  primitives: DiagramPrimitive[];
  metrics: ComputedShapeMetric[];
  diagnostics: RenderDiagnostics;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  viewport: { minX: number; maxX: number; minY: number; maxY: number };
  showAxes: boolean;
  showGrid: boolean;
  hasCoordOrFunc: boolean;
  explicitXRange: [number, number] | null;
  explicitYRange: [number, number] | null;
}

export interface RenderOptionsWithScene extends RenderOptions {
  /** Internal hook used by the print pipeline to reuse resolved geometry. */
  onScene?: (scene: DiagramScene) => void;
}

interface ResolvedShapeContext {
  id: string;
  label?: string;
  shape: ShapeType;
  center: Vec2;
  approxRadius: number;
  vertices?: Vec2[];
  lineEndpoints?: [Vec2, Vec2];
}

const PALETTE: Record<ColorToken, { stroke: string; fill: string }> = {
  primary: { stroke: '#1D4ED8', fill: 'rgba(29, 78, 216, 0.06)' },
  secondary: { stroke: '#0F172A', fill: 'rgba(15, 23, 42, 0.04)' },
  accent: { stroke: '#D97706', fill: 'rgba(217, 119, 6, 0.08)' },
  emerald: { stroke: '#059669', fill: 'rgba(5, 150, 105, 0.07)' },
  amber: { stroke: '#D97706', fill: 'rgba(217, 119, 6, 0.08)' },
  rose: { stroke: '#DC2626', fill: 'rgba(220, 38, 38, 0.06)' },
  slate: { stroke: '#475569', fill: 'rgba(71, 85, 105, 0.05)' },
};

const DEG_TO_RAD = Math.PI / 180;

function getColor(token: ColorToken | undefined, fallback: ColorToken = 'primary') {
  return PALETTE[token ?? fallback] ?? PALETTE.primary;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function roundNum(val: number, digits = 2): string {
  const factor = Math.pow(10, digits);
  const rounded = Math.round(val * factor) / factor;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

function centroid(pts: Vec2[]): Vec2 {
  if (pts.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / pts.length, y: sy / pts.length };
}

function outwardOffset(pt: Vec2, center: Vec2, pxDist = 16): { offsetX: number; offsetY: number } {
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { offsetX: 12, offsetY: -12 };
  return {
    offsetX: (dx / len) * pxDist,
    offsetY: -(dy / len) * pxDist,
  };
}

function computePolygonIncircle(pts: Vec2[]): { center: Vec2; radius: number } {
  if (pts.length === 3) {
    const [A, B, C] = pts;
    const a = dist(B, C);
    const b = dist(C, A);
    const c = dist(A, B);
    const peri = a + b + c;
    if (peri < 1e-6) return { center: centroid(pts), radius: 2 };
    const cx = (a * A.x + b * B.x + c * C.x) / peri;
    const cy = (a * A.y + b * B.y + c * C.y) / peri;
    const s = peri / 2;
    const area = Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));
    return { center: { x: cx, y: cy }, radius: (2 * area) / peri };
  }
  const ctr = centroid(pts);
  let minApothem = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const edgeLen = dist(p1, p2);
    if (edgeLen < 1e-6) continue;
    const area2 = Math.abs((p2.x - p1.x) * (ctr.y - p1.y) - (p2.y - p1.y) * (ctr.x - p1.x));
    const apothem = area2 / edgeLen;
    if (apothem < minApothem) minApothem = apothem;
  }
  return {
    center: ctr,
    radius: Number.isFinite(minApothem) ? minApothem : 3,
  };
}

function computePolygonCircumcircle(pts: Vec2[]): { center: Vec2; radius: number } {
  if (pts.length === 3) {
    const [A, B, C] = pts;
    const D = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
    if (Math.abs(D) > 1e-6) {
      const a2 = A.x * A.x + A.y * A.y;
      const b2 = B.x * B.x + B.y * B.y;
      const c2 = C.x * C.x + C.y * C.y;
      const ux = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / D;
      const uy = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / D;
      const center = { x: ux, y: uy };
      return { center, radius: dist(center, A) };
    }
  }
  const ctr = centroid(pts);
  const maxR = pts.reduce((acc, p) => Math.max(acc, dist(ctr, p)), 3);
  return { center: ctr, radius: maxR };
}

/**
 * Safe recursive-descent math expression evaluator for function_graph.
 * Supports: +, -, *, /, ^, parentheses, x, pi, e, sin, cos, tan, abs, sqrt, log, ln, exp
 */
export function evaluateMathExpression(expr: string, xVal: number): number {
  const cleaned = expr
    .replace(/^y\s*=\s*/i, '')
    .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, '')
    .trim();

  let pos = 0;

  function skipWhitespace() {
    while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos++;
  }

  function peek(): string {
    skipWhitespace();
    return cleaned[pos] ?? '';
  }

  function consume(ch?: string): string {
    skipWhitespace();
    const cur = cleaned[pos] ?? '';
    if (ch && cur !== ch) {
      throw new Error(`Expected '${ch}' at ${pos}`);
    }
    pos++;
    return cur;
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const op = peek();
      if (op === '+') {
        consume();
        left += parseTerm();
      } else if (op === '-') {
        consume();
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (true) {
      const op = peek();
      if (op === '*') {
        consume();
        left *= parsePower();
      } else if (op === '/') {
        consume();
        left /= parsePower();
      } else if (op === '(' || op === 'x' || op === 'X' || /[a-zA-Z]/.test(op)) {
        left *= parsePower();
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    const op = peek();
    if (op === '+') {
      consume();
      return parseUnary();
    }
    if (op === '-') {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const ch = peek();
    if (ch === '(') {
      consume('(');
      const val = parseExpression();
      if (peek() === ')') consume(')');
      return val;
    }

    if (/[0-9.]/.test(ch)) {
      skipWhitespace();
      const start = pos;
      while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
      return parseFloat(cleaned.slice(start, pos));
    }

    if (/[a-zA-Z]/.test(ch)) {
      skipWhitespace();
      const start = pos;
      while (pos < cleaned.length && /[a-zA-Z0-9_]/.test(cleaned[pos])) pos++;
      const ident = cleaned.slice(start, pos).toLowerCase();

      if (ident === 'x') return xVal;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;

      if (peek() === '(') {
        consume('(');
        const arg = parseExpression();
        if (peek() === ')') consume(')');
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'abs':
            return Math.abs(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
          case 'exp':
            return Math.exp(arg);
          default:
            return NaN;
        }
      }
      return NaN;
    }

    return NaN;
  }

  try {
    const result = parseExpression();
    return Number.isFinite(result) ? result : NaN;
  } catch {
    return NaN;
  }
}

interface ResolvedCircleRef {
  id?: string;
  label?: string;
  cx: number;
  cy: number;
  r: number;
}

function findTargetCircle(
  circles: ResolvedCircleRef[],
  ref?: string
): ResolvedCircleRef | undefined {
  if (circles.length === 0) return undefined;
  // No explicit reference: only safe when the target is unambiguous.
  if (!ref || ref === 'circle') {
    return circles.length === 1 ? circles[0] : undefined;
  }
  // Explicit reference that cannot be resolved must NOT silently fall back,
  // otherwise a relation can attach to the wrong circle.
  const byId = circles.find((c) => c.id === ref || c.label === ref);
  return byId;
}

function findTargetContext(
  contexts: ResolvedShapeContext[],
  ref?: string
): ResolvedShapeContext | undefined {
  if (contexts.length === 0) return undefined;
  if (!ref) return contexts[contexts.length - 1];
  const found = contexts.find(
    (c) => c.id === ref || c.label === ref || c.shape === ref
  );
  // Explicit but unresolved reference must not silently fall back.
  return found;
}

/**
 * Resolve implicit relation targets the same way the renderer does, so the
 * invariant checker can verify the relation that was actually drawn.
 */
function resolveRelationTargets(
  relations: ResolvedRelationSnapshot[],
  contexts: ResolvedShapeContext[]
): ResolvedRelationSnapshot[] {
  return relations.map((relation) => {
    if (relation.targetId) return relation;

    const subjectIndex = contexts.findIndex((ctx) => ctx.id === relation.subjectId);
    const subject = subjectIndex >= 0 ? contexts[subjectIndex] : undefined;
    const before = subjectIndex >= 0 ? contexts.slice(0, subjectIndex) : contexts;

    let targetId: string | undefined;

    if (relation.type === 'parallel' || relation.type === 'perpendicular') {
      targetId = [...before].reverse().find((ctx) => ctx.lineEndpoints)?.id;
    } else if (subject?.shape === 'circle') {
      targetId = [...before]
        .reverse()
        .find((ctx) => ctx.vertices && ctx.vertices.length >= 3)?.id;
    } else {
      const circlesBefore = before.filter((ctx) => ctx.shape === 'circle');
      targetId = circlesBefore.length === 1 ? circlesBefore[0].id : undefined;
    }

    return targetId ? { ...relation, targetId } : relation;
  });
}

export function renderDiagram(
  spec: DiagramSpec,
  options: RenderOptionsWithScene = {}
): RenderedDiagram {
  const width = options.width ?? 800;
  const height = options.height ?? 600;
  const showLabels = options.showLabels ?? true;
  const showMeasurements = options.showMeasurements ?? true;
  const background = options.background ?? 'white';

  const objects: GeometryObject[] = Array.isArray(spec.objects) ? spec.objects : [];
  const hasCoordOrFunc = objects.some(
    (o) => o.shape === 'coordinate_plane' || o.shape === 'function_graph'
  );
  const showGrid = options.showGrid ?? spec.showGrid ?? true;
  const showAxes = options.showAxes ?? spec.showAxes ?? hasCoordOrFunc;

  const primitives: Primitive[] = [];
  const metrics: ComputedShapeMetric[] = [];
  const circles: ResolvedCircleRef[] = [];
  const contexts: ResolvedShapeContext[] = [];
  const resolvedRelations: ResolvedRelationSnapshot[] = [];

  let explicitXRange: [number, number] | null = null;
  let explicitYRange: [number, number] | null = null;

  for (let idx = 0; idx < objects.length; idx++) {
    const obj = objects[idx];
    const objId = obj.id ?? `${obj.shape}_${idx + 1}`;
    const prevContext = findTargetContext(contexts, obj.target);

    const relationType: GeometryRelation | undefined =
      obj.relation ??
      ((obj as { inscribed_in?: string }).inscribed_in
        ? 'inscribed'
        : (obj as { circumscribed_around?: string }).circumscribed_around
          ? 'circumscribed'
          : obj.shape === 'tangent'
            ? 'tangent'
            : undefined);
    if (relationType) {
      const targetId =
        obj.target ??
        (obj as { inscribed_in?: string }).inscribed_in ??
        (obj as { circumscribed_around?: string }).circumscribed_around ??
        (obj as { circleId?: string }).circleId;
      resolvedRelations.push({ subjectId: objId, type: relationType, targetId });
    }

    switch (obj.shape) {
      case 'coordinate_plane': {
        const cp = obj as CoordinatePlaneObject;
        explicitXRange = cp.xRange ?? [-6, 6];
        explicitYRange = cp.yRange ?? [-5, 5];
        metrics.push({
          id: objId,
          shape: 'coordinate_plane',
          label: cp.label ?? '좌표평면',
          details: `x: [${explicitXRange[0]}, ${explicitXRange[1]}], y: [${explicitYRange[0]}, ${explicitYRange[1]}]`,
        });
        break;
      }

      case 'point': {
        const p = obj as PointObject;
        let x = Number.isFinite(p.x) ? (p.x as number) : 0;
        let y = Number.isFinite(p.y) ? (p.y as number) : 0;

        if (p.x === undefined && p.y === undefined && prevContext) {
          if (p.relation === 'inside') {
            x = prevContext.center.x + prevContext.approxRadius * 0.25;
            y = prevContext.center.y + prevContext.approxRadius * 0.15;
          } else if (p.relation === 'outside') {
            x = prevContext.center.x + prevContext.approxRadius * 1.45;
            y = prevContext.center.y + prevContext.approxRadius * 0.3;
          } else if (p.relation === 'tangent') {
            x = prevContext.center.x + prevContext.approxRadius * Math.cos(45 * DEG_TO_RAD);
            y = prevContext.center.y + prevContext.approxRadius * Math.sin(45 * DEG_TO_RAD);
          }
        }

        const colors = getColor(p.color, 'secondary');
        primitives.push({
          kind: 'point',
          x,
          y,
          color: colors.stroke,
          radius: 4.5,
        });
        if (p.label) {
          primitives.push({
            kind: 'label',
            x,
            y,
            offsetX: 11,
            offsetY: -11,
            text: p.label,
            color: '#0F172A',
            variant: 'vertex',
          });
        }
        primitives.push({
          kind: 'label',
          x,
          y,
          offsetX: 11,
          offsetY: 12,
          text: `(${roundNum(x)}, ${roundNum(y)})`,
          color: '#475569',
          variant: 'measurement',
        });
        contexts.push({
          id: objId,
          label: p.label,
          shape: 'point',
          center: { x, y },
          approxRadius: 0.5,
        });
        metrics.push({
          id: objId,
          shape: 'point',
          label: p.label ? `점 ${p.label}` : '점',
          details: `(${roundNum(x)}, ${roundNum(y)})`,
        });
        break;
      }

      case 'line':
      case 'segment': {
        const line = obj as LineObject;
        const targetCircle = findTargetCircle(circles, line.target);
        if (line.relation === 'tangent' && targetCircle) {
          // Delegate to tangent geometry on the target circle
          const angleDeg = line.angle ?? 45;
          const angleRad = angleDeg * DEG_TO_RAD;
          const colors = getColor(line.color, 'amber');
          const contact: Vec2 = {
            x: targetCircle.cx + targetCircle.r * Math.cos(angleRad),
            y: targetCircle.cy + targetCircle.r * Math.sin(angleRad),
          };
          const tanDir: Vec2 = {
            x: -Math.sin(angleRad),
            y: Math.cos(angleRad),
          };
          const halfLen = (line.length ?? targetCircle.r * 2.2) / 2;
          const p1: Vec2 = { x: contact.x - tanDir.x * halfLen, y: contact.y - tanDir.y * halfLen };
          const p2: Vec2 = { x: contact.x + tanDir.x * halfLen, y: contact.y + tanDir.y * halfLen };

          primitives.push({
            kind: 'segment',
            x1: targetCircle.cx,
            y1: targetCircle.cy,
            x2: contact.x,
            y2: contact.y,
            stroke: '#64748B',
            strokeWidth: 1.5,
            dashed: true,
          });
          primitives.push({
            kind: 'rightAngle',
            vertex: contact,
            dir1: normalize({ x: targetCircle.cx - contact.x, y: targetCircle.cy - contact.y }),
            dir2: tanDir,
            sizeWorld: targetCircle.r * 0.14,
            stroke: '#64748B',
          });
          primitives.push({
            kind: 'segment',
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            stroke: colors.stroke,
            strokeWidth: 2.3,
            dashed: Boolean(line.dashed),
            arrowBoth: line.shape === 'line',
          });
          primitives.push({
            kind: 'point',
            x: contact.x,
            y: contact.y,
            color: colors.stroke,
            radius: 4,
          });
          const ptLbl = line.label ?? 'T';
          const off = outwardOffset(contact, { x: targetCircle.cx, y: targetCircle.cy }, 16);
          primitives.push({
            kind: 'label',
            x: contact.x,
            y: contact.y,
            offsetX: off.offsetX,
            offsetY: off.offsetY,
            text: ptLbl,
            color: '#0F172A',
            variant: 'vertex',
          });
          contexts.push({
            id: objId,
            label: line.label,
            shape: line.shape,
            center: contact,
            approxRadius: halfLen,
            lineEndpoints: [p1, p2],
          });
          metrics.push({
            id: objId,
            shape: line.shape,
            label: line.label ?? '접선',
            details: `접점 (${roundNum(contact.x)}, ${roundNum(contact.y)}) · 반지름과 수직 (90°)`,
          });
          break;
        }

        let p1: Vec2;
        let p2: Vec2;
        const prevLine = [...contexts]
          .reverse()
          .find((c) => c.lineEndpoints !== undefined);

        if (line.points && line.points.length >= 2) {
          p1 = { x: line.points[0][0], y: line.points[0][1] };
          p2 = { x: line.points[1][0], y: line.points[1][1] };
        } else if (line.from && line.to) {
          p1 = { x: line.from[0], y: line.from[1] };
          p2 = { x: line.to[0], y: line.to[1] };
        } else if (line.relation === 'parallel' && prevLine?.lineEndpoints) {
          const [a, b] = prevLine.lineEndpoints;
          const dir = normalize({ x: b.x - a.x, y: b.y - a.y });
          const normal = { x: -dir.y, y: dir.x };
          const shift = 2.6;
          p1 = { x: a.x + normal.x * shift, y: a.y + normal.y * shift };
          p2 = { x: b.x + normal.x * shift, y: b.y + normal.y * shift };
        } else if (line.relation === 'perpendicular' && prevLine?.lineEndpoints) {
          const [a, b] = prevLine.lineEndpoints;
          const mid = centroid([a, b]);
          const len = line.length ?? dist(a, b);
          const dir = normalize({ x: b.x - a.x, y: b.y - a.y });
          const perp = { x: -dir.y, y: dir.x };
          p1 = { x: mid.x - perp.x * (len / 2), y: mid.y - perp.y * (len / 2) };
          p2 = { x: mid.x + perp.x * (len / 2), y: mid.y + perp.y * (len / 2) };
          primitives.push({
            kind: 'rightAngle',
            vertex: mid,
            dir1: dir,
            dir2: perp,
            sizeWorld: Math.min(dist(a, b), len) * 0.14,
            stroke: '#475569',
          });
        } else {
          const len = line.length ?? 6;
          const angleRad = (line.angle ?? 0) * DEG_TO_RAD;
          const cx = line.x ?? 0;
          const cy = line.y ?? 0;
          p1 = {
            x: cx - (len / 2) * Math.cos(angleRad),
            y: cy - (len / 2) * Math.sin(angleRad),
          };
          p2 = {
            x: cx + (len / 2) * Math.cos(angleRad),
            y: cy + (len / 2) * Math.sin(angleRad),
          };
        }

        const colors = getColor(line.color, 'secondary');
        const isInfiniteLine = line.shape === 'line' && !line.endpoints;
        primitives.push({
          kind: 'segment',
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          stroke: colors.stroke,
          strokeWidth: 2.2,
          dashed: Boolean(line.dashed),
          arrowBoth: isInfiniteLine,
        });

        if (line.endpoints) {
          const mid = centroid([p1, p2]);
          const o1 = outwardOffset(p1, mid, 15);
          const o2 = outwardOffset(p2, mid, 15);
          primitives.push({ kind: 'point', x: p1.x, y: p1.y, color: colors.stroke, radius: 3.8 });
          primitives.push({ kind: 'point', x: p2.x, y: p2.y, color: colors.stroke, radius: 3.8 });
          if (line.endpoints[0]) {
            primitives.push({
              kind: 'label',
              x: p1.x,
              y: p1.y,
              offsetX: o1.offsetX,
              offsetY: o1.offsetY,
              text: line.endpoints[0],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
          if (line.endpoints[1]) {
            primitives.push({
              kind: 'label',
              x: p2.x,
              y: p2.y,
              offsetX: o2.offsetX,
              offsetY: o2.offsetY,
              text: line.endpoints[1],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        }

        const segLen = dist(p1, p2);
        const mid = centroid([p1, p2]);
        const dir = normalize({ x: p2.x - p1.x, y: p2.y - p1.y });
        const nx = -dir.y;
        const ny = dir.x;
        if (line.label) {
          primitives.push({
            kind: 'label',
            x: mid.x,
            y: mid.y,
            offsetX: nx * 14,
            offsetY: -ny * 14,
            text: line.label,
            color: colors.stroke,
            variant: 'vertex',
          });
        }
        if (
          line.shape === 'segment' ||
          line.showLength ||
          line.length !== undefined ||
          (line.from && line.to) ||
          line.points ||
          line.relation === 'parallel' ||
          line.relation === 'perpendicular'
        ) {
          const sign = line.label ? -1 : 1;
          primitives.push({
            kind: 'label',
            x: mid.x,
            y: mid.y,
            offsetX: sign * nx * 15,
            offsetY: -sign * ny * 15,
            text: `${roundNum(segLen)}`,
            color: colors.stroke,
            variant: 'measurement',
          });
        }

        contexts.push({
          id: objId,
          label: line.label,
          shape: line.shape,
          center: centroid([p1, p2]),
          approxRadius: segLen / 2,
          lineEndpoints: [p1, p2],
        });

        metrics.push({
          id: objId,
          shape: line.shape,
          label: line.label ?? (line.endpoints ? `선분 ${line.endpoints.join('')}` : '선분'),
          details: `길이 ${roundNum(segLen)} · (${roundNum(p1.x)}, ${roundNum(p1.y)}) → (${roundNum(p2.x)}, ${roundNum(p2.y)})`,
        });
        break;
      }

      case 'circle': {
        const c = obj as CircleObject;
        let cx = c.center ? c.center[0] : (c.x ?? 0);
        let cy = c.center ? c.center[1] : (c.y ?? 0);
        let r = Math.max(0.5, c.radius ?? 5);
        const colors = getColor(c.color, 'primary');

        // Handle geometric relations relative to a preceding polygon/circle
        const targetPoly = [...contexts]
          .reverse()
          .find((ctx) => ctx.vertices && ctx.vertices.length >= 3 && (!c.target || ctx.id === c.target || ctx.label === c.target));
        const targetCircle = findTargetCircle(circles, c.target);

        if ((c.relation === 'inscribed' || c.inscribed_in) && targetPoly?.vertices) {
          const incircle = computePolygonIncircle(targetPoly.vertices);
          cx = incircle.center.x;
          cy = incircle.center.y;
          r = incircle.radius;
        } else if ((c.relation === 'circumscribed' || c.circumscribed_around) && targetPoly?.vertices) {
          const circum = computePolygonCircumcircle(targetPoly.vertices);
          cx = circum.center.x;
          cy = circum.center.y;
          r = circum.radius;
        } else if (c.relation === 'inside' && prevContext) {
          cx = prevContext.center.x;
          cy = prevContext.center.y;
          r = c.radius ?? Math.max(1, prevContext.approxRadius * 0.48);
        } else if (c.relation === 'outside' && prevContext) {
          r = c.radius ?? Math.max(1.5, prevContext.approxRadius * 0.55);
          cx = prevContext.center.x + prevContext.approxRadius + r + 1.5;
          cy = prevContext.center.y;
        } else if (c.relation === 'tangent' && targetCircle) {
          r = c.radius ?? Math.max(1.5, targetCircle.r * 0.6);
          cx = targetCircle.cx + targetCircle.r + r;
          cy = targetCircle.cy;
        }

        circles.push({ id: c.id ?? objId, label: c.label, cx, cy, r });
        contexts.push({
          id: objId,
          label: c.label,
          shape: 'circle',
          center: { x: cx, y: cy },
          approxRadius: r,
        });

        primitives.push({
          kind: 'circle',
          cx,
          cy,
          r,
          stroke: colors.stroke,
          fill: c.fill ? colors.fill : 'none',
          dashed: Boolean(c.dashed),
        });

        const centerLabel = c.label ?? 'O';
        primitives.push({
          kind: 'point',
          x: cx,
          y: cy,
          color: '#0F172A',
          radius: 3.5,
        });
        primitives.push({
          kind: 'label',
          x: cx,
          y: cy,
          offsetX: -12,
          offsetY: 14,
          text: centerLabel,
          color: '#0F172A',
          variant: 'center',
        });

        if (showMeasurements && c.showRadius !== false) {
          const radAngle = -30 * DEG_TO_RAD;
          const rx = cx + r * Math.cos(radAngle);
          const ry = cy + r * Math.sin(radAngle);
          primitives.push({
            kind: 'segment',
            x1: cx,
            y1: cy,
            x2: rx,
            y2: ry,
            stroke: '#64748B',
            strokeWidth: 1.5,
            dashed: true,
          });
          primitives.push({
            kind: 'label',
            x: (cx + rx) / 2,
            y: (cy + ry) / 2,
            offsetX: 6,
            offsetY: -10,
            text: c.radiusLabel ?? `r = ${roundNum(r)}`,
            color: '#475569',
            variant: 'measurement',
          });
        }

        metrics.push({
          id: objId,
          shape: 'circle',
          label: `원 ${centerLabel}`,
          details: `중심 (${roundNum(cx)}, ${roundNum(cy)}) · 반지름 r = ${roundNum(r)} · 넓이 ${roundNum(Math.PI * r * r)}`,
        });
        break;
      }

      case 'equilateral_triangle': {
        const et = obj as EquilateralTriangleObject;
        const colors = getColor(et.color, 'emerald');
        let cx = et.center ? et.center[0] : (et.x ?? 0);
        let cy = et.center ? et.center[1] : (et.y ?? 0);
        let circumR: number;

        const targetCircle = findTargetCircle(circles, et.inscribed_in ?? et.circumscribed_around ?? et.target);

        if ((et.inscribed_in || et.relation === 'inscribed') && targetCircle) {
          cx = targetCircle.cx;
          cy = targetCircle.cy;
          circumR = targetCircle.r;
        } else if ((et.circumscribed_around || et.relation === 'circumscribed') && targetCircle) {
          cx = targetCircle.cx;
          cy = targetCircle.cy;
          circumR = targetCircle.r * 2;
        } else if (et.relation === 'inside' && prevContext) {
          cx = prevContext.center.x;
          cy = prevContext.center.y;
          circumR = prevContext.approxRadius * 0.55;
        } else if (et.relation === 'outside' && prevContext) {
          circumR = et.radius ?? (et.side ? et.side / Math.sqrt(3) : 3);
          cx = prevContext.center.x + prevContext.approxRadius + circumR + 1.8;
          cy = prevContext.center.y;
        } else if (et.radius) {
          circumR = et.radius;
        } else {
          const side = et.side ?? 6;
          circumR = side / Math.sqrt(3);
        }

        const rot = et.rotation ?? 0;
        const angles = [90 + rot, 210 + rot, 330 + rot];
        const pts: Vec2[] = angles.map((deg) => ({
          x: cx + circumR * Math.cos(deg * DEG_TO_RAD),
          y: cy + circumR * Math.sin(deg * DEG_TO_RAD),
        }));

        primitives.push({
          kind: 'polygon',
          points: pts,
          stroke: colors.stroke,
          fill: et.fill !== false ? colors.fill : 'none',
          strokeWidth: 2.2,
          dashed: Boolean(et.dashed),
        });

        const vLabels = et.vertices ?? ['A', 'B', 'C'];
        const ctr = { x: cx, y: cy };
        pts.forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.8 });
          const lbl = vLabels[i];
          if (lbl) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: lbl,
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        const sideLen = circumR * Math.sqrt(3);
        const area = (Math.sqrt(3) / 4) * sideLen * sideLen;
        const midBC = centroid([pts[1], pts[2]]);
        const offBC = outwardOffset(midBC, ctr, 16);
        primitives.push({
          kind: 'label',
          x: midBC.x,
          y: midBC.y,
          offsetX: offBC.offsetX,
          offsetY: offBC.offsetY,
          text: `a = ${roundNum(sideLen)}`,
          color: colors.stroke,
          variant: 'measurement',
        });

        contexts.push({
          id: objId,
          label: et.label,
          shape: 'equilateral_triangle',
          center: ctr,
          approxRadius: circumR,
          vertices: pts,
        });

        metrics.push({
          id: objId,
          shape: 'equilateral_triangle',
          label: `정삼각형 ${vLabels.slice(0, 3).join('')}`,
          details: `한 변 ${roundNum(sideLen)} · 외접원 반지름 ${roundNum(circumR)} · 넓이 ${roundNum(area)}`,
        });
        break;
      }

      case 'triangle': {
        const tri = obj as TriangleObject;
        const colors = getColor(tri.color, 'emerald');
        let pts: Vec2[];
        let rightAngleIdx = -1;
        const targetCircle = findTargetCircle(circles, tri.inscribed_in ?? tri.circumscribed_around ?? tri.target);

        if (tri.points && tri.points.length === 3) {
          pts = tri.points.map(([x, y]) => ({ x, y }));
        } else if ((tri.inscribed_in || tri.relation === 'inscribed') && targetCircle) {
          pts = [90, 215, 340].map((deg) => ({
            x: targetCircle.cx + targetCircle.r * Math.cos(deg * DEG_TO_RAD),
            y: targetCircle.cy + targetCircle.r * Math.sin(deg * DEG_TO_RAD),
          }));
        } else if ((tri.circumscribed_around || tri.relation === 'circumscribed') && targetCircle) {
          const R = targetCircle.r * 2;
          pts = [90, 210, 330].map((deg) => ({
            x: targetCircle.cx + R * Math.cos(deg * DEG_TO_RAD),
            y: targetCircle.cy + R * Math.sin(deg * DEG_TO_RAD),
          }));
        } else if (tri.sides && tri.sides.length === 3) {
          const [a, b, c] = tri.sides;
          const cosB = Math.max(-1, Math.min(1, (a * a + c * c - b * b) / (2 * a * c)));
          const sinB = Math.sqrt(Math.max(0, 1 - cosB * cosB));
          const rawPts: Vec2[] = [
            { x: c * cosB, y: c * sinB },
            { x: 0, y: 0 },
            { x: a, y: 0 },
          ];
          const ctr = centroid(rawPts);
          pts = rawPts.map((p) => ({ x: p.x - ctr.x, y: p.y - ctr.y }));
          if (Math.abs(cosB) < 1e-4) rightAngleIdx = 1;
        } else {
          const base = tri.base ?? 6;
          const h = tri.height ?? 5;
          const offsetX = tri.relation === 'outside' && prevContext ? prevContext.center.x + prevContext.approxRadius + base * 0.7 : 0;
          if (tri.rightAngle) {
            const rawPts: Vec2[] = [
              { x: 0, y: h },
              { x: 0, y: 0 },
              { x: base, y: 0 },
            ];
            const ctr = centroid(rawPts);
            pts = rawPts.map((p) => ({ x: p.x - ctr.x + offsetX, y: p.y - ctr.y }));
            rightAngleIdx = 1;
          } else {
            const rawPts: Vec2[] = [
              { x: base * 0.35, y: h },
              { x: 0, y: 0 },
              { x: base, y: 0 },
            ];
            const ctr = centroid(rawPts);
            pts = rawPts.map((p) => ({ x: p.x - ctr.x + offsetX, y: p.y - ctr.y }));
          }
        }

        if (rightAngleIdx === -1) {
          for (let i = 0; i < 3; i++) {
            const prev = pts[(i + 2) % 3];
            const cur = pts[i];
            const next = pts[(i + 1) % 3];
            const v1 = normalize({ x: prev.x - cur.x, y: prev.y - cur.y });
            const v2 = normalize({ x: next.x - cur.x, y: next.y - cur.y });
            if (Math.abs(v1.x * v2.x + v1.y * v2.y) < 1e-3) {
              rightAngleIdx = i;
              break;
            }
          }
        }

        primitives.push({
          kind: 'polygon',
          points: pts,
          stroke: colors.stroke,
          fill: tri.fill !== false ? colors.fill : 'none',
          strokeWidth: 2.2,
          dashed: Boolean(tri.dashed),
        });

        if (rightAngleIdx !== -1) {
          const prev = pts[(rightAngleIdx + 2) % 3];
          const cur = pts[rightAngleIdx];
          const next = pts[(rightAngleIdx + 1) % 3];
          const minEdge = Math.min(dist(cur, prev), dist(cur, next));
          primitives.push({
            kind: 'rightAngle',
            vertex: cur,
            dir1: normalize({ x: prev.x - cur.x, y: prev.y - cur.y }),
            dir2: normalize({ x: next.x - cur.x, y: next.y - cur.y }),
            sizeWorld: minEdge * 0.14,
            stroke: '#475569',
          });
        }

        const vLabels = tri.vertices ?? ['A', 'B', 'C'];
        const ctr = centroid(pts);
        pts.forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.8 });
          if (vLabels[i]) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: vLabels[i],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        const sAB = dist(pts[0], pts[1]);
        const sBC = dist(pts[1], pts[2]);
        const sCA = dist(pts[2], pts[0]);
        const semiP = (sAB + sBC + sCA) / 2;
        const area = Math.sqrt(Math.max(0, semiP * (semiP - sAB) * (semiP - sBC) * (semiP - sCA)));

        for (let i = 0; i < 3; i++) {
          const pA = pts[i];
          const pB = pts[(i + 1) % 3];
          const edgeMid = centroid([pA, pB]);
          const edgeDir = normalize({ x: pB.x - pA.x, y: pB.y - pA.y });
          let edgeNormal = { x: -edgeDir.y, y: edgeDir.x };
          if (edgeNormal.x * (edgeMid.x - ctr.x) + edgeNormal.y * (edgeMid.y - ctr.y) < 0) {
            edgeNormal = { x: -edgeNormal.x, y: -edgeNormal.y };
          }
          primitives.push({
            kind: 'label',
            x: edgeMid.x,
            y: edgeMid.y,
            offsetX: edgeNormal.x * 16,
            offsetY: -edgeNormal.y * 16,
            text: `${roundNum(dist(pA, pB))}`,
            color: colors.stroke,
            variant: 'measurement',
          });
        }

        contexts.push({
          id: objId,
          label: tri.label,
          shape: 'triangle',
          center: ctr,
          approxRadius: Math.max(sAB, sBC, sCA) / 2,
          vertices: pts,
        });

        metrics.push({
          id: objId,
          shape: 'triangle',
          label: `삼각형 ${vLabels.slice(0, 3).join('')}`,
          details: `세 변 (${roundNum(sAB)}, ${roundNum(sBC)}, ${roundNum(sCA)}) · 넓이 ${roundNum(area)}`,
        });
        break;
      }

      case 'square': {
        const sq = obj as SquareObject;
        const colors = getColor(sq.color, 'primary');
        let cx = sq.center ? sq.center[0] : (sq.x ?? 0);
        let cy = sq.center ? sq.center[1] : (sq.y ?? 0);
        let side: number;

        const targetCircle = findTargetCircle(circles, sq.inscribed_in ?? sq.circumscribed_around ?? sq.target);

        if ((sq.inscribed_in || sq.relation === 'inscribed') && targetCircle) {
          cx = targetCircle.cx;
          cy = targetCircle.cy;
          side = targetCircle.r * Math.SQRT2;
        } else if ((sq.circumscribed_around || sq.relation === 'circumscribed') && targetCircle) {
          cx = targetCircle.cx;
          cy = targetCircle.cy;
          side = targetCircle.r * 2;
        } else if (sq.relation === 'inside' && prevContext) {
          cx = prevContext.center.x;
          cy = prevContext.center.y;
          side = sq.side ?? prevContext.approxRadius * 0.9;
        } else if (sq.relation === 'outside' && prevContext) {
          side = sq.side ?? 4;
          cx = prevContext.center.x + prevContext.approxRadius + side * 0.75 + 1.5;
          cy = prevContext.center.y;
        } else {
          side = sq.side ?? 6;
        }

        const half = side / 2;
        const rotRad = (sq.rotation ?? 0) * DEG_TO_RAD;
        const rawCorners: Vec2[] = [
          { x: -half, y: half },
          { x: half, y: half },
          { x: half, y: -half },
          { x: -half, y: -half },
        ];
        const pts: Vec2[] = rawCorners.map((p) => ({
          x: cx + p.x * Math.cos(rotRad) - p.y * Math.sin(rotRad),
          y: cy + p.x * Math.sin(rotRad) + p.y * Math.cos(rotRad),
        }));

        primitives.push({
          kind: 'polygon',
          points: pts,
          stroke: colors.stroke,
          fill: sq.fill !== false ? colors.fill : 'none',
          strokeWidth: 2.2,
          dashed: Boolean(sq.dashed),
        });

        if (sq.diagonals) {
          primitives.push({
            kind: 'segment',
            x1: pts[0].x,
            y1: pts[0].y,
            x2: pts[2].x,
            y2: pts[2].y,
            stroke: '#D97706',
            strokeWidth: 1.7,
            dashed: true,
          });
          primitives.push({
            kind: 'segment',
            x1: pts[1].x,
            y1: pts[1].y,
            x2: pts[3].x,
            y2: pts[3].y,
            stroke: '#D97706',
            strokeWidth: 1.7,
            dashed: true,
          });
        }

        primitives.push({
          kind: 'rightAngle',
          vertex: pts[3],
          dir1: normalize({ x: pts[0].x - pts[3].x, y: pts[0].y - pts[3].y }),
          dir2: normalize({ x: pts[2].x - pts[3].x, y: pts[2].y - pts[3].y }),
          sizeWorld: side * 0.1,
          stroke: '#64748B',
        });

        const vLabels = sq.vertices ?? ['A', 'B', 'C', 'D'];
        const ctr = { x: cx, y: cy };
        pts.forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.6 });
          if (vLabels[i]) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: vLabels[i],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        const midBottom = centroid([pts[2], pts[3]]);
        const offBottom = outwardOffset(midBottom, ctr, 16);
        primitives.push({
          kind: 'label',
          x: midBottom.x,
          y: midBottom.y,
          offsetX: offBottom.offsetX,
          offsetY: offBottom.offsetY,
          text: `s = ${roundNum(side)}`,
          color: colors.stroke,
          variant: 'measurement',
        });

        contexts.push({
          id: objId,
          label: sq.label,
          shape: 'square',
          center: ctr,
          approxRadius: (side * Math.SQRT2) / 2,
          vertices: pts,
        });

        metrics.push({
          id: objId,
          shape: 'square',
          label: `정사각형 ${vLabels.slice(0, 4).join('')}`,
          details: `한 변 ${roundNum(side)} · 대각선 ${roundNum(side * Math.SQRT2)} · 넓이 ${roundNum(side * side)}`,
        });
        break;
      }

      case 'rectangle': {
        const rect = obj as RectangleObject;
        const colors = getColor(rect.color, 'primary');
        let cx = rect.center ? rect.center[0] : (rect.x ?? 0);
        let cy = rect.center ? rect.center[1] : (rect.y ?? 0);
        let w = rect.width ?? 8;
        let h = rect.height ?? 5;

        const targetCircle = findTargetCircle(circles, rect.inscribed_in ?? rect.target);
        if ((rect.inscribed_in || rect.relation === 'inscribed') && targetCircle) {
          cx = targetCircle.cx;
          cy = targetCircle.cy;
          const diag = targetCircle.r * 2;
          const ratio = w / h;
          h = diag / Math.sqrt(ratio * ratio + 1);
          w = h * ratio;
        } else if (rect.relation === 'inside' && prevContext) {
          cx = prevContext.center.x;
          cy = prevContext.center.y;
          w = prevContext.approxRadius * 1.1;
          h = prevContext.approxRadius * 0.7;
        } else if (rect.relation === 'outside' && prevContext) {
          cx = prevContext.center.x + prevContext.approxRadius + w / 2 + 1.5;
          cy = prevContext.center.y;
        }

        const pts: Vec2[] = [
          { x: cx - w / 2, y: cy + h / 2 },
          { x: cx + w / 2, y: cy + h / 2 },
          { x: cx + w / 2, y: cy - h / 2 },
          { x: cx - w / 2, y: cy - h / 2 },
        ];

        primitives.push({
          kind: 'polygon',
          points: pts,
          stroke: colors.stroke,
          fill: rect.fill !== false ? colors.fill : 'none',
          strokeWidth: 2.2,
          dashed: Boolean(rect.dashed),
        });

        if (rect.diagonals) {
          primitives.push({
            kind: 'segment',
            x1: pts[0].x,
            y1: pts[0].y,
            x2: pts[2].x,
            y2: pts[2].y,
            stroke: '#D97706',
            strokeWidth: 1.6,
            dashed: true,
          });
          primitives.push({
            kind: 'segment',
            x1: pts[1].x,
            y1: pts[1].y,
            x2: pts[3].x,
            y2: pts[3].y,
            stroke: '#D97706',
            strokeWidth: 1.6,
            dashed: true,
          });
        }

        const vLabels = rect.vertices ?? ['A', 'B', 'C', 'D'];
        const ctr = { x: cx, y: cy };
        pts.forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.6 });
          if (vLabels[i]) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: vLabels[i],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        const midBottom = centroid([pts[2], pts[3]]);
        const midRight = centroid([pts[1], pts[2]]);
        primitives.push({
          kind: 'label',
          x: midBottom.x,
          y: midBottom.y,
          offsetX: 0,
          offsetY: 16,
          text: `${roundNum(w)}`,
          color: colors.stroke,
          variant: 'measurement',
        });
        primitives.push({
          kind: 'label',
          x: midRight.x,
          y: midRight.y,
          offsetX: 16,
          offsetY: 0,
          text: `${roundNum(h)}`,
          color: colors.stroke,
          variant: 'measurement',
        });

        contexts.push({
          id: objId,
          label: rect.label,
          shape: 'rectangle',
          center: ctr,
          approxRadius: Math.hypot(w, h) / 2,
          vertices: pts,
        });

        metrics.push({
          id: objId,
          shape: 'rectangle',
          label: `직사각형 ${vLabels.slice(0, 4).join('')}`,
          details: `가로 ${roundNum(w)} × 세로 ${roundNum(h)} · 넓이 ${roundNum(w * h)}`,
        });
        break;
      }

      case 'polygon': {
        const poly = obj as PolygonObject;
        const colors = getColor(poly.color, 'primary');
        let pts: Vec2[];
        const n = Math.max(3, poly.sidesCount ?? poly.sides ?? 6);
        let cx = poly.center ? poly.center[0] : (poly.x ?? 0);
        let cy = poly.center ? poly.center[1] : (poly.y ?? 0);

        if (poly.points && poly.points.length >= 3) {
          pts = poly.points.map(([x, y]) => ({ x, y }));
        } else {
          let r = poly.radius ?? 5;
          const targetCircle = findTargetCircle(
            circles,
            poly.inscribed_in ?? poly.circumscribed_around ?? poly.target
          );
          if ((poly.inscribed_in || poly.relation === 'inscribed') && targetCircle) {
            cx = targetCircle.cx;
            cy = targetCircle.cy;
            r = targetCircle.r;
          } else if ((poly.circumscribed_around || poly.relation === 'circumscribed') && targetCircle) {
            cx = targetCircle.cx;
            cy = targetCircle.cy;
            r = targetCircle.r / Math.cos(Math.PI / n);
          } else if (poly.sideLength) {
            r = poly.sideLength / (2 * Math.sin(Math.PI / n));
          }
          const startDeg = 90 + (poly.rotation ?? 0);
          pts = Array.from({ length: n }, (_, k) => {
            const deg = startDeg + (360 / n) * k;
            return {
              x: cx + r * Math.cos(deg * DEG_TO_RAD),
              y: cy + r * Math.sin(deg * DEG_TO_RAD),
            };
          });
        }

        primitives.push({
          kind: 'polygon',
          points: pts,
          stroke: colors.stroke,
          fill: poly.fill !== false ? colors.fill : 'none',
          strokeWidth: 2.2,
          dashed: Boolean(poly.dashed),
        });

        const ctr = centroid(pts);
        const defaultLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
        const vLabels = poly.vertices ?? defaultLetters.slice(0, pts.length);
        pts.forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.5 });
          if (vLabels[i]) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: vLabels[i],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        if (poly.points && poly.points.length >= 3 && pts.length <= 6) {
          for (let i = 0; i < pts.length; i++) {
            const pA = pts[i];
            const pB = pts[(i + 1) % pts.length];
            const edgeMid = centroid([pA, pB]);
            const offEdge = outwardOffset(edgeMid, ctr, 15);
            primitives.push({
              kind: 'label',
              x: edgeMid.x,
              y: edgeMid.y,
              offsetX: offEdge.offsetX,
              offsetY: offEdge.offsetY,
              text: `${roundNum(dist(pA, pB))}`,
              color: colors.stroke,
              variant: 'measurement',
            });
          }
        } else {
          let bottomIdx = 0;
          let minMidY = Infinity;
          for (let i = 0; i < pts.length; i++) {
            const midY = (pts[i].y + pts[(i + 1) % pts.length].y) / 2;
            if (midY < minMidY) {
              minMidY = midY;
              bottomIdx = i;
            }
          }
          const edgeMid = centroid([pts[bottomIdx], pts[(bottomIdx + 1) % pts.length]]);
          const offEdge = outwardOffset(edgeMid, ctr, 16);
          primitives.push({
            kind: 'label',
            x: edgeMid.x,
            y: edgeMid.y,
            offsetX: offEdge.offsetX,
            offsetY: offEdge.offsetY,
            text: `a = ${roundNum(dist(pts[0], pts[1]))}`,
            color: colors.stroke,
            variant: 'measurement',
          });
        }

        contexts.push({
          id: objId,
          label: poly.label,
          shape: 'polygon',
          center: ctr,
          approxRadius: dist(ctr, pts[0]),
          vertices: pts,
        });

        metrics.push({
          id: objId,
          shape: 'polygon',
          label: poly.label ?? `정${pts.length}각형`,
          details: `꼭짓점 ${pts.length}개 · 한 변 약 ${roundNum(dist(pts[0], pts[1]))}`,
        });
        break;
      }

      case 'arc':
      case 'sector': {
        const item = obj as ArcObject | SectorObject;
        const isSector = item.shape === 'sector';
        const colors = getColor(item.color, isSector ? 'accent' : 'primary');
        const cx = item.center ? item.center[0] : (item.x ?? 0);
        const cy = item.center ? item.center[1] : (item.y ?? 0);
        const r = Math.max(0.5, item.radius ?? 5);
        const startDeg = item.startAngle ?? 0;
        const endDeg = item.endAngle ?? 75;

        primitives.push({
          kind: 'arc',
          cx,
          cy,
          r,
          startDeg,
          endDeg,
          stroke: colors.stroke,
          fill: isSector ? colors.fill : 'none',
          isSector,
          dashed: Boolean(item.dashed),
        });

        const spanRad = Math.abs(endDeg - startDeg) * DEG_TO_RAD;
        const arcLen = r * spanRad;
        const sectorArea = 0.5 * r * r * spanRad;
        const midDeg = (startDeg + endDeg) / 2;
        const angleSpan = Math.abs(endDeg - startDeg);

        if (isSector) {
          primitives.push({ kind: 'point', x: cx, y: cy, color: '#0F172A', radius: 3.5 });
          primitives.push({
            kind: 'label',
            x: cx,
            y: cy,
            offsetX: -12,
            offsetY: 14,
            text: item.label ?? 'O',
            color: '#0F172A',
            variant: 'center',
          });
          if (showMeasurements) {
            primitives.push({
              kind: 'arc',
              cx,
              cy,
              r: r * 0.22,
              startDeg,
              endDeg,
              stroke: colors.stroke,
              fill: 'none',
              isSector: false,
              dashed: false,
            });
            primitives.push({
              kind: 'label',
              x: cx + r * 0.36 * Math.cos(midDeg * DEG_TO_RAD),
              y: cy + r * 0.36 * Math.sin(midDeg * DEG_TO_RAD),
              offsetX: 0,
              offsetY: 0,
              text: `${roundNum(angleSpan)}°`,
              color: colors.stroke,
              variant: 'measurement',
            });
            const radMid = {
              x: cx + r * 0.55 * Math.cos(startDeg * DEG_TO_RAD),
              y: cy + r * 0.55 * Math.sin(startDeg * DEG_TO_RAD),
            };
            const radDir = {
              x: Math.cos(startDeg * DEG_TO_RAD),
              y: Math.sin(startDeg * DEG_TO_RAD),
            };
            primitives.push({
              kind: 'label',
              x: radMid.x,
              y: radMid.y,
              offsetX: radDir.y * 14,
              offsetY: radDir.x * 14,
              text: `r = ${roundNum(r)}`,
              color: colors.stroke,
              variant: 'measurement',
            });
          }
        } else {
          const arcMidPt = {
            x: cx + r * Math.cos(midDeg * DEG_TO_RAD),
            y: cy + r * Math.sin(midDeg * DEG_TO_RAD),
          };
          const offArc = outwardOffset(arcMidPt, { x: cx, y: cy }, 16);
          primitives.push({
            kind: 'label',
            x: arcMidPt.x,
            y: arcMidPt.y,
            offsetX: offArc.offsetX,
            offsetY: offArc.offsetY,
            text: `l = ${roundNum(arcLen)}`,
            color: colors.stroke,
            variant: 'measurement',
          });
        }

        contexts.push({
          id: objId,
          label: item.label,
          shape: item.shape,
          center: { x: cx, y: cy },
          approxRadius: r,
        });

        metrics.push({
          id: objId,
          shape: item.shape,
          label: item.label ?? (isSector ? '부채꼴' : '원호'),
          details: isSector
            ? `반지름 ${roundNum(r)} · 중심각 ${roundNum(Math.abs(endDeg - startDeg))}° · 넓이 ${roundNum(sectorArea)}`
            : `반지름 ${roundNum(r)} · 호의 길이 ${roundNum(arcLen)}`,
        });
        break;
      }

      case 'chord': {
        const ch = obj as ChordObject;
        const target = findTargetCircle(circles, ch.circleId ?? ch.target);
        const cx = ch.center ? ch.center[0] : (target?.cx ?? 0);
        const cy = ch.center ? ch.center[1] : (target?.cy ?? 0);
        const r = ch.radius ?? target?.r ?? 5;
        const startDeg = ch.startAngle ?? 30;
        const endDeg = ch.endAngle ?? 150;
        const colors = getColor(ch.color, 'rose');

        const p1: Vec2 = {
          x: cx + r * Math.cos(startDeg * DEG_TO_RAD),
          y: cy + r * Math.sin(startDeg * DEG_TO_RAD),
        };
        const p2: Vec2 = {
          x: cx + r * Math.cos(endDeg * DEG_TO_RAD),
          y: cy + r * Math.sin(endDeg * DEG_TO_RAD),
        };

        primitives.push({
          kind: 'segment',
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          stroke: colors.stroke,
          strokeWidth: 2.3,
          dashed: Boolean(ch.dashed),
        });

        const ep = ch.endpoints ?? ['P', 'Q'];
        const ctr = { x: cx, y: cy };
        [p1, p2].forEach((p, i) => {
          primitives.push({ kind: 'point', x: p.x, y: p.y, color: colors.stroke, radius: 3.8 });
          if (ep[i]) {
            const off = outwardOffset(p, ctr, 16);
            primitives.push({
              kind: 'label',
              x: p.x,
              y: p.y,
              offsetX: off.offsetX,
              offsetY: off.offsetY,
              text: ep[i],
              color: '#0F172A',
              variant: 'vertex',
            });
          }
        });

        const chordLen = dist(p1, p2);
        const mid = centroid([p1, p2]);
        if (ch.label) {
          primitives.push({
            kind: 'label',
            x: mid.x,
            y: mid.y,
            offsetX: 0,
            offsetY: -12,
            text: ch.label,
            color: colors.stroke,
            variant: 'vertex',
          });
        }
        primitives.push({
          kind: 'label',
          x: mid.x,
          y: mid.y,
          offsetX: 0,
          offsetY: ch.label ? 12 : -12,
          text: `${roundNum(chordLen)}`,
          color: colors.stroke,
          variant: 'measurement',
        });

        contexts.push({
          id: objId,
          label: ch.label,
          shape: 'chord',
          center: mid,
          approxRadius: chordLen / 2,
          lineEndpoints: [p1, p2],
        });

        metrics.push({
          id: objId,
          shape: 'chord',
          label: `현 ${ep.join('')}`,
          details: `현의 길이 ${roundNum(chordLen)}`,
        });
        break;
      }

      case 'tangent': {
        const tg = obj as TangentObject;
        const target = findTargetCircle(circles, tg.circleId ?? tg.target);
        const cx = tg.center ? tg.center[0] : (target?.cx ?? 0);
        const cy = tg.center ? tg.center[1] : (target?.cy ?? 0);
        const r = tg.radius ?? target?.r ?? 5;
        const angleDeg = tg.angle ?? 45;
        const angleRad = angleDeg * DEG_TO_RAD;
        const colors = getColor(tg.color, 'amber');

        const contact: Vec2 = {
          x: cx + r * Math.cos(angleRad),
          y: cy + r * Math.sin(angleRad),
        };
        const tanDir: Vec2 = {
          x: -Math.sin(angleRad),
          y: Math.cos(angleRad),
        };
        const halfLen = (tg.length ?? r * 2.2) / 2;
        const p1: Vec2 = { x: contact.x - tanDir.x * halfLen, y: contact.y - tanDir.y * halfLen };
        const p2: Vec2 = { x: contact.x + tanDir.x * halfLen, y: contact.y + tanDir.y * halfLen };

        primitives.push({
          kind: 'segment',
          x1: cx,
          y1: cy,
          x2: contact.x,
          y2: contact.y,
          stroke: '#64748B',
          strokeWidth: 1.5,
          dashed: true,
        });

        primitives.push({
          kind: 'rightAngle',
          vertex: contact,
          dir1: normalize({ x: cx - contact.x, y: cy - contact.y }),
          dir2: tanDir,
          sizeWorld: r * 0.14,
          stroke: '#64748B',
        });

        primitives.push({
          kind: 'segment',
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          stroke: colors.stroke,
          strokeWidth: 2.3,
          dashed: Boolean(tg.dashed),
          arrowBoth: true,
        });

        primitives.push({
          kind: 'point',
          x: contact.x,
          y: contact.y,
          color: colors.stroke,
          radius: 4,
        });

        const ptLbl = tg.pointLabel ?? 'T';
        const off = outwardOffset(contact, { x: cx, y: cy }, 16);
        primitives.push({
          kind: 'label',
          x: contact.x,
          y: contact.y,
          offsetX: off.offsetX,
          offsetY: off.offsetY,
          text: ptLbl,
          color: '#0F172A',
          variant: 'vertex',
        });

        contexts.push({
          id: objId,
          label: tg.label,
          shape: 'tangent',
          center: contact,
          approxRadius: halfLen,
          lineEndpoints: [p1, p2],
        });

        metrics.push({
          id: objId,
          shape: 'tangent',
          label: tg.label ?? `접선 (접점 ${ptLbl})`,
          details: `접촉각 ${roundNum(angleDeg)}° · 반지름과 수직 (90°)`,
        });
        break;
      }

      case 'vector': {
        const vec = obj as VectorObject;
        const colors = getColor(vec.color, 'rose');
        const from: Vec2 = vec.from ? { x: vec.from[0], y: vec.from[1] } : { x: vec.x ?? 0, y: vec.y ?? 0 };
        const to: Vec2 = vec.to
          ? { x: vec.to[0], y: vec.to[1] }
          : { x: from.x + (vec.dx ?? 4), y: from.y + (vec.dy ?? 3) };

        primitives.push({
          kind: 'segment',
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          stroke: colors.stroke,
          strokeWidth: 2.6,
          dashed: Boolean(vec.dashed),
          arrowEnd: true,
        });
        primitives.push({ kind: 'point', x: from.x, y: from.y, color: colors.stroke, radius: 3.2 });

        const mag = dist(from, to);
        const mid = centroid([from, to]);
        const dir = normalize({ x: to.x - from.x, y: to.y - from.y });
        primitives.push({
          kind: 'label',
          x: mid.x,
          y: mid.y,
          offsetX: -dir.y * 15,
          offsetY: -dir.x * 15,
          text: vec.label ?? `v (${roundNum(to.x - from.x)}, ${roundNum(to.y - from.y)})`,
          color: colors.stroke,
          variant: 'vertex',
        });
        primitives.push({
          kind: 'label',
          x: mid.x,
          y: mid.y,
          offsetX: dir.y * 16,
          offsetY: dir.x * 16,
          text: `|v| = ${roundNum(mag)}`,
          color: colors.stroke,
          variant: 'measurement',
        });

        contexts.push({
          id: objId,
          label: vec.label,
          shape: 'vector',
          center: mid,
          approxRadius: mag / 2,
          lineEndpoints: [from, to],
        });

        metrics.push({
          id: objId,
          shape: 'vector',
          label: vec.label ? `벡터 ${vec.label}` : '벡터',
          details: `성분 (${roundNum(to.x - from.x)}, ${roundNum(to.y - from.y)}) · 크기 ${roundNum(mag)}`,
        });
        break;
      }

      case 'function_graph': {
        const fg = obj as FunctionGraphObject;
        const colors = getColor(fg.color, 'primary');
        const domain: [number, number] = fg.domain ?? explicitXRange ?? [-5, 5];
        if (!explicitXRange) explicitXRange = domain;
        const samples = 200;
        const step = (domain[1] - domain[0]) / samples;

        let currentSegment: Vec2[] = [];
        let lastY: number | null = null;
        const yLimit = 25;

        for (let i = 0; i <= samples; i++) {
          const xv = domain[0] + i * step;
          const yv = evaluateMathExpression(fg.expression, xv);

          const isValid = Number.isFinite(yv) && Math.abs(yv) <= yLimit;
          const isJump = lastY !== null && Math.abs(yv - lastY) > 10;

          if (isValid && !isJump) {
            currentSegment.push({ x: xv, y: yv });
            lastY = yv;
          } else {
            if (currentSegment.length >= 2) {
              primitives.push({
                kind: 'path',
                points: currentSegment,
                stroke: colors.stroke,
                strokeWidth: 2.4,
                dashed: Boolean(fg.dashed),
              });
            }
            currentSegment = isValid ? [{ x: xv, y: yv }] : [];
            lastY = isValid ? yv : null;
          }
        }
        if (currentSegment.length >= 2) {
          primitives.push({
            kind: 'path',
            points: currentSegment,
            stroke: colors.stroke,
            strokeWidth: 2.4,
            dashed: Boolean(fg.dashed),
          });
        }

        const candidates = [0.85, 0.78, 0.22, 0.15].map(
          (t) => domain[0] + (domain[1] - domain[0]) * t
        );
        let bestX = candidates[0];
        let bestY = evaluateMathExpression(fg.expression, bestX);
        let bestScore = -1;
        for (const cx of candidates) {
          const cy = evaluateMathExpression(fg.expression, cx);
          if (Number.isFinite(cy) && Math.abs(cy) <= yLimit) {
            const score = Math.abs(cy);
            if (score > bestScore) {
              bestScore = score;
              bestX = cx;
              bestY = cy;
            }
          }
        }
        if (Number.isFinite(bestY) && Math.abs(bestY) <= yLimit) {
          primitives.push({
            kind: 'label',
            x: bestX,
            y: bestY,
            offsetX: -18,
            offsetY: bestY >= 0 ? -16 : 16,
            text: fg.label ?? `y = ${fg.expression}`,
            color: colors.stroke,
            variant: 'measurement',
          });
        }

        metrics.push({
          id: objId,
          shape: 'function_graph',
          label: fg.label ?? `y = ${fg.expression}`,
          details: `정의역 [${domain[0]}, ${domain[1]}]`,
        });
        break;
      }
    }
  }

  let minX = explicitXRange ? explicitXRange[0] : Infinity;
  let maxX = explicitXRange ? explicitXRange[1] : -Infinity;
  let minY = explicitYRange ? explicitYRange[0] : Infinity;
  let maxY = explicitYRange ? explicitYRange[1] : -Infinity;

  const includePoint = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const p of primitives) {
    switch (p.kind) {
      case 'circle':
        includePoint(p.cx - p.r, p.cy - p.r);
        includePoint(p.cx + p.r, p.cy + p.r);
        break;
      case 'segment':
        includePoint(p.x1, p.y1);
        includePoint(p.x2, p.y2);
        break;
      case 'polygon':
      case 'path':
        for (const pt of p.points) includePoint(pt.x, pt.y);
        break;
      case 'arc':
        includePoint(p.cx - p.r, p.cy - p.r);
        includePoint(p.cx + p.r, p.cy + p.r);
        break;
      case 'point':
        includePoint(p.x, p.y);
        break;
    }
  }

  if (!Number.isFinite(minX)) {
    minX = -5;
    maxX = 5;
    minY = -5;
    maxY = 5;
  }

  if (maxX - minX < 1) {
    minX -= 2;
    maxX += 2;
  }
  if (maxY - minY < 1) {
    minY -= 2;
    maxY += 2;
  }

  const rawSpanX = maxX - minX;
  const rawSpanY = maxY - minY;
  const padX = rawSpanX * 0.2;
  const padY = rawSpanY * 0.2;

  const paddedMinX = minX - padX;
  const paddedMaxX = maxX + padX;
  const paddedMinY = minY - padY;
  const paddedMaxY = maxY + padY;

  const spanX = paddedMaxX - paddedMinX;
  const spanY = paddedMaxY - paddedMinY;

  const plotMargin = 32;
  const availW = width - plotMargin * 2;
  const availH = height - plotMargin * 2;
  const scale = Math.min(availW / spanX, availH / spanY);

  const worldCenterX = (paddedMinX + paddedMaxX) / 2;
  const worldCenterY = (paddedMinY + paddedMaxY) / 2;

  const toSvgX = (wx: number) => width / 2 + (wx - worldCenterX) * scale;
  const toSvgY = (wy: number) => height / 2 - (wy - worldCenterY) * scale;

  const defs = `
  <defs>
    <marker id="arrow-end" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="context-stroke" />
    </marker>
    <marker id="arrow-axis" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
      <path d="M 1 2 L 8.5 5 L 1 8 z" fill="#64748B" />
    </marker>
  </defs>`;

  const bgRect =
    background === 'transparent'
      ? ''
      : background === 'blueprint'
      ? `<rect width="${width}" height="${height}" fill="#F8FAFC" />`
      : `<rect width="${width}" height="${height}" fill="#FFFFFF" />`;

  const approxWorldWidth = width / scale;
  const rawGridStep = approxWorldWidth / 12;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawGridStep)));
  const normStep = rawGridStep / pow10;
  const niceStep =
    normStep < 1.5 ? 1 * pow10 : normStep < 3.5 ? 2 * pow10 : normStep < 7.5 ? 5 * pow10 : 10 * pow10;

  const visMinX = worldCenterX - width / 2 / scale;
  const visMaxX = worldCenterX + width / 2 / scale;
  const visMinY = worldCenterY - height / 2 / scale;
  const visMaxY = worldCenterY + height / 2 / scale;

  let gridSvg = '';
  if (showGrid) {
    const lines: string[] = [];
    const startX = Math.ceil(visMinX / niceStep) * niceStep;
    for (let gx = startX; gx <= visMaxX; gx += niceStep) {
      const sx = toSvgX(gx);
      lines.push(`<line x1="${sx.toFixed(1)}" y1="0" x2="${sx.toFixed(1)}" y2="${height}" stroke="#E2E8F0" stroke-width="0.75" />`);
    }
    const startY = Math.ceil(visMinY / niceStep) * niceStep;
    for (let gy = startY; gy <= visMaxY; gy += niceStep) {
      const sy = toSvgY(gy);
      lines.push(`<line x1="0" y1="${sy.toFixed(1)}" x2="${width}" y2="${sy.toFixed(1)}" stroke="#E2E8F0" stroke-width="0.75" />`);
    }
    gridSvg = `<g id="layer-grid">\n    ${lines.join('\n    ')}\n  </g>`;
  }

  let axesSvg = '';
  if (showAxes) {
    const axisItems: string[] = [];
    const originX = toSvgX(0);
    const originY = toSvgY(0);

    if (originY >= 0 && originY <= height) {
      axisItems.push(
        `<line x1="16" y1="${originY.toFixed(1)}" x2="${width - 16}" y2="${originY.toFixed(1)}" stroke="#64748B" stroke-width="1.25" marker-end="url(#arrow-axis)" />`
      );
      axisItems.push(
        `<text x="${width - 22}" y="${(originY - 8).toFixed(1)}" font-family="Georgia, serif" font-style="italic" font-size="13" fill="#475569">x</text>`
      );
    }
    if (originX >= 0 && originX <= width) {
      axisItems.push(
        `<line x1="${originX.toFixed(1)}" y1="${height - 16}" x2="${originX.toFixed(1)}" y2="16" stroke="#64748B" stroke-width="1.25" marker-end="url(#arrow-axis)" />`
      );
      axisItems.push(
        `<text x="${(originX + 10).toFixed(1)}" y="24" font-family="Georgia, serif" font-style="italic" font-size="13" fill="#475569">y</text>`
      );
    }

    const startX = Math.ceil(visMinX / niceStep) * niceStep;
    for (let gx = startX; gx <= visMaxX; gx += niceStep) {
      if (Math.abs(gx) < 1e-6) continue;
      const sx = toSvgX(gx);
      if (sx < 30 || sx > width - 30) continue;
      if (originY >= 10 && originY <= height - 20) {
        axisItems.push(
          `<line x1="${sx.toFixed(1)}" y1="${(originY - 3).toFixed(1)}" x2="${sx.toFixed(1)}" y2="${(originY + 3).toFixed(1)}" stroke="#64748B" stroke-width="1" />`
        );
        axisItems.push(
          `<text x="${sx.toFixed(1)}" y="${(originY + 15).toFixed(1)}" text-anchor="middle" font-family="'IBM Plex Mono', monospace" font-size="10" fill="#64748B">${roundNum(gx, 1)}</text>`
        );
      }
    }

    const startY = Math.ceil(visMinY / niceStep) * niceStep;
    for (let gy = startY; gy <= visMaxY; gy += niceStep) {
      if (Math.abs(gy) < 1e-6) continue;
      const sy = toSvgY(gy);
      if (sy < 30 || sy > height - 30) continue;
      if (originX >= 25 && originX <= width - 10) {
        axisItems.push(
          `<line x1="${(originX - 3).toFixed(1)}" y1="${sy.toFixed(1)}" x2="${(originX + 3).toFixed(1)}" y2="${sy.toFixed(1)}" stroke="#64748B" stroke-width="1" />`
        );
        axisItems.push(
          `<text x="${(originX - 8).toFixed(1)}" y="${(sy + 3.5).toFixed(1)}" text-anchor="end" font-family="'IBM Plex Mono', monospace" font-size="10" fill="#64748B">${roundNum(gy, 1)}</text>`
        );
      }
    }

    axesSvg = `<g id="layer-axes">\n    ${axisItems.join('\n    ')}\n  </g>`;
  }

  const shapeParts: string[] = [];
  const pointParts: string[] = [];
  const labelParts: string[] = [];
  const placedLabels: Array<{ x: number; y: number }> = [];

  for (const p of primitives) {
    if (p.kind === 'circle') {
      const cx = toSvgX(p.cx).toFixed(2);
      const cy = toSvgY(p.cy).toFixed(2);
      const r = (p.r * scale).toFixed(2);
      const dash = p.dashed ? ' stroke-dasharray="6 4"' : '';
      shapeParts.push(
        `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="${p.stroke}" stroke-width="2.2" fill="${p.fill}"${dash} />`
      );
    } else if (p.kind === 'segment') {
      const x1 = toSvgX(p.x1).toFixed(2);
      const y1 = toSvgY(p.y1).toFixed(2);
      const x2 = toSvgX(p.x2).toFixed(2);
      const y2 = toSvgY(p.y2).toFixed(2);
      const dash = p.dashed ? ' stroke-dasharray="6 4"' : '';
      const markerEnd = p.arrowEnd || p.arrowBoth ? ' marker-end="url(#arrow-end)"' : '';
      const markerStart = p.arrowBoth ? ' marker-start="url(#arrow-end)"' : '';
      shapeParts.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linecap="round"${dash}${markerStart}${markerEnd} />`
      );
    } else if (p.kind === 'polygon') {
      const ptsAttr = p.points
        .map((pt) => `${toSvgX(pt.x).toFixed(2)},${toSvgY(pt.y).toFixed(2)}`)
        .join(' ');
      const dash = p.dashed ? ' stroke-dasharray="6 4"' : '';
      shapeParts.push(
        `<polygon points="${ptsAttr}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linejoin="round" fill="${p.fill}"${dash} />`
      );
    } else if (p.kind === 'path') {
      const d = p.points
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toSvgX(pt.x).toFixed(2)} ${toSvgY(pt.y).toFixed(2)}`)
        .join(' ');
      const dash = p.dashed ? ' stroke-dasharray="6 4"' : '';
      shapeParts.push(
        `<path d="${d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" fill="none"${dash} />`
      );
    } else if (p.kind === 'arc') {
      const cx = toSvgX(p.cx);
      const cy = toSvgY(p.cy);
      const rPx = p.r * scale;
      const sx = cx + rPx * Math.cos(p.startDeg * DEG_TO_RAD);
      const sy = cy - rPx * Math.sin(p.startDeg * DEG_TO_RAD);
      const ex = cx + rPx * Math.cos(p.endDeg * DEG_TO_RAD);
      const ey = cy - rPx * Math.sin(p.endDeg * DEG_TO_RAD);

      let diff = p.endDeg - p.startDeg;
      while (diff < 0) diff += 360;
      const largeArc = diff > 180 ? 1 : 0;
      const sweep = 0;

      const d = p.isSector
        ? `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rPx.toFixed(2)} ${rPx.toFixed(2)} 0 ${largeArc} ${sweep} ${ex.toFixed(2)} ${ey.toFixed(2)} Z`
        : `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rPx.toFixed(2)} ${rPx.toFixed(2)} 0 ${largeArc} ${sweep} ${ex.toFixed(2)} ${ey.toFixed(2)}`;

      const dash = p.dashed ? ' stroke-dasharray="6 4"' : '';
      shapeParts.push(
        `<path d="${d}" stroke="${p.stroke}" stroke-width="2.2" stroke-linejoin="round" fill="${p.fill}"${dash} />`
      );
    } else if (p.kind === 'rightAngle') {
      const sz = p.sizeWorld;
      const p1 = { x: p.vertex.x + p.dir1.x * sz, y: p.vertex.y + p.dir1.y * sz };
      const p2 = {
        x: p.vertex.x + (p.dir1.x + p.dir2.x) * sz,
        y: p.vertex.y + (p.dir1.y + p.dir2.y) * sz,
      };
      const p3 = { x: p.vertex.x + p.dir2.x * sz, y: p.vertex.y + p.dir2.y * sz };
      const d = `M ${toSvgX(p1.x).toFixed(2)} ${toSvgY(p1.y).toFixed(2)} L ${toSvgX(p2.x).toFixed(2)} ${toSvgY(p2.y).toFixed(2)} L ${toSvgX(p3.x).toFixed(2)} ${toSvgY(p3.y).toFixed(2)}`;
      shapeParts.push(`<path d="${d}" stroke="${p.stroke}" stroke-width="1.35" fill="none" />`);
    } else if (p.kind === 'point') {
      pointParts.push(
        `<circle cx="${toSvgX(p.x).toFixed(2)}" cy="${toSvgY(p.y).toFixed(2)}" r="${p.radius}" fill="${p.color}" stroke="#FFFFFF" stroke-width="1.5" />`
      );
    } else if (p.kind === 'label') {
      if (p.variant === 'measurement' && !showMeasurements) continue;
      if (p.variant !== 'measurement' && !showLabels) continue;

      const lx = Math.max(24, Math.min(width - 24, toSvgX(p.x) + p.offsetX));
      let ly = Math.max(20, Math.min(height - 16, toSvgY(p.y) + p.offsetY));

      for (const prev of placedLabels) {
        if (Math.abs(lx - prev.x) < 62 && Math.abs(ly - prev.y) < 22) {
          ly = ly >= prev.y ? ly + 22 : ly - 22;
          ly = Math.max(20, Math.min(height - 16, ly));
        }
      }
      placedLabels.push({ x: lx, y: ly });

      if (p.variant === 'measurement') {
        labelParts.push(
          `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="'IBM Plex Mono', monospace" font-size="12" font-weight="500" fill="${p.color}" paint-order="stroke" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round">${escapeXml(p.text)}</text>`
        );
      } else {
        labelParts.push(
          `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="600" font-size="16" fill="${p.color}" paint-order="stroke" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round">${escapeXml(p.text)}</text>`
        );
      }
    }
  }

  const diagnostics: RenderDiagnostics = {
    shapes: contexts.map((ctx) => ({
      id: ctx.id,
      shape: ctx.shape,
      center: [ctx.center.x, ctx.center.y],
      approxRadius: ctx.approxRadius,
      vertices: ctx.vertices?.map((vertex) => [vertex.x, vertex.y] as [number, number]),
      lineEndpoints: ctx.lineEndpoints
        ? ([
            [ctx.lineEndpoints[0].x, ctx.lineEndpoints[0].y],
            [ctx.lineEndpoints[1].x, ctx.lineEndpoints[1].y],
          ] as [[number, number], [number, number]])
        : undefined,
    })),
    relations: resolveRelationTargets(resolvedRelations, contexts),
  };

  options.onScene?.({
    primitives,
    metrics,
    diagnostics,
    bounds: { minX, maxX, minY, maxY },
    viewport: { minX: visMinX, maxX: visMaxX, minY: visMinY, maxY: visMaxY },
    showAxes,
    showGrid,
    hasCoordOrFunc,
    explicitXRange,
    explicitYRange,
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" role="img" aria-label="${escapeXml(spec.title ?? '수학 도형 다이어그램')}">
  ${defs}
  ${bgRect}
  ${gridSvg}
  ${axesSvg}
  <g id="layer-shapes">
    ${shapeParts.join('\n    ')}
  </g>
  <g id="layer-points">
    ${pointParts.join('\n    ')}
  </g>
  <g id="layer-labels">
    ${labelParts.join('\n    ')}
  </g>
</svg>`;

  return {
    svg,
    viewBox: `0 0 ${width} ${height}`,
    bounds: { minX, maxX, minY, maxY },
    metrics,
    diagnostics,
  };
}
