# Contact check against the running asset folder

Compared `8855458f35501508769593267f7c60a6572f93aa153899ede7ca2108134cb178` with the report snapshot `7f3b4c78c67fc6ab5a51335c88a065b046b6b94a85e8e863064253f0b9bf5ffc`.
Item anchors came from `9d3ce41f4652faf5c35362a347cdf4860d31f8b69bce6e79a67dd321202bfb8e`.
Both rigs bound 2,100 tracks across 28 clips.

All distances are in mm before grounding. The vector is staged minus published. The last column is the magnitude of the change in that vector since the recorded comparison.

| Clip | Frame | Hand | ΔX | ΔY | ΔZ | Distance | Change since sheet |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `idle_combat` | 31 | R | −45.5 | −61.9 | +126.4 | 147.9 | 0.0 |
| `idle_combat` | 31 | L | +84.4 | +17.2 | +127.7 | 154.0 | 0.0 |
| `attack_mh` | 13 | R active | +46.9 | +104.8 | +145.4 | 185.3 | 35.2 |
| `attack_mh` | 13 | L | +40.6 | −80.3 | +29.3 | 94.6 | 0.0 |
| `whirlwind` | 5 | R active | +4.8 | −20.4 | +182.3 | 183.5 | 0.0 |
| `whirlwind` | 5 | L active | −19.5 | +66.0 | +188.1 | 200.3 | 0.0 |
| `execute` | 6 | R active | +91.5 | +106.2 | +146.7 | 202.9 | 25.3 |
| `execute` | 6 | L | +61.0 | −55.7 | +34.9 | 89.7 | 9.2 |

The active depth shifts run from +145.4 to +188.1 mm. Recheck shoulder reach after lifting the pelvis before changing the spacing.

R means main and L means off. Idle has a phase marker. Hands and matching trail tips share the same displacement. Use the exact file hashes above to identify this comparison.
