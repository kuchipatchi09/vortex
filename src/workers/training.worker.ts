import { model } from "../config/experimentConfig";
import { field } from "../engine/interpolation";
import { graph, train, policy } from "../algorithms/qlearning";
import { astar } from "../algorithms/astar";
import { direct } from "../algorithms/direct";

import type { Snapshot } from "../services/oceanApi";
import type { Config, Env } from "../engine/physics";
self.onmessage = ({
  data,
}: {
  data: { snapshot: Snapshot; config: Config };
}) => {
  const { snapshot, config } = data;
  const env = { ...config, flow: field(snapshot) },
    g = graph(env);
  const plan = astar(
    g,
    Math.max(...snapshot.rows.flatMap((r) => r.hourly.ocean_current_velocity)),
  );
  const baseline = [direct(env), plan(env)];
  postMessage({ baseline });
  const training = train(
    g,
    (progress, evaluation) => postMessage({ progress, evaluation }),
    config.trainingEpisodes ?? model.episodes,
  );
  const routes = [...baseline, policy(g, training.q, env)];
  self.postMessage(
    { routes, ...training },
    { transfer: [training.history.buffer as ArrayBuffer] },
  );
};
