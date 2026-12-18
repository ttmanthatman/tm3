import type { ThemeDTO } from "@shared/types";

export type WinterOrientation = "landscape" | "portrait";
export type WinterTowerSymbol = "cross" | "star";
export interface WinterClockFace { x: number; y: number; width: number; height: number; tilt: number }
export interface WinterScene {
  orientation: WinterOrientation;
  symbol: WinterTowerSymbol | null;
  sunlight?: boolean;
  url: string;
  width: number;
  height: number;
  lights: { x: number; y: number; tree: string }[];
  clocks: WinterClockFace[];
  towerTip: null | { x: number; y: number; width: number; height: number };
}

// Coordinates refer to the approved PNG masters, never to a viewport or crop.
// Only existing bulbs are animated; warm lanterns and white string lights stay quiet.
const landscapePineLights = [
  [1274, 40], [1303, 64], [1172, 75], [1470, 125], [1477, 221],
  [1433, 236], [1253, 258], [1371, 260], [1299, 277], [1520, 388],
  [1481, 408], [1324, 417], [1384, 437], [1519, 572], [1458, 574],
  [1438, 606], [1419, 627], [1382, 645], [1366, 648], [1429, 730],
  [1401, 731], [1211, 746], [1241, 746], [1166, 751]
];
const landscapePlaneLights = [
  [260, 20], [559, 27], [37, 35], [444, 48], [265, 57], [603, 54],
  [575, 100], [375, 104], [227, 117], [538, 131], [366, 163],
  [310, 169], [491, 174], [277, 191], [239, 241], [184, 267],
  [118, 583], [214, 609], [191, 625], [145, 635], [254, 641],
  [377, 646], [163, 657], [480, 670], [218, 682], [453, 695],
  [519, 707], [625, 718], [571, 731], [794, 741], [679, 747], [832, 760]
];
const portraitPineLights = [
  [1006, 20], [945, 56], [892, 61], [983, 179], [882, 180],
  [970, 193], [1008, 348], [954, 376], [882, 383], [793, 390],
  [1008, 558], [955, 587], [925, 604], [835, 610], [901, 618],
  [996, 760], [954, 773], [879, 789], [861, 940], [1005, 1017],
  [984, 1030], [853, 1079], [783, 1186], [767, 1195]
];
const portraitPlaneLights = [
  [611, 23], [291, 42], [647, 53], [314, 57], [40, 63], [117, 72],
  [538, 74], [490, 90], [388, 97], [700, 99], [256, 101], [107, 109],
  [343, 129], [314, 151], [25, 170], [286, 171], [427, 199],
  [105, 206], [247, 217], [373, 236], [186, 309], [222, 309],
  [157, 314], [276, 332], [127, 391], [119, 413], [76, 936],
  [151, 972], [86, 985], [159, 988], [122, 1012], [187, 1036],
  [94, 1053], [215, 1072], [238, 1095], [326, 1103], [281, 1130],
  [289, 1158], [372, 1178], [485, 1178], [618, 1196], [551, 1201]
];
const treeLights = (pine: number[][], plane: number[][]) => [
  ...pine.map(([x, y]) => ({ x, y, tree: "pine" })),
  ...plane.map(([x, y]) => ({ x, y, tree: "sycamore" }))
];
const landscapeLights = treeLights(landscapePineLights, landscapePlaneLights);
const portraitLights = treeLights(portraitPineLights, portraitPlaneLights);

// Both panoramic wallpapers open on the tower in a narrow viewport.
type WinterPanorama = Exclude<ThemeDTO["wallpaper"], "shared" | "winter" | undefined>;
type PanoramicWinterScene = WinterScene & { narrowFocus: number };

const sunnyWinterScene: PanoramicWinterScene = {
  orientation: "landscape", symbol: null, towerTip: null, lights: [],
  url: "/images/winter-sunny.webp", width: 1536, height: 1024,
  narrowFocus: .74, sunlight: true,
  clocks: [
    { x: 1162.5, y: 408.5, width: 26, height: 27, tilt: 0 },
    { x: 1233.5, y: 406, width: 27, height: 27, tilt: 0 }
  ]
};

const oldTownWinterScene: PanoramicWinterScene = {
  orientation: "landscape", symbol: null, towerTip: null, lights: [],
  url: "/images/winter-old-town.webp", width: 1536, height: 1024,
  narrowFocus: .23,
  clocks: [
    { x: 328.4, y: 554.5, width: 22, height: 22, tilt: 0 },
    { x: 381, y: 555.8, width: 21, height: 21.5, tilt: 0 }
  ]
};

export const winterPanoramas: Record<WinterPanorama, PanoramicWinterScene> = {
  "sunny-winter": sunnyWinterScene,
  "old-town-winter": oldTownWinterScene
};

export function winterScene(orientation: WinterOrientation, symbol: WinterTowerSymbol): WinterScene {
  const portrait = orientation === "portrait";
  return {
    orientation, symbol,
    // Symbols are separate overlays so switching the finial cannot change the painting.
    url: portrait ? "/images/winter-christmas-park-portrait.webp" : "/images/winter-christmas-park.webp",
    width: portrait ? 1024 : 1536, height: portrait ? 1536 : 1024,
    lights: portrait ? portraitLights : landscapeLights,
    clocks: portrait ? [
      { x: 623.5, y: 1048.5, width: 14, height: 15, tilt: 0 },
      { x: 660.5, y: 1048.5, width: 14, height: 15, tilt: 0 }
    ] : [
      { x: 1009, y: 606.5, width: 15, height: 16, tilt: 0 },
      { x: 1049, y: 606, width: 15, height: 16, tilt: 0 }
    ],
    towerTip: portrait ? { x: 642, y: 988, width: 10, height: 13 }
      : { x: 1028, y: 544, width: 11, height: 14 }
  };
}
