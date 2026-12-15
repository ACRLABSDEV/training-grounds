import type { Object3D } from "three";

const available = new WeakMap<Object3D, Map<string, Object3D>>();

export function itemProps(hand: Object3D, library: Object3D) {
  const models = new Map<string, Object3D>();
  for (const id of ["potion", "dynamite"]) {
    const model = library.getObjectByName(id);
    if (model) models.set(id, model.clone());
  }
  available.set(hand, models);
}

export function handItems(hand?: Object3D) {
  let hidden: Object3D | undefined;
  let held: Object3D | undefined;
  return (hide: boolean, id?: string) => {
    if (!hand) return;
    const weapon = hide
      ? hand.children.find((node) =>
          node.userData.equippedSlot === "mainHand" || /^(axe|mace|dagger|sword)(_2h)?$/.test(node.name))
      : undefined;
    if (hidden !== weapon) {
      if (hidden) hidden.visible = true;
      hidden = weapon?.visible ? weapon : undefined;
      if (hidden) hidden.visible = false;
    }
    const model = id ? available.get(hand)?.get(id) : undefined;
    if (held === model) return;
    held?.removeFromParent();
    held = model;
    if (held) hand.add(held);
  };
}
