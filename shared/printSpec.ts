/**
 * Print-production constants derived from the math-graphics v2.2 spec.
 *
 * The on-screen preview is a colorful, labelled teaching diagram. The print
 * export follows the HWP workflow: millimetre artboards, fixed point-based
 * stroke widths, no visible text, Arrow 3 heads and a 600 ppi transparent PNG.
 */

export const PT_MM = 25.4 / 72;

/** Axes, dashed guides and right-angle marks: 0.4 pt. */
export const AXIS_STROKE_MM = 0.4 * PT_MM;
/** Curves, shape outlines and boundary lines: 0.8 pt. */
export const CURVE_STROKE_MM = 0.8 * PT_MM;
/** Open-point outline: 0.5 pt. */
export const POINT_STROKE_MM = 0.5 * PT_MM;
/** Dash and gap: 2 pt each. */
export const DASH_MM = 2 * PT_MM;
/** Additional artboard margin on all four sides: 0.4 pt. */
export const MARGIN_MM = 0.4 * PT_MM;
/** Required point diameter. */
export const POINT_DIAMETER_MM = 1.25;
/** Right-angle mark arm length. */
export const RIGHT_ANGLE_ARM_MM = 2;
/** Shading fill from the spec. */
export const SHADE_FILL = '#E6E6E6';
export const INK_COLOR = '#000000';

/** Arrow 3, 0.4 pt axis size, tip at (0, 0), default direction +x. */
export const ARROW3_PATH =
  'M -1.403670 0.000000 L -1.712901 -0.508428 L -1.695537 -0.519934 ' +
  'L -0.866510 -0.190651 C -0.577667 -0.127124 -0.288840 -0.063596 0.000000 0.000000 ' +
  'C -0.288840 0.063528 -0.577667 0.127055 -0.866510 0.190652 L -1.695537 0.519934 ' +
  'L -1.712901 0.511252 Z';
export const ARROW3_VIEWBOX = '-1.712901 -0.519934 1.712901 1.039868';
export const ARROW3_LENGTH_MM = 1.712901;
export const ARROW3_HEIGHT_MM = 1.039868;

export type PrintTargetMm = 80 | 64;

export function isPrintTargetMm(value: number): value is PrintTargetMm {
  return value === 80 || value === 64;
}

/** Physical millimetres to SVG user units. */
export function mmToUser(mm: number, mmPerUser: number): number {
  return mmPerUser > 0 ? mm / mmPerUser : mm;
}

/** SVG user units to physical millimetres. */
export function userToMm(user: number, mmPerUser: number): number {
  return user * mmPerUser;
}

/** 600 ppi pixel dimensions, rounded half-up as required by the spec. */
export function computePngSize(
  widthMm: number,
  heightMm: number,
  ppi = 600
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.floor((widthMm / 25.4) * ppi + 0.5)),
    height: Math.max(1, Math.floor((heightMm / 25.4) * ppi + 0.5)),
  };
}

export interface Artboard {
  x: number;
  y: number;
  width: number;
  height: number;
  widthMm: number;
  heightMm: number;
  marginUser: number;
}

export function computeArtboard(
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  mmPerUser: number,
  marginMm = MARGIN_MM
): Artboard {
  const marginUser = mmToUser(marginMm, mmPerUser);
  const x = bounds.minX - marginUser;
  const y = bounds.minY - marginUser;
  const width = Math.max(1e-6, bounds.maxX - bounds.minX + marginUser * 2);
  const height = Math.max(1e-6, bounds.maxY - bounds.minY + marginUser * 2);
  return {
    x,
    y,
    width,
    height,
    widthMm: userToMm(width, mmPerUser),
    heightMm: userToMm(height, mmPerUser),
    marginUser,
  };
}

export function formatMm(value: number): string {
  return `${value.toFixed(3)}mm`;
}

export function formatCoord(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}
