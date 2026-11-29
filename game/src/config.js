export const WIDTH = 1280;
export const HEIGHT = 800;
export const STEP = 1 / 120;
export const GRAVITY = 720;
export const FLOOR = 627;
export const CELL = 88;
export const SOLVER_PASSES = 11;
export const TAU = Math.PI * 2;
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const mix = (a, b, t) => a + (b - a) * t;
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const sq = (x, y) => x * x + y * y;
export const angleDelta = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export function rotate(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function unit(x, y) {
  const length = Math.hypot(x, y);
  return length > 1e-8 ? { x: x / length, y: y / length } : { x: 1, y: 0 };
}
