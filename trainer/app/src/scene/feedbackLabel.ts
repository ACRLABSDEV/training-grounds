import { place, type Box } from "../hud/layout";

export function labelText(node: Element) {
  node.textContent = " ";
  const text = node.firstChild ?? node;
  return (value: string) => {
    text.textContent = value;
  };
}

export function fixedSizeLabel({ style }: ElementCSSInlineStyle) {
  let origin: Box | undefined;
  let previous: Box | undefined;
  let alpha: number | undefined;
  let shown: boolean | undefined;
  return (bounds: Box, opacity: number, visible: boolean, rebase = false) => {
    if (!origin || !previous || rebase) {
      if (origin) style.translate = "";
      origin = bounds;
      Object.assign(style, place(bounds));
    } else if (previous.left !== bounds.left || previous.top !== bounds.top) {
      const x = (bounds.left - origin.left) * 100;
      const y = (bounds.top - origin.top) * 100;
      style.translate = x.toFixed(4) + "vw " + y.toFixed(4) + "vh";
    }
    if (opacity !== alpha) style.opacity = String(opacity);
    if (visible !== shown) style.visibility = visible ? "" : "hidden";
    previous = bounds;
    alpha = opacity;
    shown = visible;
  };
}
