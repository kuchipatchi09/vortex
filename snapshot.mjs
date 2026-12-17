import { coords, url } from "./src/query.js";
import fs from "node:fs";
const res = await fetch(url);
if (!res.ok) throw Error(await res.text());
const rows = await res.json();
if (
  rows.length !== coords.length ||
  !rows.some((r) => r.hourly.ocean_current_velocity.some(Number.isFinite))
)
  throw Error("Invalid response");
fs.writeFileSync(
  "public/data/current.json",
  JSON.stringify({ saved: Date.now(), rows }),
);
for (const k of ["latitude", "longitude"])
  console.log([...new Set(rows.map((r) => r[k]))]);
