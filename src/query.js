export const areas = [
  {
    id: "haenam",
    name: "해남–제주",
    west: 125.9,
    east: 126.8,
    south: 33.4,
    north: 34.8,
    places: [
      ["우수영항 외해", 126.345, 34.57],
      ["제주항 외해", 126.546, 33.539],
      ["제주 북서 해역", 126.15, 33.65],
      ["제주해협 중부", 126.45, 34.05],
    ],
  },
  {
    id: "mokpo",
    name: "목포–제주",
    west: 125.7,
    east: 126.8,
    south: 33.4,
    north: 34.9,
    places: [
      ["목포 남서 외해", 126.05, 34.65],
      ["제주항 외해", 126.546, 33.539],
      ["흑산도 동쪽 외해", 125.8, 34.6],
      ["제주 북서 외해", 126.15, 33.65],
    ],
  },
  {
    id: "wando",
    name: "완도–제주",
    west: 126.3,
    east: 127.3,
    south: 33.4,
    north: 34.5,
    places: [
      ["완도 남쪽 외해", 126.75, 34.1],
      ["제주항 외해", 126.546, 33.539],
      ["청산도 남쪽 외해", 126.85, 34.05],
      ["제주 북동 외해", 126.85, 33.65],
    ],
  },
  {
    id: "yeosu",
    name: "여수–거문도",
    west: 127.1,
    east: 128.1,
    south: 33.8,
    north: 34.8,
    places: [
      ["여수 남쪽 외해", 127.8, 34.55],
      ["거문도 동쪽 외해", 127.45, 34.02],
      ["나로도 남쪽 외해", 127.5, 34.3],
      ["남해 남쪽 외해", 128, 34.4],
    ],
  },
  {
    id: "busan",
    name: "부산–대마도",
    west: 128.7,
    east: 130,
    south: 34,
    north: 35.3,
    places: [
      ["부산항 남쪽 외해", 129.12, 35.02],
      ["대마도 북동 외해", 129.55, 34.7],
      ["대한해협 중부", 129, 34.65],
      ["대마도 동쪽 외해", 129.55, 34.3],
    ],
  },
  {
    id: "east",
    name: "포항–울산",
    west: 129.3,
    east: 130.5,
    south: 35.2,
    north: 36.4,
    places: [
      ["포항 동쪽 외해", 129.65, 36.05],
      ["울산 동쪽 외해", 129.55, 35.5],
      ["동해 북부 시험점", 130.15, 36.2],
      ["동해 남부 시험점", 130.15, 35.45],
    ],
  },
];
const selected =
  typeof location !== "undefined"
    ? new URLSearchParams(location.search).get("area")
    : typeof process !== "undefined"
      ? process.env.VORTEX_AREA
      : null;
export const area = areas.find((a) => a.id === selected) ?? areas[0];
export const region = area;
export const coords = Array.from({ length: 150 }, (_, i) => [
  Number(
    (
      region.south +
      (Math.floor(i / 10) * (region.north - region.south)) / 14
    ).toFixed(4),
  ),
  Number(
    (region.west + ((i % 10) * (region.east - region.west)) / 9).toFixed(4),
  ),
]);
export const url =
  "https://marine-api.open-meteo.com/v1/marine?" +
  new URLSearchParams({
    latitude: coords.map((p) => p[0]).join(","),
    longitude: coords.map((p) => p[1]).join(","),
    hourly: "ocean_current_velocity,ocean_current_direction",
    wind_speed_unit: "ms",
    timezone: "Asia/Seoul",
    forecast_days: "5",
    cell_selection: "nearest",
  });
