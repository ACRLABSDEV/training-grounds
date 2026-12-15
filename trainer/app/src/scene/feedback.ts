import { Vector3, MathUtils } from "three";
import { create } from "zustand";
import type { EffectsModule, EffectsSetup, SceneFrame } from "../../../contracts/scene";
import { box, layout } from "../hud/layout";
import { playerHealthText } from "./feedbackHealth";
import { fixedSizeLabel, labelText } from "./feedbackLabel";
import { projectedPlate } from "./effectsPlate";
import { combatContacts, combatText, fullBar, type Floater, type TargetSpace } from "./combatText";

export const useTargetHealth = create(() => fullBar);

const descriptions: Record<string, string> = {
  OH: "Off-hand attack",
  WF: "Windfury",
  PROC: "Item effect",
  "+1": "Extra attack",
  BLEED: "Bleeding damage",
  TICK: "Periodic damage",
};

export function targetSpace(
  setup: EffectsSetup,
  snapshot?: SceneFrame["snapshot"],
  frame?: SceneFrame,
): TargetSpace | undefined {
  const { target, camera } = setup;
  if (!target || !camera) return;
  const { numbers, impact_c } = target.anchors;
  const pin = numbers.getWorldPosition(new Vector3()).project(camera);
  const anchor = projectedPlate(setup, frame);
  if (pin.z > 1 || !Number.isFinite(pin.x)) return;
  const point = impact_c.getWorldPosition(new Vector3()).applyMatrix4(camera.matrixWorldInverse);
  const bullseyeRadius = 0.4;
  const depth = Math.max(0.1, -point.z);
  const radius = (bullseyeRadius * camera.projectionMatrix.elements[5]) / depth;
  point.applyMatrix4(camera.projectionMatrix);
  const pad = box(
    (1 + point.x - radius / camera.aspect) * 864,
    (1 + point.x + radius / camera.aspect) * 864,
    (1 - point.y - radius) * 558.5,
    (1 - point.y + radius) * 558.5,
  );
  const plateCenter = (layout.nameplate.left + layout.nameplate.right) / 2;
  const stacks = (actor: "target" | "player", count: number) => {
    const items = snapshot?.actors?.find((a) => a.id === actor)?.auras ??
      (actor === "player" ? snapshot?.auras : snapshot?.targetAuras);
    return Math.max(0, Math.ceil((items?.length ?? 0) / count) - 1);
  };
  const { buffs, plateDebuffs } = layout;
  const effectRows = stacks("target", plateDebuffs.count);
  const buffRows = stacks("player", buffs.count);
  const top = plateDebuffs.top - effectRows * (plateDebuffs.bottom - plateDebuffs.top);
  const plate = anchor.visible
    ? box(
        (anchor.x + plateDebuffs.left - plateCenter) * 1728,
        (anchor.x + layout.nameplate.right - plateCenter) * 1728,
        (anchor.y + top - layout.nameplate.bottom) * 1117,
        anchor.y * 1117,
      )
    : undefined;
  return {
    x: Math.round(MathUtils.clamp((1 + pin.x) * 864, 116, 1612)),
    bottom: plate ? Math.floor(MathUtils.clamp(plate.top - 14, 260, 367)) : 356,
    pad,
    zoom: MathUtils.clamp((17 + 6.25 * camera.matrixWorld.elements[9] - depth) / 8.4, 0, 1),
    plate,
    buffs: buffRows ? box(
      buffs.left * 1728, buffs.right * 1728, buffs.top * 1117,
      (buffs.bottom + buffRows * (buffs.bottom - buffs.top + 0.015)) * 1117,
    ) : undefined,
  };
}

