import { z } from 'zod';
import type { DiagramSpec, GeometryObject, ShapeType } from '../shared/schema.ts';

export const MAX_PROMPT_LENGTH = 600;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export const SHAPE_TYPES = [
  'point',
  'line',
  'segment',
  'circle',
  'triangle',
  'equilateral_triangle',
  'square',
  'rectangle',
  'arc',
  'sector',
  'polygon',
  'chord',
  'tangent',
  'vector',
  'function_graph',
  'coordinate_plane',
] as const;

export const GEOMETRY_RELATIONS = [
  'inside',
  'outside',
  'inscribed',
  'circumscribed',
  'tangent',
  'parallel',
  'perpendicular',
] as const;

const shapeEnum = z.enum(SHAPE_TYPES);
const relationEnum = z.enum(GEOMETRY_RELATIONS);

const SHAPE_SYNONYMS: Record<string, (typeof SHAPE_TYPES)[number]> = {
  regular_polygon: 'polygon',
  'regular polygon': 'polygon',
  right_triangle: 'triangle',
  'right triangle': 'triangle',
  isosceles_triangle: 'triangle',
  scalene_triangle: 'triangle',
  equilateral: 'equilateral_triangle',
  line_segment: 'segment',
  'line segment': 'segment',
  function: 'function_graph',
  function_plot: 'function_graph',
  function_graph_plot: 'function_graph',
  graph: 'function_graph',
  coordinate: 'coordinate_plane',
  coordinate_system: 'coordinate_plane',
  axes: 'coordinate_plane',
};

const RELATION_SYNONYMS: Record<string, (typeof GEOMETRY_RELATIONS)[number]> = {
  inscribed: 'inscribed',
  inscribed_in: 'inscribed',
  'inscribed-in': 'inscribed',
  circumscribed: 'circumscribed',
  circumscribed_around: 'circumscribed',
  'circumscribed-around': 'circumscribed',
  tangent: 'tangent',
  tangent_to: 'tangent',
  inside: 'inside',
  inside_of: 'inside',
  outside: 'outside',
  outside_of: 'outside',
  parallel: 'parallel',
  parallel_to: 'parallel',
  perpendicular: 'perpendicular',
  perpendicular_to: 'perpendicular',
  perp: 'perpendicular',
};

export function normalizeShapeType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  return SHAPE_SYNONYMS[key] ?? key;
}

export function normalizeRelationType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  return RELATION_SYNONYMS[key] ?? key;
}

const shapeSchema = z.preprocess(normalizeShapeType, shapeEnum);
const relationTypeSchema = z.preprocess(normalizeRelationType, relationEnum);

const finiteNumber = z.number().finite();
const optionalNumber = finiteNumber.optional().catch(undefined);

const coordinate = z.tuple([finiteNumber, finiteNumber]);
const optionalCoordinate = coordinate.optional().catch(undefined);
const optionalPoints = z.array(coordinate).max(64).optional().catch(undefined);

/** Rough decoded byte length of a base64 payload. */
export function estimatedBase64Bytes(value: string): number {
  const comma = value.indexOf(',');
  const payload = comma >= 0 ? value.slice(comma + 1) : value;
  const normalized = payload.replace(/\s/g, '');
  return Math.floor((normalized.length * 3) / 4);
}

const imageStringSchema = z
  .string()
  .min(1)
  .max(8_000_000, { message: 'IMAGE_TOO_LARGE' })
  .refine(
    (value) =>
      /^data:image\/(png|jpe?g|webp);base64,/i.test(value) ||
      /^[A-Za-z0-9+/=\r\n]+$/.test(value),
    { message: 'INVALID_IMAGE' }
  )
  .refine((value) => estimatedBase64Bytes(value) <= MAX_IMAGE_BYTES, {
    message: 'IMAGE_TOO_LARGE',
  });

export const renderOptionsSchema = z
  .object({
    width: finiteNumber.min(100).max(4000).optional(),
    height: finiteNumber.min(100).max(4000).optional(),
    showGrid: z.boolean().optional(),
    showAxes: z.boolean().optional(),
    showLabels: z.boolean().optional(),
    showMeasurements: z.boolean().optional(),
    background: z.enum(['white', 'transparent', 'blueprint']).optional(),
  })
  .strip();

export const sketchHintsSchema = z
  .object({
    candidates: z
      .array(
        z
          .object({
            shape: shapeSchema,
            confidence: z.number().min(0).max(1).optional(),
            centerRel: coordinate.optional(),
            rRel: z.number().min(0).max(1).optional(),
            verticesRel: z.array(coordinate).max(12).optional(),
          })
          .loose()
      )
      .max(20)
      .optional(),
  })
  .loose();

export const generateRequestSchema = z
  .object({
    prompt: z
      .string()
      .trim()
      .max(MAX_PROMPT_LENGTH, { message: 'PROMPT_TOO_LONG' })
      .optional()
      .default(''),
    image: imageStringSchema.optional(),
    options: renderOptionsSchema.optional(),
    hints: sketchHintsSchema.optional(),
    priorSpec: z.unknown().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.prompt.length === 0 && !value.image) {
      ctx.addIssue({
        code: 'custom',
        message: 'EMPTY_INPUT',
        path: ['prompt'],
      });
    }
  });

export type GenerateRequest = z.infer<typeof generateRequestSchema>;
export type SketchHints = z.infer<typeof sketchHintsSchema>;

const intentRelationSchema = z.object({
  type: relationTypeSchema,
  targetRef: z.string().min(1).optional(),
});

