# Play projection at 3456 × 2234

Coordinates start at the upper left. Positive y points down. Each axis pair is the projected displacement of one local unit from the socket. Angles in preview commands use Three.js XYZ degrees.

Run `node art/lines/armor/r4/projection/project.mjs armor-r4-amethyst` from the project root.

| Pose | Socket | Origin | +X | +Y | +Z | Prop center | Visible | Over dummy | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | hand_r | 1802, 1143 | -16, -16 | -63, -35 | 38, -65 | 1827, 1100 | 649/649 | 44% | 56% |
| idle_combat_050 | hand_l | 1709, 1080 | -69, 1 | 27, 3 | 0, -73 | 1690, 1039 | 759/759 | 22% | 78% |
| idle_combat_050 | back | 1720, 1110 | 49, 20 | 11, -74 | -60, 2 | 1685, 1104 | 459/459 | 0% | 100% |
| attack_mh_025 | hand_r | 1830, 1114 | 24, -11 | -71, -19 | 15, -74 | 1841, 1065 | 696/696 | 96% | 4% |
| attack_mh_025 | hand_l | 1718, 1096 | -72, -11 | 13, -17 | 9, -70 | 1704, 1053 | 689/737 | 56% | 44% |
| attack_mh_025 | back | 1722, 1110 | 26, 36 | 12, -69 | -72, 2 | 1700, 1094 | 372/372 | 5% | 95% |
| attack_oh_025 | hand_r | 1788, 1136 | -45, -1 | -52, -37 | 29, -64 | 1807, 1093 | 630/630 | 99% | 1% |
| attack_oh_025 | hand_l | 1646, 1061 | -52, 27 | 52, 3 | -18, -70 | 1622, 1028 | 682/682 | 0% | 100% |
| attack_oh_025 | back | 1716, 1110 | 75, -9 | -12, -75 | -13, 17 | 1672, 1123 | 442/442 | 0% | 100% |

Prop centers use projected pixel centroids before occlusion. The hand props include triangles whose mean model-space Z is at least 0.387, an approximation for their heads. The back prop uses its full silhouette. Visible counts unobstructed pixel centers. Over dummy includes all projected pixels against the target, whether visible or hidden. Open counts the visible percentage off the dummy.

| Pose | Head joint | Helm | Left joint | Left plate | Right joint | Right plate |
| --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | 1745, 1084 | 1742, 1075 | 1728, 1089 | 1710, 1082 | 1750, 1101 | 1762, 1113 |
| attack_mh_025 | 1753, 1086 | 1750, 1077 | 1739, 1088 | 1723, 1076 | 1751, 1104 | 1763, 1116 |
| attack_oh_025 | 1718, 1079 | 1715, 1072 | 1699, 1091 | 1680, 1092 | 1737, 1090 | 1755, 1096 |

Joints report the projected bone origins. Helm and plates use the centroids exposed on the equipped warrior before props or the target are drawn. IDs in the overlay use orange for the main hand, cyan for the off hand, pink for the back prop, yellow for the helm, light blue for the shoulders, purple for the cloak and gray for the target.

| Pose | Axe to head | Axe to plates | Mace to head | Mace to plates | Between props | Best edge shift |
| --- | --- | --- | --- | --- | --- | --- |
| idle_combat_050 | 18.6 px | 6.7 px | 49 px | 32 px | 113.9 px | 0, 0 |
| attack_mh_025 | 9.4 px | 48 px² overlap | 50.2 px | 59.6 px | 103.5 px | 0, 0 |
| attack_oh_025 | 60.4 px | 47.5 px | 58.2 px | 20.6 px | 163.8 px | 0, 0 |

Gaps are the shortest distance between projected pixel squares. Overlap counts their shared pixels before depth testing. Head includes the helm and hair. Plates include both shoulders. The last column reports the translation within ±4 pixels that maximizes the captured RGB difference across the projected actor boundary. See `centers.json` for each prop and `boxes.md` for material shares.

| Asset | SHA-256 |
| --- | --- |
| skeleton.json | `291225d449afbd191a54e810f18604e232fa43af25fd8b432f5d0d686ea97a65` |
| warrior_clips.glb | `8855458f35501508769593267f7c60a6572f93aa153899ede7ca2108134cb178` |
| warrior_body.glb | `94f4a72dbb290149e1383348d085ac367718c4c0b7c2576111631e3c60869d84` |
| warrior_armor.glb | `1332dc1004b3f061ac3ef10a286659f053d985f54c37253ca6fc2e5ff5bf2484` |
| weapons.glb | `9d3ce41f4652faf5c35362a347cdf4860d31f8b69bce6e79a67dd321202bfb8e` |
| target.glb | `b11a9abb1b009ec9315a49e4030fcab35bf647266bebf241c57405daf35f49b1` |
