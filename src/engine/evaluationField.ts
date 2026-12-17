import type { P, Field } from "./interpolation";
import { noise } from "./uncertaintyModel";
export function evaluationField(
  flow: Field,
  hour: number,
  speedRms: number,
  percent: number,
  seed: number,
) {
  const error = noise(seed, flow.bounds),
    scale = (speedRms * percent) / 100;
  return (p: P, elapsed: number): P => {
    const c = flow.at(p, hour);
    if (scale === 0) return c;
    const e = error(p, elapsed);
    return [c[0] + scale * e[0], c[1] + scale * e[1]];
  };
}
