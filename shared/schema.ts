export type ShapeType =
  | 'point'
  | 'line'
  | 'segment'
  | 'circle'
  | 'triangle'
  | 'equilateral_triangle'
  | 'square'
  | 'rectangle'
  | 'arc'
  | 'sector'
  | 'polygon'
  | 'chord'
  | 'tangent'
  | 'vector'
  | 'function_graph'
  | 'coordinate_plane';

export type GeometryRelation =
  | 'inside'
  | 'outside'
  | 'inscribed'
  | 'circumscribed'
  | 'tangent'
  | 'parallel'
  | 'perpendicular';

export type ColorToken =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'slate';

export interface BaseShapeObject {
  id?: string;
  shape: ShapeType;
  label?: string;
  x?: number;
  y?: number;
  color?: ColorToken;
  dashed?: boolean;
  fill?: boolean;
  relation?: GeometryRelation;
  target?: string;
}

export interface PointObject extends BaseShapeObject {
  shape: 'point';
  x?: number;
  y?: number;
}

export interface LineObject extends BaseShapeObject {
  shape: 'line' | 'segment';
  from?: [number, number];
  to?: [number, number];
  points?: [[number, number], [number, number]];
  length?: number;
  angle?: number; // degrees
  endpoints?: [string, string];
  showLength?: boolean;
}

export interface CircleObject extends BaseShapeObject {
  shape: 'circle';
  center?: [number, number];
  radius?: number;
  showRadius?: boolean;
  radiusLabel?: string;
  inscribed_in?: string;
  circumscribed_around?: string;
}

export interface TriangleObject extends BaseShapeObject {
  shape: 'triangle';
  vertices?: string[];
  points?: [number, number][];
  sides?: [number, number, number];
  base?: number;
  height?: number;
  rightAngle?: boolean;
  inscribed_in?: string;
  circumscribed_around?: string;
  showAngles?: boolean;
}

export interface EquilateralTriangleObject extends BaseShapeObject {
  shape: 'equilateral_triangle';
  side?: number;
  radius?: number;
  center?: [number, number];
  inscribed_in?: string;
  circumscribed_around?: string;
  vertices?: string[];
  rotation?: number; // degrees
}

export interface SquareObject extends BaseShapeObject {
  shape: 'square';
  side?: number;
  center?: [number, number];
  vertices?: string[];
  diagonals?: boolean;
  inscribed_in?: string;
  circumscribed_around?: string;
  rotation?: number;
}

export interface RectangleObject extends BaseShapeObject {
  shape: 'rectangle';
  width?: number;
  height?: number;
  center?: [number, number];
  vertices?: string[];
  diagonals?: boolean;
  inscribed_in?: string;
}

export interface ArcObject extends BaseShapeObject {
  shape: 'arc';
  center?: [number, number];
  radius?: number;
  startAngle?: number; // degrees
  endAngle?: number; // degrees
}

export interface SectorObject extends BaseShapeObject {
  shape: 'sector';
  center?: [number, number];
  radius?: number;
  startAngle?: number; // degrees
  endAngle?: number; // degrees
  showAngle?: boolean;
}

export interface PolygonObject extends BaseShapeObject {
  shape: 'polygon';
  sidesCount?: number;
  sides?: number;
  radius?: number;
  sideLength?: number;
  center?: [number, number];
  vertices?: string[];
  points?: [number, number][];
  inscribed_in?: string;
  circumscribed_around?: string;
  rotation?: number;
}

export interface ChordObject extends BaseShapeObject {
  shape: 'chord';
  circleId?: string;
  center?: [number, number];
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  endpoints?: [string, string];
}

export interface TangentObject extends BaseShapeObject {
  shape: 'tangent';
  circleId?: string;
  center?: [number, number];
  radius?: number;
  angle?: number; // angle on circle where tangent touches (degrees)
  length?: number;
  pointLabel?: string;
}

export interface VectorObject extends BaseShapeObject {
  shape: 'vector';
  from?: [number, number];
  to?: [number, number];
  dx?: number;
  dy?: number;
}

export interface FunctionGraphObject extends BaseShapeObject {
  shape: 'function_graph';
  expression: string; // e.g. "x^2", "sin(x)", "2*x + 1"
  domain?: [number, number];
}

export interface CoordinatePlaneObject extends BaseShapeObject {
  shape: 'coordinate_plane';
  xRange?: [number, number];
  yRange?: [number, number];
}

export type GeometryObject =
  | PointObject
  | LineObject
  | CircleObject
  | TriangleObject
  | EquilateralTriangleObject
  | SquareObject
  | RectangleObject
  | ArcObject
  | SectorObject
  | PolygonObject
  | ChordObject
  | TangentObject
  | VectorObject
  | FunctionGraphObject
  | CoordinatePlaneObject;

export interface DiagramSpec {
  type: 'geometry';
  title?: string;
  summary?: string;
  showGrid?: boolean;
  showAxes?: boolean;
  objects: GeometryObject[];
}

export interface RenderOptions {
  width?: number;
  height?: number;
  showGrid?: boolean;
  showAxes?: boolean;
  showLabels?: boolean;
  showMeasurements?: boolean;
  background?: 'white' | 'transparent' | 'blueprint';
}

export interface ComputedShapeMetric {
  id: string;
  shape: ShapeType;
  label: string;
  details: string;
}

export interface ResolvedShapeSnapshot {
  id: string;
  shape: ShapeType;
  center: [number, number];
  approxRadius: number;
  vertices?: [number, number][];
  lineEndpoints?: [[number, number], [number, number]];
}

export interface ResolvedRelationSnapshot {
  subjectId: string;
  type: GeometryRelation;
  targetId?: string;
}

export interface RenderDiagnostics {
  shapes: ResolvedShapeSnapshot[];
  relations: ResolvedRelationSnapshot[];
}

export interface RenderedDiagram {
  svg: string;
  viewBox: string;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  metrics: ComputedShapeMetric[];
  /** Resolved geometry used for invariant checking (additive, optional). */
  diagnostics?: RenderDiagnostics;
}
