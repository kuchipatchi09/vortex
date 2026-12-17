import { vesselSpeed } from "../engine/propulsionModel";
import {
  step,
  initial,
  arrived,
  type Env,
  type Route,
} from "../engine/physics";
import { dist } from "../engine/interpolation";
import type { Graph } from "./qlearning";
// Every powered leg costs at least 0.55 hours of cost per hour.
// Bilinear interpolation bounds current magnitude by the largest sample.
export function astar(g: Graph, maxCurrent: number) {
  const { nodes, edges, goal, start } = g;
  const cost = nodes.map(() => Infinity),
    prev = nodes.map(() => -1),
    actions: number[] = [];
  const h = nodes.map(
    (p) =>
      (dist(p, nodes[goal]) * 0.55) /
      3600 /
      (vesselSpeed(g.env.speedKnots) + maxCurrent),
  );
  const open = new Set([start]);
  cost[start] = 0;
  while (open.size) {
    let i = -1;
    for (const k of open) if (i < 0 || cost[k] + h[k] < cost[i] + h[i]) i = k;
    if (i === goal) break;
    open.delete(i);
    edges[i].forEach((edge, a) => {
      if (!edge || a === 16) return;
      const j = edge.next,
        c = cost[i] + edge.s.cost;
      if (c < cost[j]) {
        cost[j] = c;
        prev[j] = i;
        actions[j] = a;
        open.add(j);
      }
    });
  }
  const plan: { target: import("../engine/interpolation").P; speed: number }[] =
    [];
  for (let i = goal; prev[i] >= 0; i = prev[i])
    plan.unshift(edges[prev[i]][actions[i]]!);
  if (start === goal)
    plan.push({
      target: g.env.end,
      speed: vesselSpeed(g.env.speedKnots, true),
    });
  return (env: Env): Route => {
    let p = env.start,
      elapsed = 0;
    const path = [initial(p)];
    for (const a of plan) {
      if (arrived(p, env.end)) break;
      const s = step(env, p, a.target, a.speed, false, elapsed);
      if (!s) break;
      elapsed += s.t;
      path.push(s);
      p = s.p;
    }
    return { path, ok: arrived(p, env.end) };
  };
}
