import { stage } from "./stage";

export function yard(container: HTMLElement, twoHand: boolean, shield: boolean) {
  return stage(container, { gear: [], twoHand, shield });
}
