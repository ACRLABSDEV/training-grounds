export const warriorLight = `
  #if defined(FORGE_LIGHT) && defined(USE_MAP)
    const vec3 forgeGain = vec3(1.0, 1.0, 1.0);
    float daylightReach = 0.28 + 0.72 * smoothstep(4.0, 17.0, vViewPosition.z);
    float upperFace = smoothstep(-0.45, 0.86, elevation);
    #if FORGE_LIGHT == 2
      float panel = (vMapUv.x - 0.375) * 2.723404;
      float hem = smoothstep(0.025, 0.38, vMapUv.y);
      float crown = 1.0 - smoothstep(0.68, 0.99, vMapUv.y);
      float lobes = 1.0 - smoothstep(0.08, 0.82, abs(panel));
      float mantle = 1.0 - smoothstep(0.86, 1.0, abs(panel));
      float pile = clamp(15.0 * diffuseColor.b, 0.08, 1.24);
      float sweep = 0.16 + 0.48 * upperFace + 0.36 * sky;
      vec3 nap = vec3(0.024, 0.068, 0.133) * sweep;
      nap += vec3(0.148, 0.226, 0.277) * lobes * hem * crown;
      outgoingLight += forgeGain.z * nap * daylightReach * mantle * pile;
    #else
      vec3 facet = mix(nonPerturbedNormal, normal, 0.26);
      float skyHeight = dot(reflect(-geometryViewDir, facet), viewMatrix[1].xyz);
      float skyBand = smoothstep(-0.29, 0.45, skyHeight);
      float metal = smoothstep(0.18, 0.82, metalnessFactor);
      vec3 alloy = sqrt(max(diffuseColor.rgb, vec3(0.0)));
      vec3 bounceLight = vec3(0.43, 0.32, 0.21) * (0.45 + 0.55 * upperFace);
      vec3 valleyLight = vec3(0.38, 0.62, 0.91) * skyBand * (0.43 + 0.57 * upperFace);
      vec3 silver = forgeGain.x * alloy * (bounceLight + valleyLight);
      vec3 hide = forgeGain.y * diffuseColor.rgb * vec3(0.58, 0.51, 0.49) * upperFace;
      outgoingLight += mix(hide, silver, metal) * daylightReach;
    #endif
  #endif
`;
