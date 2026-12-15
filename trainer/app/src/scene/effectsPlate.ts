import { MathUtils, Vector3 } from "three";
import type { EffectsSetup, SceneFrame } from "../../../contracts/scene";
import { layout } from "../hud/layout";

const bar = layout.nameplate;
const center = (bar.left + bar.right) / 2;
const half = (bar.right - bar.left) / 2;
const left = center - layout.plateDebuffs.left;
const edge = 0.008;
const hidden = { x: center, y: bar.bottom, crestY: bar.bottom, visible: false };

const projections = new WeakMap<SceneFrame, Readonly<typeof hidden>>();

export function projectedPlate(setup: EffectsSetup, frame?: SceneFrame) {
  if (!frame) return project(setup);
  const known = projections.get(frame);
  if (known) return known;
  const plate = project(setup);
  projections.set(frame, plate);
  return plate;
}

function project({ target, camera }: EffectsSetup) {
  const { root, anchors } = target;
  if (root?.visible === false || !anchors.nameplate) return hidden;
  const pin = anchors.nameplate.getWorldPosition(new Vector3());
  const offset = new Vector3();
  const horns = root && pin.y - root.getWorldPosition(offset).y > 4;
  if (horns) offset.subVectors(pin, offset).setY(0);
  pin.project(camera);
  if (!Number.isFinite(pin.x) || Math.abs(pin.z) > 1 || Math.abs(pin.x) > 1) return hidden;
  const horn = (side: number) =>
    root.localToWorld(new Vector3(side * 1.151, 3.54, -0.245)).add(offset).project(camera).y;
  const crestY = (1 - (horns ? Math.max(horn(-1), horn(1)) : pin.y)) / 2;
  if (!(crestY >= 0 && crestY <= 1)) return hidden;
  const x = MathUtils.clamp((1 + pin.x) / 2, left + edge, 1 - half - edge);
  const intersects = (bounds: typeof bar) =>
    x - left <= bounds.right + edge && x + half >= bounds.left - edge;
  const top = intersects(layout.buffs) ? 0.115 : 0.084;
  const bottom = intersects(layout.cluster) ? layout.cluster.top - edge : 0.708;
  const y = MathUtils.clamp(crestY - 0.003, top, bottom);
  return { x, y, crestY, visible: true };
}

export function plateAnchor(setup: EffectsSetup) {
  const doc = setup.container.ownerDocument;
  const plates = doc?.getElementsByClassName("nameplate");
  const racks = doc?.getElementsByClassName("plateDebuffs");
  const prompts = doc?.getElementsByClassName("windows");
  let plate: HTMLElement | undefined;
  let rack: HTMLElement | undefined;
  let prompt: HTMLElement | undefined;
  let last: Readonly<typeof hidden> | undefined;
  let pending: MutationObserver | undefined;

  function paint(projection: Readonly<typeof hidden>) {
    const { x, y, crestY, visible } = projection;
    const title = plates[0] as HTMLElement | undefined;
    const effects = racks[0] as HTMLElement | undefined;
    const alerts = prompts[0] as HTMLElement | undefined;
    const mounted = title !== plate || effects !== rack;
    const popup = alerts !== prompt;
    const movedX = !last || Math.round(last.x * 1e5) !== Math.round(x * 1e5);
    const movedY = !last || Math.round(last.y * 1e5) !== Math.round(y * 1e5);
    const movedCrest = !last || Math.round(last.crestY * 1e5) !== Math.round(crestY * 1e5);
    if (!mounted && !popup && !movedX && !movedY && !movedCrest && last?.visible === visible) return;
    plate = title;
    rack = effects;
    prompt = alerts;
    if (mounted || visible !== last?.visible) {
      if (plate) plate.style.visibility = visible ? "" : "hidden";
      if (rack) rack.style.visibility = visible ? "" : "hidden";
    }
    if (visible && (mounted || movedX || movedY || !last?.visible)) {
      const dx = ((x - center) * 100).toFixed(3);
      const dy = ((y - bar.bottom) * 100).toFixed(3);
      const shift = dx + "vw " + dy + "vh";
      if (plate) plate.style.translate = shift;
      if (rack) rack.style.translate = shift;
    }
    if (prompt) {
      const { style } = prompt;
      if (popup || visible !== last?.visible) style.setProperty("--plate-visible", String(+visible));
      if (popup || movedX) style.setProperty("--plate-x", x.toFixed(5));
      if (popup || movedY) style.setProperty("--plate-y", y.toFixed(5));
      if (popup || movedCrest) style.setProperty("--crest-y", crestY.toFixed(5));
    }
    last = projection;
  }

  return (enabled: boolean, frame?: SceneFrame) => {
    if (!doc) return;
    if (!enabled) {
      pending?.disconnect();
      for (const node of [plate, rack]) {
        if (!node) continue;
        node.style.visibility = "";
        node.style.translate = "";
      }
      if (prompt)
        for (const name of ["--plate-visible", "--plate-x", "--plate-y", "--crest-y"])
          prompt.style.removeProperty(name);
      plate = rack = prompt = pending = last = undefined;
      return;
    }
    paint(projectedPlate(setup, frame));
    if (!plate && !pending) {
      const host = doc.getElementById("root");
      if (!host) return;
      pending = new MutationObserver(() => {
        if (!last || !plates[0]) return;
        pending?.disconnect();
        pending = undefined;
        paint(last);
      });
      pending.observe(host, { childList: true, subtree: true });
    }
  };
}
