import { AUTHORED_METRES_PER_YARD, METRES_PER_YARD } from "./travel";

export function targetStroke(radius: number) {
  return (METRES_PER_YARD - AUTHORED_METRES_PER_YARD) * Math.min(5, radius / METRES_PER_YARD);
}