const numericShapeFields = {
  x: optionalNumber,
  y: optionalNumber,
  radius: optionalNumber,
  side: optionalNumber,
  width: optionalNumber,
  height: optionalNumber,
  length: optionalNumber,
  angle: optionalNumber,
  sidesCount: optionalNumber,
  sides: z
    .union([finiteNumber, z.array(finiteNumber)])
    .optional()
    .catch(undefined),
  base: optionalNumber,
  dx: optionalNumber,
  dy: optionalNumber,
  rotation: optionalNumber,
  startAngle: optionalNumber,
  endAngle: optionalNumber,
  center: optionalCoordinate,
  points: optionalPoints,
  from: optionalCoordinate,
  to: optionalCoordinate,
  domain: optionalCoordinate,
  xRange: optionalCoordinate,
  yRange: optionalCoordinate,
};

/**
 * Loose schema for a single AI-produced shape. Unknown shape-specific fields
 * are preserved (`.loose()`) so the renderer can consume them, while the
 * well-known fields are type-checked.
 */
export const intentObjectSchema = z
  .object({
    ref: z.string().min(1).optional(),
    id: z.string().min(1).optional(),
    shape: shapeSchema,
    label: z.string().max(40).optional(),
    relation: relationTypeSchema.optional(),
    target: z.string().min(1).optional(),
    relations: z.array(intentRelationSchema).max(8).optional(),
    inscribed_in: z.string().optional(),
    circumscribed_around: z.string().optional(),
    circleId: z.string().optional(),
    color: z.string().optional(),
    ...numericShapeFields,
  })
  .loose();

export const geometryIntentSchema = z
  .object({
    type: z.literal('geometry').optional(),
    title: z.string().max(200).optional(),
    summary: z.string().max(1000).optional(),
    showGrid: z.boolean().optional(),
    showAxes: z.boolean().optional(),
    objects: z.array(intentObjectSchema).min(1).max(60),
    clarifications: z.array(z.string().max(300)).max(5).optional(),
  })
  .loose();

export type GeometryIntentInput = z.infer<typeof geometryIntentSchema>;
export type IntentObjectInput = z.infer<typeof intentObjectSchema>;

/**
 * Final safety net: validate the normalized DiagramSpec before rendering.
 * Runtime validation protects the engine from malformed AI output that slipped
 * past schema enforcement.
 */
export const geometryObjectSchema = z
  .object({
    id: z.string().optional(),
    shape: shapeSchema,
    label: z.string().optional(),
    ...numericShapeFields,
  })
  .loose();

export const diagramSpecSchema = z
  .object({
    type: z.literal('geometry'),
    title: z.string().max(200).optional(),
    summary: z.string().max(1000).optional(),
    showGrid: z.boolean().optional(),
    showAxes: z.boolean().optional(),
    objects: z.array(geometryObjectSchema).min(1).max(60),
  })
  .loose();

const COORD_LIMIT = 100_000;
const SIZE_LIMIT = 100_000;
const MAX_ANGLE = 3600;
const SIZE_FIELDS = new Set([
  'radius',
  'side',
  'width',
  'height',
  'length',
  'base',
  'sidesCount',
  'rotation',
]);
const ANGLE_FIELDS = new Set(['angle', 'startAngle', 'endAngle']);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampTuple(value: unknown, min: number, max: number): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) =>
    typeof entry === 'number' && Number.isFinite(entry)
      ? clamp(entry, min, max)
      : entry
  );
}

/**
 * Bound every numeric coordinate/size so a malformed (or malicious) spec can
 * never produce absurd geometry or catastrophic SVG output.
 */
export function clampDiagramSpec(spec: DiagramSpec): DiagramSpec {
  const objects = spec.objects.map((obj) => {
    const out: Record<string, unknown> = { ...obj };
    for (const [key, raw] of Object.entries(out)) {
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (SIZE_FIELDS.has(key)) {
          out[key] = clamp(raw, key === 'sidesCount' ? 3 : 0, SIZE_LIMIT);
        } else if (ANGLE_FIELDS.has(key)) {
          out[key] = clamp(raw, -MAX_ANGLE, MAX_ANGLE);
        } else if (key === 'x' || key === 'y' || key === 'dx' || key === 'dy') {
          out[key] = clamp(raw, -COORD_LIMIT, COORD_LIMIT);
        }
      } else if (key === 'center' || key === 'from' || key === 'to' || key === 'domain') {
        out[key] = clampTuple(raw, -COORD_LIMIT, COORD_LIMIT);
      } else if (key === 'xRange' || key === 'yRange') {
        out[key] = clampTuple(raw, -COORD_LIMIT, COORD_LIMIT);
      } else if (key === 'points') {
        out[key] = Array.isArray(raw)
          ? raw.map((point) => clampTuple(point, -COORD_LIMIT, COORD_LIMIT))
          : raw;
      } else if (key === 'sides' && Array.isArray(raw)) {
        out[key] = raw.map((entry) =>
          typeof entry === 'number' && Number.isFinite(entry)
            ? clamp(entry, 0, SIZE_LIMIT)
            : entry
        );
      }
    }
    return out as unknown as GeometryObject;
  });

  return { ...spec, objects };
}

export interface ValidationIssue {
  code: string;
  message: string;
  path: string;
}

export function formatValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    code:
      typeof issue.message === 'string' && issue.message === issue.message.toUpperCase()
        ? issue.message
        : 'INVALID_INPUT',
    message: issue.message,
    path: issue.path.join('.'),
  }));
}

export function isValidShape(value: unknown): value is ShapeType {
  return typeof value === 'string' && (SHAPE_TYPES as readonly string[]).includes(value);
}
