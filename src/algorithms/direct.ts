import { vesselSpeed } from "../engine/propulsionModel";
import {
  initial,
  step,
  arrived,
  type Env,
  type Route,
} from "../engine/physics";
export function direct(env: Env): Route {
  let p = env.start,
    elapsed = 0;
  const path = [initial(p)];
  while (!arrived(p, env.end) && path.length <= 300) {
    const s = step(env, p, env.end, vesselSpeed(env.speedKnots), true, elapsed);
    if (!s) break;
    elapsed += s.t;
    path.push(s);
    p = s.p;
  }
  return { path, ok: arrived(p, env.end) };
}
