import { Vector3, MathUtils } from "three";
import { create } from "zustand";
import type { EffectsModule, EffectsSetup } from "../../../contracts/scene";
import { box, layout, place } from "../hud/layout";
import { combatText, fullBar, type Floater, type TargetSpace } from "./combatText";

export const useTargetHealth = create(() => fullBar);

export function targetSpace({ target, camera }: EffectsSetup): TargetSpace | undefined {
  if (!target || !camera) return;
  const { numbers, nameplate, impact_c } = target.anchors;
  const pin = numbers.getWorldPosition(new Vector3()).project(camera);
  const plate = nameplate.getWorldPosition(new Vector3()).project(camera);
  if (pin.z > 1 || !Number.isFinite(pin.x)) return;
  const point = impact_c.getWorldPosition(new Vector3()).applyMatrix4(camera.matrixWorldInverse);
  const bullseyeRadius = 0.4;
  const radius = (bullseyeRadius * camera.projectionMatrix.elements[5]) / Math.max(0.1, -point.z);
  point.applyMatrix4(camera.projectionMatrix);
  const pad = box(
    (1 + point.x - radius / camera.aspect) * 864,
    (1 + point.x + radius / camera.aspect) * 864,
    (1 - point.y - radius) * 558.5,
    (1 - point.y + radius) * 558.5,
  );
  const abovePlate = (layout.plateDebuffs.top - 0.079) * 1117 - 10;
  return {
    x: Math.round(MathUtils.clamp((1 + pin.x) * 864, 116, 1612)),
    bottom: Math.floor(
      MathUtils.clamp(Math.min((1 - pin.y) * 558.5, (1 - plate.y) * 558.5 - 65), 356, abovePlate),
    ),
    pad,
  };
}

function numberGraphic({ face, hit, shape }: Floater) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute(
    "viewBox",
    [-shape.width / 2, -shape.height / 2, shape.width, shape.height].join(" "),
  );
  svg.setAttribute("class", "damage");
  svg.setAttribute("aria-label", hit.label + " " + hit.outcome + " " + Math.round(hit.amount));
  svg.style.animation = "none";
  svg.style.translate = "none";
  svg.style.textShadow = "0 2px 2px #0b070ba6";
  svg.style.fontFamily = '"Geist Variable", Arial, sans-serif';
  svg.style.fontVariantNumeric = "tabular-nums";
  svg.style.paintOrder = "stroke fill";
  svg.setAttribute("stroke", "#130d16");
  svg.setAttribute("stroke-linejoin", "round");
  const group = document.createElementNS(ns, "g");
  svg.append(group);
  const { text, color, size, weight, italic, tag } = face;
  const crit = hit.outcome === "crit";
  if (crit) {
    svg.style.overflow = "visible";
    svg.style.clipPath = "inset(-4px)";
  }
  const mark = tag === "PROC" ? 44 : tag ? 27 : 0;
  const ems = /^[A-Z]/.test(text) ? text.length * 0.71 : text.length * 0.6 - (crit ? 0.3 : 0);
  const width = Math.min((crit ? 158 : 110) - mark, size * ems);
  function draw(label: string, x: number, y: number, length: number, height: number, fill: string) {
    const node = document.createElementNS(ns, "text");
    node.setAttribute("x", String(x));
    node.setAttribute("y", String(y));
    node.setAttribute("textLength", String(length));
    node.setAttribute("lengthAdjust", "spacingAndGlyphs");
    node.setAttribute("fill", fill);
    node.setAttribute("stroke-width", crit && label === text ? "7" : height > 30 ? "4" : "3");
    node.setAttribute("font-weight", String(label === tag ? 800 : weight));
    node.setAttribute("font-size", String(height));
    node.textContent = label;
    group.append(node);
    return node;
  }
  const digits = draw(text, -(width + mark) / 2, size * 0.36, width, size, color);
  if (italic) digits.setAttribute("font-style", "italic");
  if (tag)
    draw(
      tag,
      (width - mark) / 2 + 5,
      crit ? -9 : -4,
      mark - 5,
      15,
      tag === "OH" ? "#9cecfe" : "#fff2aa",
    );
  return { svg, group, digits };
}

export function feedback(setup: EffectsSetup): EffectsModule {
  const { animation, container } = setup;
  let advance = combatText();
  const graphics = new Map<Floater["hit"], ReturnType<typeof numberGraphic>>();
  return {
    reset() {
      advance = combatText();
      for (const { svg } of graphics.values()) svg.remove();
      graphics.clear();
      useTargetHealth.setState(fullBar);
    },
    update({ time, snapshot, hudVisible }) {
      const { words, health, bite, trail } = advance(
        time,
        animation.contacts,
        snapshot,
        targetSpace(setup),
      );
      const previous = useTargetHealth.getState();
      if (health !== previous.health || bite !== previous.bite || trail !== previous.trail)
        useTargetHealth.setState({ health, bite, trail });
      for (const [hit, { svg }] of graphics) {
        if (!words.some((word) => word.hit === hit)) {
          graphics.delete(hit);
          svg.remove();
        }
      }
      for (const word of words) {
        let node = graphics.get(word.hit);
        if (!node) {
          node = numberGraphic(word);
          graphics.set(word.hit, node);
          container.append(node.svg);
        }
        const { svg, group, digits } = node;
        if (word.hit.outcome === "crit") {
          group.setAttribute("transform", "scale(" + word.scale + ")");
          digits.style.textShadow = word.flash
            ? `0 0 2px rgba(255,243,161,${word.flash}), 0 0 5px rgba(255,166,24,${word.flash})`
            : "";
          digits.setAttribute("stroke-width", String(7 + word.flash));
          if (word.face.color === "#ffad40")
            digits.setAttribute(
              "fill",
              `rgb(255,${173 + word.flash * 23},${64 + word.flash * 29})`,
            );
        }
        Object.assign(svg.style, place(word.bounds));
        svg.style.opacity = String(word.opacity);
        svg.style.visibility = hudVisible && (!snapshot || snapshot.started) ? "" : "hidden";
      }
    },
  };
}
