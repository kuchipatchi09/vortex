export const mean = (a: number[]) =>
  a.length ? a.reduce((v, n) => v + n, 0) / a.length : NaN;
export function sd(a: number[]) {
  const m = mean(a);
  return a.length > 1
    ? Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1))
    : NaN;
}
export function wilson(p: number, n: number) {
  const z = 1.959964,
    d = 1 + (z * z) / n,
    m = (p + (z * z) / (2 * n)) / d,
    e = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / d;
  return [Math.max(0, m - e), Math.min(1, m + e)];
}
export function margin(a: number[]) {
  const df = a.length - 1;
  const t =
    [
      NaN,
      12.706,
      4.303,
      3.182,
      2.776,
      2.571,
      2.447,
      2.365,
      2.306,
      2.262,
      2.228,
    ][df] ?? 1.96 + 2.372 / df + 2.823 / df ** 2 + 2.556 / df ** 3;
  return (t * sd(a)) / Math.sqrt(a.length);
}
