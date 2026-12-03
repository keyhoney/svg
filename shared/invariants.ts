import type {
  RenderDiagnostics,
  ResolvedRelationSnapshot,
  ResolvedShapeSnapshot,
} from './schema.ts';

export interface InvariantIssue {
  code: string;
  message: string;
  subjectId?: string;
  targetId?: string;
  /** Measured deviation (world units) when relevant. */
  value?: number;
}

export interface InvariantOptions {
  /** Tolerance relative to the reference size (default 1e-3 = 0.1%). */
  relativeTolerance?: number;
  /** Absolute tolerance in world units (default 1e-6). */
  absoluteTolerance?: number;
}

type Point = [number, number];

function toVec(point: Point): { x: number; y: number } {
  return { x: point[0], y: point[1] };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1];
}

function cross(a: Point, b: Point): number {
  return a[0] * b[1] - a[1] * b[0];
}

function direction([a, b]: [Point, Point]): Point {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

function distancePointToLine(point: Point, a: Point, b: Point): number {
  const ab: Point = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(ab[0], ab[1]);
  if (length < 1e-12) return dist(point, a);
  return Math.abs(cross(ab, [point[0] - a[0], point[1] - a[1]])) / length;
}

function distancePointToSegment(point: Point, a: Point, b: Point): number {
  const ab: Point = [b[0] - a[0], b[1] - a[1]];
  const lengthSq = dot(ab, ab);
  if (lengthSq < 1e-12) return dist(point, a);
  const t = dot([point[0] - a[0], point[1] - a[1]], ab) / lengthSq;
  const clamped = Math.min(1, Math.max(0, t));
  const projection: Point = [a[0] + ab[0] * clamped, a[1] + ab[1] * clamped];
  return dist(point, projection);
}

function polygonArea(vertices: Point[]): number {
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

function edgesOf(vertices: Point[]): Array<[Point, Point]> {
  const edges: Array<[Point, Point]> = [];
  for (let i = 0; i < vertices.length; i++) {
    edges.push([vertices[i], vertices[(i + 1) % vertices.length]]);
  }
  return edges;
}

function tolerance(referenceSize: number, options: InvariantOptions): number {
  const relative = options.relativeTolerance ?? 1e-3;
  const absolute = options.absoluteTolerance ?? 1e-6;
  return Math.max(absolute, Math.abs(referenceSize) * relative);
}

function isPolygon(shape: ResolvedShapeSnapshot): shape is ResolvedShapeSnapshot & {
  vertices: Point[];
} {
  return Array.isArray(shape.vertices) && shape.vertices.length >= 3;
}

function hasLine(shape: ResolvedShapeSnapshot): shape is ResolvedShapeSnapshot & {
  lineEndpoints: [Point, Point];
} {
  return Array.isArray(shape.lineEndpoints) && shape.lineEndpoints.length === 2;
}

/**
 * Verify that the rendered geometry actually satisfies the relations the spec
 * asked for. Returns an empty array when everything is consistent.
 *
 * This is the measurement gate described in the improvement plan: it turns
 * "looks about right" into a pass/fail number that can be tracked in CI.
 */
export function checkInvariants(
  diagnostics: RenderDiagnostics,
  options: InvariantOptions = {}
): InvariantIssue[] {
  const issues: InvariantIssue[] = [];
  const byId = new Map<string, ResolvedShapeSnapshot>();
  for (const shape of diagnostics.shapes) byId.set(shape.id, shape);

  // Degenerate output is always wrong.
  for (const shape of diagnostics.shapes) {
    if (shape.shape === 'circle' && !(shape.approxRadius > 0)) {
      issues.push({
        code: 'DEGENERATE_CIRCLE',
        message: `원의 반지름이 0 이하입니다 (${shape.approxRadius}).`,
        subjectId: shape.id,
        value: shape.approxRadius,
      });
    }
    if (isPolygon(shape) && !(polygonArea(shape.vertices) > 1e-9)) {
      issues.push({
        code: 'DEGENERATE_POLYGON',
        message: '다각형의 넓이가 0에 가깝습니다.',
        subjectId: shape.id,
      });
    }
  }

  for (const relation of diagnostics.relations) {
    const subject = byId.get(relation.subjectId);
    if (!subject) continue;
    const target = relation.targetId ? byId.get(relation.targetId) : undefined;
    if (!target) {
      if (relation.targetId) {
        issues.push({
          code: 'UNRESOLVED_TARGET',
          message: `참조한 도형을 찾을 수 없습니다: ${relation.targetId}`,
          subjectId: relation.subjectId,
          targetId: relation.targetId,
        });
      }
      continue;
    }
    const found = checkRelation(relation, subject, target, options);
    issues.push(...found);
  }

  return issues;
}

function checkRelation(
  relation: ResolvedRelationSnapshot,
  subject: ResolvedShapeSnapshot,
  target: ResolvedShapeSnapshot,
  options: InvariantOptions
): InvariantIssue[] {
  const issues: InvariantIssue[] = [];
  const push = (
    code: string,
    message: string,
    value?: number
  ) => {
    issues.push({
      code,
      message,
      subjectId: subject.id,
      targetId: target.id,
      value,
    });
  };

  switch (relation.type) {
    case 'inscribed': {
      // Polygon inscribed in a circle: every vertex must sit on the circle.
      if (isPolygon(subject) && target.shape === 'circle') {
        const tol = tolerance(target.approxRadius, options);
        for (const vertex of subject.vertices) {
          const deviation = Math.abs(dist(vertex, target.center) - target.approxRadius);
          if (deviation > tol) {
            push(
              'INSCRIBE_OFF_CIRCLE',
              '내접 다각형의 꼭짓점이 원 위에 있지 않습니다.',
              deviation
            );
            break;
          }
        }
      }
      // Circle inscribed in a polygon: center-to-edge distance equals radius.
      if (subject.shape === 'circle' && isPolygon(target)) {
        const tol = tolerance(subject.approxRadius, options);
        for (const [a, b] of edgesOf(target.vertices)) {
          const deviation = Math.abs(
            distancePointToLine(subject.center, a, b) - subject.approxRadius
          );
          if (deviation > tol) {
            push(
              'INSCRIBE_CIRCLE_NOT_TANGENT',
              '내접원이 다각형의 변에 접하지 않습니다.',
              deviation
            );
            break;
          }
        }
      }
      break;
    }

    case 'circumscribed': {
      // Polygon circumscribed around a circle: each edge tangent to the circle.
      if (isPolygon(subject) && target.shape === 'circle') {
        const tol = tolerance(target.approxRadius, options);
        for (const [a, b] of edgesOf(subject.vertices)) {
          const deviation = Math.abs(
            distancePointToLine(target.center, a, b) - target.approxRadius
          );
          if (deviation > tol) {
            push(
              'CIRCUMSCRIBE_EDGE_NOT_TANGENT',
              '외접 다각형의 변이 원에 접하지 않습니다.',
              deviation
            );
            break;
          }
        }
      }
      // Circle circumscribed around a polygon: vertices lie on the circle.
      if (subject.shape === 'circle' && isPolygon(target)) {
        const tol = tolerance(subject.approxRadius, options);
        for (const vertex of target.vertices) {
          const deviation = Math.abs(
            dist(vertex, subject.center) - subject.approxRadius
          );
          if (deviation > tol) {
            push(
              'CIRCUMSCRIBE_POLY_OFF_CIRCLE',
              '외접원 위에 다각형의 꼭짓점이 있지 않습니다.',
              deviation
            );
            break;
          }
        }
      }
      break;
    }

    case 'tangent': {
      // Line tangent to a circle: distance from center to line equals radius.
      if (hasLine(subject) && target.shape === 'circle') {
        const tol = tolerance(target.approxRadius, options);
        const deviation = Math.abs(
          distancePointToLine(target.center, subject.lineEndpoints[0], subject.lineEndpoints[1]) -
            target.approxRadius
        );
        if (deviation > tol) {
          push('TANGENT_OFF_CIRCLE', '접선이 원에 접하지 않습니다.', deviation);
        }
      }
      // Two tangent circles: center distance equals sum or difference of radii.
      if (subject.shape === 'circle' && target.shape === 'circle') {
        const tol = tolerance(
          subject.approxRadius + target.approxRadius,
          options
        );
        const centerDistance = dist(subject.center, target.center);
        const external = Math.abs(
          centerDistance - (subject.approxRadius + target.approxRadius)
        );
        const internal = Math.abs(
          centerDistance - Math.abs(subject.approxRadius - target.approxRadius)
        );
        const deviation = Math.min(external, internal);
        if (deviation > tol) {
          push('TANGENT_CIRCLES_OFF', '두 원이 접하지 않습니다.', deviation);
        }
      }
      break;
    }

    case 'parallel': {
      if (hasLine(subject) && hasLine(target)) {
        const d1 = direction(subject.lineEndpoints);
        const d2 = direction(target.lineEndpoints);
        const deviation = Math.abs(cross(d1, d2));
        if (deviation > (options.relativeTolerance ?? 1e-3)) {
          push('PARALLEL_OFF', '두 직선이 평행하지 않습니다.', deviation);
        }
      }
      break;
    }

    case 'perpendicular': {
      if (hasLine(subject) && hasLine(target)) {
        const d1 = direction(subject.lineEndpoints);
        const d2 = direction(target.lineEndpoints);
        const deviation = Math.abs(dot(d1, d2));
        if (deviation > (options.relativeTolerance ?? 1e-3)) {
          push('PERPENDICULAR_OFF', '두 직선이 수직이 아닙니다.', deviation);
        }
      }
      break;
    }

    default:
      break;
  }

  return issues;
}

/** Convenience predicate used by the API layer. */
export function hasCriticalIssues(issues: InvariantIssue[]): boolean {
  return issues.some((issue) =>
    [
      'INSCRIBE_OFF_CIRCLE',
      'INSCRIBE_CIRCLE_NOT_TANGENT',
      'TANGENT_OFF_CIRCLE',
      'TANGENT_CIRCLES_OFF',
      'DEGENERATE_CIRCLE',
      'DEGENERATE_POLYGON',
    ].includes(issue.code)
  );
}
