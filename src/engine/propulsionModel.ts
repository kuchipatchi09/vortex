import { model as m } from "../config/experimentConfig";
export const knotsToMs = (knots: number) => (knots * 1852) / 3600;
export function vesselSpeed(knots: number, eco = false) {
  const speed = Math.max(m.minKnots, Math.min(m.referenceKnots, knots));
  return knotsToMs(speed) * (eco ? m.ecoRatio : 1);
}
export function energy(relative: number, t: number) {
  return (
    (m.referencePower *
      (Math.abs(relative) / knotsToMs(m.referenceKnots)) ** 3 +
      m.base) *
    t
  );
}
