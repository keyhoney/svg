import type {
  DiagramSpec,
  GeometryObject,
  GeometryRelation,
  ShapeType,
} from '../shared/schema.ts';
import { AppError } from './errors.ts';
import {
  clampDiagramSpec,
  type GeometryIntentInput,
  type IntentObjectInput,
} from './validation.ts';

export interface IntentRelation {
  type: GeometryRelation;
  targetRef?: string;
}

export interface NormalizedIntent {
  spec: DiagramSpec;
  clarifications: string[];
  notes: string[];
}

const CIRCLE_TARGET_RELATIONS = new Set<GeometryRelation>([
  'inscribed',
  'circumscribed',
  'tangent',
]);

const POLYGON_SHAPES = new Set<ShapeType>([
  'triangle',
  'equilateral_triangle',
  'square',
  'rectangle',
  'polygon',
]);

const LINE_SHAPES = new Set<ShapeType>(['line', 'segment', 'vector', 'tangent']);

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function typeOf(value: unknown): ShapeType {
  return value as ShapeType;
}

function fallbackTarget(obj: IntentObjectInput): string | undefined {
  return (
    readString(obj.target) ??
    readString(obj.inscribed_in) ??
    readString(obj.circumscribed_around) ??
    readString(obj.circleId)
  );
}

/**
 * Convert the AI's explicit reference graph (`relations: [{ type, targetRef }]`)
 * or the legacy `relation`/`target` form into a single canonical relation list.
 */
export function deriveRelations(obj: IntentObjectInput): IntentRelation[] {
  const fallback = fallbackTarget(obj);
  if (Array.isArray(obj.relations) && obj.relations.length > 0) {
    return obj.relations
      .filter((relation) => relation && typeof relation.type === 'string')
      .map((relation) => ({
        type: relation.type,
        targetRef: readString(relation.targetRef) ?? fallback,
      }));
  }
  if (obj.relation) {
    return [{ type: obj.relation, targetRef: fallback }];
  }
  if (readString(obj.inscribed_in)) {
    return [{ type: 'inscribed', targetRef: readString(obj.inscribed_in) }];
  }
  if (readString(obj.circumscribed_around)) {
    return [{ type: 'circumscribed', targetRef: readString(obj.circumscribed_around) }];
  }
  return [];
}

/**
 * Stable topological sort so that every referenced base shape is rendered
 * before the shape that depends on it. References are independent of array
 * order, which removes a whole class of "wrong circle" mistakes.
 */
export function topoSortRefs(
  refs: string[],
  dependencies: Map<string, string[]>
): string[] {
  const result: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (ref: string, stack: string[]) => {
    const current = state.get(ref);
    if (current === 'done') return;
    if (current === 'visiting') {
      throw new AppError(
        'CYCLIC_RELATIONS',
        '도형 참조가 순환하고 있어 배치 순서를 정할 수 없습니다.',
        422,
        { cycle: [...stack, ref] }
      );
    }
    state.set(ref, 'visiting');
    for (const dependency of dependencies.get(ref) ?? []) {
      if (dependencies.has(dependency)) visit(dependency, [...stack, ref]);
    }
    state.set(ref, 'done');
    result.push(ref);
  };

  for (const ref of refs) visit(ref, []);
  return result;
}

/**
 * Deterministic, conservative impossibility checks. These are deliberately
 * narrow: only flag constraints that are provably unsatisfiable, so valid
 * geometry is never rejected.
 */
function detectImpossibleConstraints(
  objects: IntentObjectInput[],
  refs: string[],
  byRef: Map<string, IntentObjectInput>,
  relationsByRef: Map<string, IntentRelation[]>
): string[] {
  const clarifications: string[] = [];

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const ref = refs[i];
    const relations = relationsByRef.get(ref) ?? [];

    for (const relation of relations) {
      if (relation.type !== 'inscribed' || !relation.targetRef) continue;
      const target = byRef.get(relation.targetRef);
      if (!target) continue;

      // A circle can only be inscribed in a rectangle when the rectangle is a
      // square (all four sides must be tangent to the same circle).
      if (obj.shape === 'circle' && target.shape === 'rectangle') {
        const width = readNumber(target.width);
        const height = readNumber(target.height);
        if (width !== undefined && height !== undefined && Math.abs(width - height) > 1e-9) {
          clarifications.push(
            `원은 정사각형이 아닌 직사각형에 내접할 수 없습니다. 직사각형의 가로·세로를 같게(정사각형) 할까요, 아니면 원을 직사각형 안에 자유롭게 배치할까요?`
          );
        }
      }

      // A non-square rectangle cannot have all four vertices on a square's
      // boundary.
      if (obj.shape === 'rectangle' && target.shape === 'square') {
        const width = readNumber(obj.width);
        const height = readNumber(obj.height);
        if (width !== undefined && height !== undefined && Math.abs(width - height) > 1e-9) {
          clarifications.push(
            `정사각형에 내접(네 꼭짓점이 변 위에 닿음)하는 직사각형은 정사각형뿐입니다. 직사각형을 정사각형으로 바꿀까요?`
          );
        }
      }
    }
  }

  return clarifications;
}

function candidatesFor(
  subject: IntentObjectInput,
  relation: IntentRelation,
  objects: IntentObjectInput[],
  refs: string[],
  byRef: Map<string, IntentObjectInput>
): string[] {
  if (!CIRCLE_TARGET_RELATIONS.has(relation.type)) return [];
  if (subject.shape === 'circle') {
    // Circle inscribed in / circumscribed around a polygon.
    return refs.filter((ref) => POLYGON_SHAPES.has(typeOf(byRef.get(ref)?.shape)));
  }
  return refs.filter((ref) => byRef.get(ref)?.shape === 'circle');
}

