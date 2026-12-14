import { expect, it } from "vitest";
import { alertDebuffs, layout, popupBox, type Box } from "./layout";

function checkBoxes(boxes: Record<string, Box>, parent: Box) {
  const entries = Object.entries(boxes);
  for (const [index, [name, b]] of entries.entries()) {
    expect(b.left, name).toBeGreaterThanOrEqual(parent.left);
    expect(b.top, name).toBeGreaterThanOrEqual(parent.top);
    expect(b.right, name).toBeLessThanOrEqual(parent.right);
    expect(b.bottom, name).toBeLessThanOrEqual(parent.bottom);
    expect(b.right, name).toBeGreaterThan(b.left);
    expect(b.bottom, name).toBeGreaterThan(b.top);
    for (const [other, a] of entries.slice(index + 1)) {
      expect(
        b.right <= a.left || a.right <= b.left || b.bottom <= a.top || a.bottom <= b.top,
        name + " overlaps " + other,
      ).toBe(true);
    }
    if ("cell" in b && "count" in b)
      expect(Number(b.cell) * Number(b.count), name).toBeLessThanOrEqual(b.right - b.left);
  }
}

it("keeps all HUD groups clear of each other and the character, and all cues inside the cluster", () => {
  const { cues, ...groups } = layout;
  checkBoxes(groups, { left: 0, right: 1, top: 0, bottom: 1 });
  checkBoxes(cues, layout.cluster);
});

it("fits the measured cluster and all 19 Fury cues within one percent", () => {
  const { cluster, cues } = layout;
  for (const [actual, expected] of [
    [cluster.left, 0.435],
    [cluster.right, 0.602],
    [cluster.top, 0.568],
    [cluster.bottom, 0.736],
    [cluster.right - cluster.left, 0.167],
    [cluster.bottom - cluster.top, 0.168],
  ])
    expect(Math.abs(actual - expected)).toBeLessThan(expected * 0.01);
  expect(cues.rage).toEqual({ left: 0.435, right: 0.565, top: 0.716, bottom: 0.731 });
  expect(cues.heroic).toEqual({ left: 0.57, right: 0.602, top: 0.664, bottom: 0.715 });
  expect([cues.row1, cues.row2, cues.row3]).toMatchObject([
    { count: 6, cell: 0.011, top: 0.623, bottom: 0.641 },
    { count: 7, cell: 0.014, top: 0.649, bottom: 0.671 },
    { count: 6, cell: 0.02, top: 0.681, bottom: 0.711 },
  ]);
});

it("centres one or both alerts clear of the plate and rising numbers", () => {
  const { cues, ...groups } = layout;
  for (const count of [1, 2]) {
    const popup = popupBox(0, 110, 1, count);
    checkBoxes(
      { ...groups, popup, plateDebuffs: alertDebuffs },
      { left: 0, right: 1, top: 0, bottom: 1 },
    );
    expect((popup.left + popup.right) * 864).toBeCloseTo(864);
    expect((popup.top + popup.bottom) * 558.5).toBeCloseTo(473.52);
    expect(popup.top * 1117).toBeGreaterThan(456);
  }
});
