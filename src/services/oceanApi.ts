import { coords, region, url, area } from "../query.js";
export type Snapshot = {
  saved: number;
  rows: {
    latitude: number;
    longitude: number;
    hourly_units: { ocean_current_velocity: string };
    hourly: {
      time: string[];
      ocean_current_velocity: number[];
      ocean_current_direction: number[];
    };
  }[];
};
function valid(s: Snapshot) {
  return (
    s?.rows?.length === coords.length &&
    s.rows.every(
      (r) =>
        r.latitude >= region.south - 0.2 &&
        r.latitude <= region.north + 0.2 &&
        r.longitude >= region.west - 0.2 &&
        r.longitude <= region.east + 0.2 &&
        r.hourly_units?.ocean_current_velocity === "m/s" &&
        r.hourly?.time?.length >= 120,
    ) &&
    s.rows.some((r) => r.hourly.ocean_current_velocity.some(Number.isFinite))
  );
}
export async function ocean(show: (s: Snapshot, label: string) => void) {
  let cache: Snapshot | undefined;
  try {
    const s = JSON.parse(localStorage["vortexArea_" + area.id]);
    if (valid(s)) cache = s;
  } catch {}
  if (cache && Date.now() - cache.saved < 3600000) {
    show(cache, "로컬 캐시");
    return;
  }
  let live = false;
  const backup = fetch("./data/regions/" + area.id + ".json")
    .then((r) => r.json())
    .then((s) => {
      if (valid(s) && (!cache || cache.saved < s.saved)) cache = s;
    })
    .catch(() => {})
    .then(() => {
      if (!live && cache) show(cache, "저장 예보");
    });
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const s = { saved: Date.now(), rows: await r.json() };
    if (!valid(s)) throw Error();
    live = true;
    try {
      localStorage.vortexHaenam = JSON.stringify(s);
    } catch {}
    show(s, "실시간 예보");
  } catch {
    await backup;
    if (!cache) throw Error();
  }
}