function polylineCandidates(
  relation: IntentRelation,
  objects: IntentObjectInput[],
  refs: string[]
): string[] {
  if (relation.type !== 'parallel' && relation.type !== 'perpendicular') return [];
  return refs.filter((ref, index) => LINE_SHAPES.has(typeOf(objects[index]?.shape)));
}

/**
 * Turn a validated AI intent into a renderable `DiagramSpec`.
 *
 * Responsibilities:
 *  - assign stable ids/refs,
 *  - verify that every `targetRef` resolves (no dangling references),
 *  - resolve missing references when there is exactly one candidate,
 *  - topologically order shapes so bases render first,
 *  - surface ambiguity/impossibility as clarifications,
 *  - clamp numeric values.
 */
export function normalizeIntent(intent: GeometryIntentInput): NormalizedIntent {
  const objects = intent.objects;
  if (!Array.isArray(objects) || objects.length === 0) {
    throw new AppError('NO_VALID_SHAPES_PARSED', '도형을 찾지 못했습니다.', 422);
  }

  const notes: string[] = [];
  const clarifications: string[] = [...(intent.clarifications ?? [])];

  // 1) Stable, unique refs.
  const refs: string[] = [];
  const used = new Set<string>();
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const base =
      readString(obj.ref) ?? readString(obj.id) ?? `${obj.shape}_${i + 1}`;
    let ref = base;
    let suffix = 2;
    while (used.has(ref)) {
      ref = `${base}_${suffix++}`;
    }
    used.add(ref);
    refs.push(ref);
  }

  const byRef = new Map<string, IntentObjectInput>();
  refs.forEach((ref, index) => byRef.set(ref, objects[index]));

  // 2) Normalize relations per object.
  const relationsByRef = new Map<string, IntentRelation[]>();
  for (let i = 0; i < objects.length; i++) {
    relationsByRef.set(refs[i], deriveRelations(objects[i]));
  }

  // 3) Resolve missing targets when unambiguous; flag real ambiguity.
  let ambiguityReported = false;
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const relations = relationsByRef.get(refs[i]) ?? [];
    for (const relation of relations) {
      if (relation.targetRef) continue;
      const candidates = [
        ...candidatesFor(obj, relation, objects, refs, byRef),
        ...polylineCandidates(relation, objects, refs),
      ];
      // Exclude self.
      const filtered = candidates.filter((ref) => ref !== refs[i]);
      if (filtered.length === 1) {
        relation.targetRef = filtered[0];
        notes.push(`${refs[i]}의 ${relation.type} 대상을 ${filtered[0]}(으)로 자동 지정했습니다.`);
      } else if (filtered.length > 1 && !ambiguityReported) {
        ambiguityReported = true;
        clarifications.push(
          `기준이 되는 도형이 여러 개입니다. ${obj.label ?? obj.shape}의 ${relation.type} 관계에 사용할 도형을 지정해 주세요.`
        );
      }
    }
  }

  // 4) Reference integrity: every explicit target must exist.
  for (let i = 0; i < objects.length; i++) {
    const relations = relationsByRef.get(refs[i]) ?? [];
    for (const relation of relations) {
      if (!relation.targetRef) continue;
      if (!byRef.has(relation.targetRef)) {
        throw new AppError(
          'DANGLING_REF',
          `도형 참조가 존재하지 않습니다: ${refs[i]} → ${relation.targetRef}`,
          422,
          { subject: refs[i], targetRef: relation.targetRef }
        );
      }
      if (relation.targetRef === refs[i]) {
        throw new AppError(
          'SELF_REFERENCE',
          `도형이 자기 자신을 참조합니다: ${refs[i]}`,
          422,
          { subject: refs[i] }
        );
      }
    }
  }

  // 5) Deterministic impossibility checks.
  const impossible = detectImpossibleConstraints(objects, refs, byRef, relationsByRef);
  const uniqueClarifications = [...new Set([...clarifications, ...impossible])];

  // 6) Topological order (bases first).
  const dependencies = new Map<string, string[]>();
  for (let i = 0; i < objects.length; i++) {
    const ref = refs[i];
    const deps = (relationsByRef.get(ref) ?? [])
      .map((relation) => relation.targetRef)
      .filter((value): value is string => Boolean(value));
    dependencies.set(ref, deps);
  }
  const orderedRefs = topoSortRefs(refs, dependencies);

  // 7) Build the renderable spec.
  const orderedObjects: GeometryObject[] = [];
  for (const ref of orderedRefs) {
    const source = byRef.get(ref);
    if (!source) continue;
    const relations = relationsByRef.get(ref) ?? [];
    const primary = relations[0];

    const output: Record<string, unknown> = { ...source };
    delete output.ref;
    delete output.relations;
    output.id = ref;
    if (primary) {
      output.relation = primary.type;
      if (primary.targetRef) output.target = primary.targetRef;
    }
    orderedObjects.push(output as unknown as GeometryObject);
  }

  if (orderedObjects.length === 0) {
    throw new AppError('NO_VALID_SHAPES_PARSED', '도형을 찾지 못했습니다.', 422);
  }

  const spec = clampDiagramSpec({
    type: 'geometry',
    title: readString(intent.title) ?? '생성된 수학 도형',
    summary: readString(intent.summary),
    showGrid: typeof intent.showGrid === 'boolean' ? intent.showGrid : undefined,
    showAxes: typeof intent.showAxes === 'boolean' ? intent.showAxes : undefined,
    objects: orderedObjects,
  });

  return { spec, clarifications: uniqueClarifications, notes };
}
