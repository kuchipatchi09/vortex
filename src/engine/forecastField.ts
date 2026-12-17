import { field, type Field } from "./interpolation";
export { field as forecastField };
export function rms({ bounds: [l, b, r, t], at }: Field, hour: number) {
  let sum = 0;
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 40; j++) {
      const [u, v] = at(
        [l + ((r - l) * (i + 0.5)) / 40, b + ((t - b) * (j + 0.5)) / 40],
        hour,
      );
      sum += u * u + v * v;
    }
  return Math.sqrt(sum / 1600);
}
