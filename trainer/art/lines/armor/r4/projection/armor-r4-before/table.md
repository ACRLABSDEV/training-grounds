# Play projection at 3456 × 2234

Coordinates start at the upper left. Positive y points down. Each axis pair is the projected displacement of one local unit from the socket. Angles in preview commands use Three.js XYZ degrees.

Run `node art/lines/armor/r4/projection/project.mjs armor-r4-before --old-armor --old-pose` from the project root.

| Pose | Socket | Origin | +X | +Y | +Z | Prop center | Visible | Over dummy | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | hand_r | 1802, 1143 | -16, -16 | -63, -35 | 38, -65 | 1828, 1101 | 666/666 | 46% | 54% |
| idle_combat_050 | hand_l | 1709, 1080 | -69, 1 | 27, 3 | 0, -73 | 1715, 1038 | 533/533 | 100% | 0% |
| idle_combat_050 | back | 1720, 1110 | 49, 20 | 11, -74 | -60, 2 | 1701, 1129 | 1287/1287 | 2% | 98% |
| attack_mh_025 | hand_r | 1751, 1109 | -41, 60 | -19, -24 | -56, -34 | 1713, 1086 | 113/613 | 63% | 12% |
| attack_mh_025 | hand_l | 1681, 1114 | -67, 28 | 12, -8 | -29, -68 | 1672, 1073 | 596/603 | 0% | 99% |
| attack_mh_025 | back | 1724, 1108 | 73, -17 | -18, -74 | 9, -3 | 1728, 1125 | 1250/1250 | 21% | 79% |
| attack_oh_025 | hand_r | 1807, 1156 | -1, -19 | -60, -45 | 47, -59 | 1837, 1118 | 697/697 | 37% | 63% |
| attack_oh_025 | hand_l | 1781, 1113 | -12, -62 | -27, -29 | 68, -22 | 1822, 1109 | 481/693 | 43% | 30% |
| attack_oh_025 | back | 1723, 1108 | 13, 41 | 33, -61 | -68, -22 | 1696, 1118 | 1089/1089 | 11% | 89% |

Prop centers use projected pixel centroids before occlusion. The hand props include triangles whose mean model-space Z is at least 0.387, an approximation for their heads. The back prop uses its full silhouette. Visible counts unobstructed pixel centers. Over dummy includes all projected pixels against the target, whether visible or hidden. Open counts the visible percentage off the dummy.

| Pose | Head joint | Helm | Left joint | Left plate | Right joint | Right plate |
| --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | 1745, 1084 | 1751, 1061 | 1728, 1089 | 1711, 1076 | 1750, 1101 | 1764, 1106 |
| attack_mh_025 | 1718, 1084 | 1720, 1060 | 1699, 1100 | 1677, 1100 | 1737, 1091 | 1759, 1087 |
| attack_oh_025 | 1759, 1094 | 1767, 1072 | 1747, 1093 | 1736, 1074 | 1750, 1113 | 1755, 1122 |

Joints report the projected bone origins. Helm and plates use the centroids exposed on the equipped warrior before props or the target are drawn. IDs in the overlay use orange for the main hand, cyan for the off hand, pink for the back prop, yellow for the helm, light blue for the shoulders, purple for the cloak and gray for the target.

| Pose | Axe to head | Axe to plates | Mace to head | Mace to plates | Between props | Best edge shift |
| --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | 3.2 px | 8.5 px | 49.6 px | 30.1 px | 100.2 px | 0, 0 |
| attack_mh_025 | 7.1 px | 7 px² overlap | 444 px² overlap | 7.3 px | 14.3 px | 0, 0 |
| attack_oh_025 | 28.2 px | 34.1 px | 45.7 px | 47 px | 212 px² overlap | 0, 0 |

Gaps are the shortest distance between projected pixel squares. Overlap counts their shared pixels before depth testing. Head includes the helm and hair. Plates include both shoulders. The last column reports the translation within ±4 pixels that maximizes the captured RGB difference across the projected actor boundary. See `centers.json` for each prop and `boxes.md` for material shares.

| Asset | SHA-256 |
| --- | --- |
| skeleton.json | `291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65` |
| warrior_clips.glb | `8738188347c7b9498dc06463e73f15e307383f79d152e8647250ee91c49342e2` |
| warrior_body.glb | `94f4a72dbb290149e1383348d085ac367718c4c0b7c2576111631e3c60869d84` |
| warrior_armor.glb | `6f47fcbe7f0d0d11b13c690131baf22f429ce8a1b7e4feb4ce640d6f2758a4e8` |
| weapons.glb | `a222323f961b6b7c128b2be775c7d4d31830087b68b31d601bab709b78bf3c00` |
| target.glb | `b11a9abb1b009ec9315a49e4030fcab35bf647266bebf241c57405daf35f49b1` |
