# Play projection at 3456 × 2234

Coordinates start at the upper left. Positive y points down. Each axis pair is the projected displacement of one local unit from the socket. Angles in preview commands use Three.js XYZ degrees.

Run `node art/lines/armor/r4/projection/project.mjs armor-r4-clips --old-armor` from the project root.

| Pose | Socket | Origin | +X | +Y | +Z | Prop center | Visible | Over dummy | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | hand_r | 1802, 1143 | -16, -16 | -63, -35 | 38, -65 | 1828, 1101 | 666/666 | 46% | 54% |
| idle_combat_050 | hand_l | 1709, 1080 | -69, 1 | 27, 3 | 0, -73 | 1715, 1038 | 533/533 | 100% | 0% |
| idle_combat_050 | back | 1720, 1110 | 49, 20 | 11, -74 | -60, 2 | 1701, 1129 | 1287/1287 | 2% | 98% |
| attack_mh_025 | hand_r | 1825, 1108 | 27, -5 | -71, 0 | -2, -77 | 1823, 1057 | 695/695 | 100% | 0% |
| attack_mh_025 | hand_l | 1718, 1096 | -72, -11 | 13, -18 | 9, -70 | 1730, 1059 | 220/584 | 93% | 1% |
| attack_mh_025 | back | 1722, 1110 | 26, 36 | 12, -69 | -72, 2 | 1700, 1130 | 1116/1116 | 1% | 99% |
| attack_oh_025 | hand_r | 1788, 1136 | -46, -1 | -51, -37 | 28, -64 | 1807, 1093 | 638/638 | 100% | 0% |
| attack_oh_025 | hand_l | 1647, 1059 | -25, 5 | 66, 28 | 25, -69 | 1661, 1019 | 285/285 | 0% | 100% |
| attack_oh_025 | back | 1716, 1110 | 75, -9 | -12, -75 | -13, 17 | 1713, 1132 | 1356/1356 | 17% | 83% |

Prop centers use projected pixel centroids before occlusion. The hand props include triangles whose mean model-space Z is at least 0.387, an approximation for their heads. The back prop uses its full silhouette. Visible counts unobstructed pixel centers. Over dummy includes all projected pixels against the target, whether visible or hidden. Open counts the visible percentage off the dummy.

| Pose | Head joint | Helm | Left joint | Left plate | Right joint | Right plate |
| --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | 1745, 1084 | 1751, 1061 | 1728, 1089 | 1711, 1076 | 1750, 1101 | 1764, 1106 |
| attack_mh_025 | 1753, 1086 | 1759, 1064 | 1739, 1088 | 1725, 1070 | 1751, 1104 | 1757, 1114 |
| attack_oh_025 | 1718, 1079 | 1720, 1056 | 1699, 1091 | 1675, 1091 | 1737, 1090 | 1758, 1088 |

Joints report the projected bone origins. Helm and plates use the centroids exposed on the equipped warrior before props or the target are drawn. IDs in the overlay use orange for the main hand, cyan for the off hand, pink for the back prop, yellow for the helm, light blue for the shoulders, purple for the cloak and gray for the target.

| Asset | SHA-256 |
| --- | --- |
| skeleton.json | `291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65` |
| warrior_clips.glb | `98062a27be990003b1647d863a3f30318851aedcae6570e9559b42088a344366` |
| warrior_body.glb | `94f4a72dbb290149e1383348d085ac367718c4c0b7c2576111631e3c60869d84` |
| warrior_armor.glb | `6f47fcbe7f0d0d11b13c690131baf22f429ce8a1b7e4feb4ce640d6f2758a4e8` |
| weapons.glb | `a222323f961b6b7c128b2be775c7d4d31830087b68b31d601bab709b78bf3c00` |
| target.glb | `b11a9abb1b009ec9315a49e4030fcab35bf647266bebf241c57405daf35f49b1` |
