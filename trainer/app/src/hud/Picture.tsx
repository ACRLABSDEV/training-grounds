import { memo } from "react";
import { emblems, illustration } from "./emblems";
import "./painted.css";

export const Picture = memo(function Picture({ name }: { name: string }) {
  const painting = illustration(name);
  return <svg aria-hidden="true" className="picture" data-paint={painting} style={emblems.get(painting)} />;
});