const figures = [
  "M9 0C15 0 18 5.4 18 13S14.6 26 9 26C3 26 0 20.6 0 13S3.4 0 9 0ZM8.6 2.4C5.9 2.4 4.5 6.1 4.5 12.2C4.5 19.7 6 23.6 9.4 23.6C12.1 23.6 13.5 20 13.5 13.8C13.5 6.3 12 2.4 8.6 2.4Z",
  "M2 24Q7.6 23.9 7.6 21V5L2.7 6.3L2.1 4.3L10.8 0H12V21Q12 23.9 17 24V25.6H2Z",
  "M1 6.1Q3.1 0 9.7 0C14.3 0 17.1 2.7 17.1 6.8C17.1 11.8 11.3 16.2 5.4 21.7H13.2Q15.2 21.7 16.4 18.9L18 19.2L16.8 25.6H.8V23.1C7.9 15.7 12.6 11.7 12.6 7.7C12.6 4.6 11.2 3.1 8.4 3.1Q4.9 3.1 2.7 7.1Z",
  "M1.6 5Q4.2 0 10 0C14 0 16.6 2.3 16.6 5.7Q16.6 9.6 11.5 12C15.4 12.4 17.6 14.6 17.6 17.8C17.6 22.5 13.2 26 7.6 26C3.2 26 .6 24.2 .6 22.1C.6 20.1 3.2 19.6 4.7 21.3Q6.4 23.7 8.7 23.7C11.3 23.7 13 21.4 13 18.6C13 14.8 9.4 13.6 4.8 14L4.5 12C9.6 11.4 12.3 9.2 12.3 6.8C12.3 2.3 7.3 1.4 3.1 6.1Z",
  "M10.5 25.6V19.7H0V17L12.2 0H14.6V16.7H18.5V19.7H14.6V25.6ZM3.4 16.7H10.5V6.9Z",
  "M3.4 .5H16.8L15.7 4.4H5.6L4.8 9.6C12.7 8.4 17.5 11.7 17.5 17C17.5 22.3 12.9 26 7.8 26C3 26 .6 24.1 .6 22.4C.6 20.5 3 20.1 4.4 21.5Q6.4 23.7 8.5 23.7C11.1 23.7 13.1 21.6 13.1 18.2C13.1 14.3 9.8 12 1.9 12.8Z",
  "M16.5 1.9C10 3.1 6.2 6.3 5 12C11.4 7.2 17.8 11.4 17.8 17.7C17.8 22.6 14.2 26 9.2 26C3.8 26 .3 21.8 .3 15.6C.3 6.8 7.1 .6 16.1 0ZM4.8 14.5C4.3 20 6.2 23.7 9.6 23.7C12.1 23.7 13.5 21.6 13.5 18.2C13.5 13.5 9.5 11 4.8 14.5Z",
  "M.6 .5H17.9V2.6C13.4 10.5 10.4 17.8 8.9 25.6H4.2C5.7 19.1 9.9 10.8 14 4.4H5Q2.8 4.4 1.9 7.7H.1Z",
  "M5.8 12.5Q.9 9.6 .9 6C.9 2.7 4.5 0 9.2 0C14 0 17 2.5 17 5.9Q17 9.7 12.2 12Q17.9 14.9 17.9 19C17.9 23.2 13.9 26 8.9 26C3.5 26 .1 23.1 .1 19.5Q.1 15.1 5.8 12.5ZM10.1 10.8C15 7.1 13.6 2.2 8.8 2.2C4.2 2.2 2.6 7.8 10.1 10.8ZM7.9 13.9C1.5 18.2 3.9 23.8 9.2 23.8C15 23.8 15.7 17.7 7.9 13.9Z",
  "M1.5 24.1C8.1 22.9 11.9 19.7 13 14C6.6 18.8 .2 14.6 .2 8.3C.2 3.4 3.8 0 8.8 0C14.2 0 17.7 4.2 17.7 10.4C17.7 19.2 10.9 25.4 1.9 26ZM13.2 11.5C13.7 6 11.8 2.3 8.4 2.3C5.9 2.3 4.5 4.4 4.5 7.8C4.5 12.5 8.5 15 13.2 11.5Z",
];

