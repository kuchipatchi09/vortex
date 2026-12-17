import { random } from "../algorithms/qlearning";
import { model } from "../config/experimentConfig";
import { clamp, type P } from "./interpolation";
// Tensor product mass matrix integrates the product of two bilinear fields.
function inner(a: Float64Array, b: Float64Array) {
  let sum = 0;
  for (let i = 0; i < 50; i++) {
    const x = (i >> 1) % 5,
      y = Math.floor(i / 10);
    for (let j = Math.max(0, x - 1); j <= Math.min(4, x + 1); j++)
      for (let k = Math.max(0, y - 1); k <= Math.min(4, y + 1); k++) {
        const wx = x === j ? (x === 0 || x === 4 ? 2 : 4) : 1,
          wy = y === k ? (y === 0 || y === 4 ? 2 : 4) : 1;
        sum += a[i] * b[2 * (k * 5 + j) + (i % 2)] * wx * wy;
      }
  }
  return sum / 576;
}
export function noise(seed: number, [l, b, r, t]: number[]) {
  const rand = random(seed),
    frames: Float64Array[] = [],
    norm: number[] = [],
    dot: number[] = [];
  function append() {
    const last = frames.at(-1),
      a = new Float64Array(50);
    for (let i = 0; i < 50; i += 2) {
      const radius = Math.sqrt(-2 * Math.log(1 - rand())),
        theta = 2 * Math.PI * rand();
      for (let k = 0; k < 2; k++) {
        const z = radius * (k ? Math.sin(theta) : Math.cos(theta));
        a[i + k] = last
          ? model.rho * last[i + k] + Math.sqrt(1 - model.rho ** 2) * z
          : z;
      }
    }
    frames.push(a);
    norm.push(inner(a, a));
    if (last) dot.push(inner(last, a));
  }
  return ([x, y]: P, seconds: number): P => {
    const h = seconds / 3600,
      i = Math.floor(h),
      q = h - i;
    while (frames.length <= i + 1) append();
    const xx = clamp(((x - l) * 4) / (r - l), 0, 4),
      yy = clamp(((y - b) * 4) / (t - b), 0, 4);
    const col = Math.min(3, Math.floor(xx)),
      row = Math.min(3, Math.floor(yy)),
      u = xx - col,
      v = yy - row;
    const factor = Math.sqrt(
      (1 - q) ** 2 * norm[i] + q * q * norm[i + 1] + 2 * q * (1 - q) * dot[i],
    );
    function sample(f: Float64Array, k: number) {
      const a = 2 * (5 * row + col) + k;
      return (
        (1 - v) * ((1 - u) * f[a] + u * f[a + 2]) +
        v * ((1 - u) * f[a + 10] + u * f[a + 12])
      );
    }
    const mix = (k: number) =>
      ((1 - q) * sample(frames[i], k) + q * sample(frames[i + 1], k)) / factor;
    return [mix(0), mix(1)];
  };
}
