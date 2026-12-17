import { area } from "../query.js";
import { dist, xy, type P } from "../engine/interpolation";
export const defaultRoute: { start: P; end: P } = {
  start: [Number(area.places[0][1]), Number(area.places[0][2])],
  end: [Number(area.places[1][1]), Number(area.places[1][2])],
};
export function endpointName(p: P, kind: "start" | "end") {
  if (dist(p, xy(defaultRoute[kind])) < 10) {
    return String(area.places[kind === "start" ? 0 : 1][0]);
  }
  return kind === "start" ? "출발" : "도착";
}
