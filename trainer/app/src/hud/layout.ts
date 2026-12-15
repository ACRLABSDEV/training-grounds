import type { CSSProperties } from "react";

export function box(left: number, right: number, top: number, bottom: number) {
  return { left, right, top, bottom };
}

export type Box = ReturnType<typeof box>;

function row(bounds: Box, count: number, cell: number) {
  return { ...bounds, count, cell };
}

function centered(top: number, bottom: number, count: number, cell: number, pitch: number) {
  const radius = (cell + (count - 1) * pitch) / 2;
  return row(box(0.5 - radius, 0.5 + radius, top, bottom), count, cell);
}

export const layout = {
  character: box(0.487, 0.511, 0.475, 0.551),
  cluster: box(0.435, 0.602, 0.568, 0.736),
  cues: {
    reminder: box(0.471, 0.529, 0.568, 0.577),
    shout: box(0.488, 0.512, 0.58, 0.616),
    row1: centered(0.623, 0.641, 6, 0.011, 0.013),
    row2: centered(0.649, 0.671, 7, 0.014, 0.016),
    row3: centered(0.681, 0.711, 6, 0.02, 0.022),
    rage: box(0.435, 0.565, 0.716, 0.731),
    swings: box(0.435, 0.565, 0.731, 0.736),
    heroic: box(0.57, 0.602, 0.664, 0.715),
  },
  buffs: row(box(0.591, 0.854, 0.038, 0.061), 14, 0.016),
  nameplate: box(0.469, 0.568, 0.438, 0.461),
  plateDebuffs: row(box(0.433, 0.504, 0.417, 0.435), 6, 0.011),
  player: box(0.223, 0.328, 0.717, 0.784),
  targetInfo: box(0.673, 0.742, 0.728, 0.769),
  targetFace: box(0.742, 0.777, 0.722, 0.781),
  targetDebuffs: row(box(0.674, 0.721, 0.77, 0.788), 4, 0.011),
  targetOfTarget: box(0.73, 0.791, 0.786, 0.816),
  count: box(0.465, 0.535, 0.245, 0.355),
  log: box(0.009, 0.219, 0.718, 0.824),
  stances: row(box(0.188, 0.238, 0.834, 0.858), 3, 0.016),
  bar5: row(box(0.245, 0.425, 0.829, 0.857), 9, 0.019),
  trinkets: { ...row(box(0.434, 0.487, 0.81, 0.857), 2, 0.019), cellHeight: 0.03 },
  right: row(box(0.189, 0.49, 0.863, 0.897), 12, 0.023),
  bottomLeft: row(box(0.189, 0.49, 0.903, 0.939), 12, 0.023),
  left: row(box(0.503, 0.804, 0.863, 0.897), 12, 0.023),
  bottomRight: row(box(0.503, 0.804, 0.903, 0.939), 12, 0.023),
  progress: box(0.179, 0.816, 0.944, 0.955),
  main: row(box(0.177, 0.478, 0.961, 0.997), 12, 0.023),
  session: box(0.484, 0.641, 0.961, 0.997),
};

export const alertDebuffs = row(box(0.395, 0.466, 0.441, 0.459), 6, 0.011);

export function popupBox(x: number, y: number, scale: number, count: number) {
  const cx = 0.5 + (x * 0.928) / 1728;
  const cy = (575.6 - y * 0.928) / 1117;
  const halfWidth = 0.059 * scale * count;
  return box(cx - halfWidth, cx + halfWidth, cy - 0.013 * scale, cy + 0.013 * scale);
}

const percent = (n: number) => n * 100 + "%";

export function place(b: Box, parent: Box = box(0, 1, 0, 1)): CSSProperties {
  const width = parent.right - parent.left;
  const height = parent.bottom - parent.top;
  return {
    position: "absolute",
    left: percent((b.left - parent.left) / width),
    top: percent((b.top - parent.top) / height),
    width: percent((b.right - b.left) / width),
    height: percent((b.bottom - b.top) / height),
  };
}

export function strip(
  b: ReturnType<typeof row> & { cellHeight?: number },
  parent?: Box,
): CSSProperties {
  return {
    ...place(b, parent),
    display: "grid",
    gridTemplateColumns: `repeat(${b.count}, ${percent(b.cell / (b.right - b.left))})`,
    gridTemplateRows: b.cellHeight ? percent(b.cellHeight / (b.bottom - b.top)) : "100%",
    alignContent: "center",
    justifyContent: b.cellHeight ? "space-evenly" : "space-between",
  };
}