function numberGraphic() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "damage");
  svg.setAttribute("role", "img");
  svg.style.paintOrder = "stroke fill";
  svg.setAttribute("stroke", "#241617");
  svg.setAttribute("stroke-linejoin", "round");
  const title = document.createElementNS(ns, "title");
  const describe = labelText(title);
  const group = document.createElementNS(ns, "g");
  svg.append(title, group);
  const digits = document.createElementNS(ns, "g");
  group.append(digits);
  digits.setAttribute("fill-rule", "evenodd");
  const paths = Array.from({ length: 6 }, (_, i) => {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("transform", `translate(${i * 21} -13)`);
    digits.append(path);
    return path;
  });
  const node = document.createElementNS(ns, "text");
  node.setAttribute("font-family", '"Geist Variable", Arial, sans-serif');
  node.setAttribute("text-anchor", "middle");
  const write = labelText(node);
  digits.append(node);
  let used = 0;

  function show({ face, hit, shape }: Floater) {
    const { text, color, size, weight, italic, tag } = face;
    const name = hit.label.replace(/ hit$/i, "");
    svg.setAttribute("aria-label", name + " " + hit.outcome + " " + Math.round(hit.amount));
    const description = tag && tag + " · " + descriptions[tag];
    svg.ariaDescription = description || null;
    describe(description);
    svg.setAttribute("viewBox", [-shape.width / 2, -shape.height / 2, shape.width, shape.height].join(" "));
    if (hit.outcome !== "crit") {
      group.setAttribute("transform", "scale(1)");
      digits.setAttribute("fill", color);
      digits.setAttribute("stroke-width", "2.2");
    }
    const count = text.length <= paths.length && /^\d+$/.test(text) ? text.length : 0;
    for (let i = count; i < used; i++) paths[i].setAttribute("d", "");
    used = count;
    write(count ? "" : text);
    if (count) {
      const y = size / 36;
      const width = shape.width / (hit.outcome === "crit" ? 1.66 : 1);
      const x = Math.min(y, (width - 4) / (count * 21));
      const transform = `scale(${x} ${y})` + (italic ? " skewX(-10)" : "");
      digits.setAttribute("transform", transform + ` translate(${1.5 - count * 10.5} 0)`);
      for (let i = 0; i < count; i++) paths[i].setAttribute("d", figures[Number(text[i])]);
    } else {
      digits.setAttribute("transform", "scale(1)");
      node.setAttribute("font-size", String(size));
      node.setAttribute("font-weight", String(weight));
      node.setAttribute("y", String(size * 0.34));
    }
  }
  return { svg, group, digits, show, place: fixedSizeLabel(svg), scale: NaN, flash: NaN };
}

export function feedback(setup: EffectsSetup): EffectsModule {
  const { animation, container } = setup;
  const player = playerHealthText(container);
  let advance = combatText();
  const pool = Array.from({ length: 20 }, numberGraphic);
  const graphics = new Map<Floater["hit"], ReturnType<typeof numberGraphic>>();
  function release(node: ReturnType<typeof numberGraphic>) {
    node.svg.remove();
    pool.push(node);
  }
  return {
    reset() {
      player.reset();
      advance = combatText();
      for (const node of graphics.values()) release(node);
      graphics.clear();
      useTargetHealth.setState(fullBar);
    },
    update(frame) {
      const { time, snapshot, hudVisible, events } = frame;
      if (snapshot?.finished) player.reset();
      else player.update(time, events, hudVisible);
      const { words, health, bite, trail } = advance(
        time,
        combatContacts(frame, animation.contacts),
        snapshot,
        targetSpace(setup, snapshot, frame),
      );
      const previous = useTargetHealth.getState();
      if (health !== previous.health || bite !== previous.bite || trail !== previous.trail)
        useTargetHealth.setState({ health, bite, trail });
      for (const [hit, node] of graphics) {
        if (!words.some((word) => word.hit === hit)) {
          graphics.delete(hit);
          release(node);
        }
      }
      for (const word of words) {
        let node = graphics.get(word.hit);
        const fresh = !node;
        if (!node) {
          node = pool.pop();
          if (!node) continue;
          node.show(word);
          node.scale = node.flash = NaN;
          graphics.set(word.hit, node);
        }
        const { group, digits } = node;
        if (word.hit.outcome === "crit" && node.scale !== word.scale) {
          group.setAttribute("transform", "scale(" + word.scale + ")");
          node.scale = word.scale;
        }
        if (word.hit.outcome === "crit" && node.flash !== word.flash) {
          node.flash = word.flash;
          digits.setAttribute("stroke-width", String(2.2 - 0.6 * word.flash));
          digits.setAttribute("fill", word.face.color === "#ffe64c" && word.flash
            ? `rgb(255,${230 + word.flash * 19},${76 + word.flash * 98})`
            : word.face.color);
        }
        node.place(word.bounds, word.opacity, hudVisible, fresh);
        if (fresh) container.append(node.svg);
      }
    },
  };
}
