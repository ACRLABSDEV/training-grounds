# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1188 | 31.9% | — | — |
| armor_chest / Foundry_leather | 836 | 22.45% | — | — |
| Reef_upperArms / Lagoon | 269 | 7.22% | — | — |
| Reef_Crest / Reef_Crest | 218 | 5.85% | — | — |
| Reef_Strands / Reef_Strands | 185 | 4.97% | — | — |
| ranged / Foundry_wood | 171 | 4.59% | — | — |
| scene / background | 154 | 4.14% | — | — |
| ranged / Foundry_brass | 128 | 3.44% | — | — |
| armor_back / Foundry_leather | 98 | 2.63% | — | — |
| ranged / Foundry_steel | 88 | 2.36% | — | — |
| armor_legs / Foundry_leather | 70 | 1.88% | — | — |
| ranged / Foundry_leather | 50 | 1.34% | — | — |
| armor_waist / Foundry_steel | 49 | 1.32% | — | — |
| Reef_head / Lagoon | 48 | 1.29% | — | — |
| armor_waist / Foundry_leather | 36 | 0.97% | — | — |
| armor_shoulder / Foundry_leather | 34 | 0.91% | — | — |
| armor_back / Foundry_brass | 27 | 0.73% | — | — |
| armor_legs / Foundry_steel | 27 | 0.73% | — | — |
| armor_shoulder / Foundry_brass | 15 | 0.4% | — | — |
| armor_waist / Foundry_brass | 10 | 0.27% | — | — |
| armor_shoulder / Foundry_steel | 9 | 0.24% | — | — |
| armor_legs / Foundry_brass | 6 | 0.16% | — | — |
| armor_back / Foundry_steel | 5 | 0.13% | — | — |
| Reef_forearms / Lagoon | 3 | 0.08% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8260 | 83.43% | — | — |
| scene / background | 477 | 4.82% | — | — |
| mace / Foundry_steel | 353 | 3.57% | — | — |
| mace / Foundry_brass | 330 | 3.33% | — | — |
| armor_shoulder / Foundry_brass | 180 | 1.82% | — | — |
| armor_shoulder / Foundry_steel | 121 | 1.22% | — | — |
| armor_shoulder / Foundry_leather | 58 | 0.59% | — | — |
| mace / Foundry_wood | 51 | 0.52% | — | — |
| Reef_upperArms / Lagoon | 41 | 0.41% | — | — |
| armor_wrist / Foundry_brass | 20 | 0.2% | — | — |
| armor_wrist / Foundry_steel | 6 | 0.06% | — | — |
| armor_wrist / Foundry_leather | 3 | 0.03% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1365 | 21.36% | — | — |
| armor_shoulder / Foundry_brass | 806 | 12.61% | — | — |
| armor_shoulder / Foundry_steel | 424 | 6.63% | — | — |
| scene / background | 405 | 6.34% | — | — |
| armor_chest / Foundry_leather | 401 | 6.27% | — | — |
| Reef_upperArms / Lagoon | 378 | 5.91% | — | — |
| Reef_Crest / Reef_Crest | 372 | 5.82% | — | — |
| Reef_Strands / Reef_Strands | 357 | 5.59% | — | — |
| armor_head / Foundry_brass | 329 | 5.15% | — | — |
| Reef_head / Lagoon | 324 | 5.07% | — | — |
| armor_head / Foundry_steel | 230 | 3.6% | — | — |
| ranged / Foundry_brass | 165 | 2.58% | — | — |
| armor_shoulder / Foundry_leather | 149 | 2.33% | — | — |
| axe / Foundry_steel | 124 | 1.94% | — | — |
| ranged / Foundry_steel | 121 | 1.89% | — | — |
| armor_back / Foundry_leather | 98 | 1.53% | — | — |
| axe / Foundry_brass | 70 | 1.1% | — | — |
| ranged / Foundry_wood | 64 | 1% | — | — |
| axe / Foundry_wood | 38 | 0.59% | — | — |
| armor_back / Foundry_cloth | 36 | 0.56% | — | — |
| armor_wrist / Foundry_steel | 25 | 0.39% | — | — |
| armor_hands / Foundry_steel | 19 | 0.3% | — | — |
| ranged / Foundry_leather | 19 | 0.3% | — | — |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | — | — |
| armor_wrist / Foundry_brass | 17 | 0.27% | — | — |
| armor_back / Foundry_brass | 11 | 0.17% | — | — |
| Reef_forearms / Lagoon | 10 | 0.16% | — | — |
| armor_hands / Foundry_brass | 9 | 0.14% | — | — |
| armor_wrist / Foundry_leather | 7 | 0.11% | — | — |
| **Box** | 6391 | 100% | — | — |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1445 | 38.8% | — | — |
| armor_chest / Foundry_leather | 683 | 18.34% | — | — |
| scene / background | 220 | 5.91% | — | — |
| Reef_Crest / Reef_Crest | 207 | 5.56% | — | — |
| Reef_upperArms / Lagoon | 161 | 4.32% | — | — |
| Reef_Strands / Reef_Strands | 128 | 3.44% | — | — |
| ranged / Foundry_brass | 90 | 2.42% | — | — |
| armor_legs / Foundry_leather | 84 | 2.26% | — | — |
| armor_back / Foundry_leather | 80 | 2.15% | — | — |
| armor_shoulder / Foundry_brass | 76 | 2.04% | — | — |
| armor_wrist / Foundry_leather | 62 | 1.66% | — | — |
| armor_shoulder / Foundry_leather | 54 | 1.45% | — | — |
| armor_waist / Foundry_steel | 54 | 1.45% | — | — |
| armor_back / Foundry_brass | 46 | 1.24% | — | — |
| armor_waist / Foundry_leather | 46 | 1.24% | — | — |
| ranged / Foundry_leather | 42 | 1.13% | — | — |
| Reef_forearms / Lagoon | 41 | 1.1% | — | — |
| armor_legs / Foundry_steel | 31 | 0.83% | — | — |
| armor_shoulder / Foundry_steel | 25 | 0.67% | — | — |
| armor_wrist / Foundry_brass | 24 | 0.64% | — | — |
| target / Patinated brass and salt canvas | 19 | 0.51% | — | — |
| armor_wrist / Foundry_steel | 19 | 0.51% | — | — |
| axe / Foundry_brass | 16 | 0.43% | — | — |
| armor_hands / Foundry_steel | 14 | 0.38% | — | — |
| ranged / Foundry_steel | 13 | 0.35% | — | — |
| armor_waist / Foundry_brass | 12 | 0.32% | — | — |
| armor_back / Foundry_steel | 10 | 0.27% | — | — |
| axe / Foundry_steel | 7 | 0.19% | — | — |
| ranged / Foundry_wood | 5 | 0.13% | — | — |
| armor_hands / Foundry_brass | 4 | 0.11% | — | — |
| armor_legs / Foundry_brass | 4 | 0.11% | — | — |
| armor_hands / Foundry_leather | 1 | 0.03% | — | — |
| axe / Foundry_leather | 1 | 0.03% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7104 | 71.76% | — | — |
| scene / background | 444 | 4.48% | — | — |
| mace / Foundry_steel | 394 | 3.98% | — | — |
| mace / Foundry_brass | 385 | 3.89% | — | — |
| armor_wrist / Foundry_steel | 266 | 2.69% | — | — |
| armor_hands / Foundry_steel | 250 | 2.53% | — | — |
| Reef_forearms / Lagoon | 186 | 1.88% | — | — |
| Reef_upperArms / Lagoon | 169 | 1.71% | — | — |
| armor_hands / Foundry_leather | 134 | 1.35% | — | — |
| armor_head / Foundry_brass | 101 | 1.02% | — | — |
| armor_wrist / Foundry_brass | 78 | 0.79% | — | — |
| armor_hands / Foundry_brass | 73 | 0.74% | — | — |
| mace / Foundry_wood | 67 | 0.68% | — | — |
| armor_shoulder / Foundry_leather | 65 | 0.66% | — | — |
| armor_shoulder / Foundry_brass | 53 | 0.54% | — | — |
| armor_head / Foundry_steel | 32 | 0.32% | — | — |
| armor_wrist / Foundry_leather | 24 | 0.24% | — | — |
| armor_shoulder / Foundry_steel | 18 | 0.18% | — | — |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | — | — |
| Reef_head / Lagoon | 13 | 0.13% | — | — |
| armor_finger2 / Foundry_brass | 13 | 0.13% | — | — |
| mace / Foundry_leather | 12 | 0.12% | — | — |
| armor_finger2 / Foundry_steel | 2 | 0.02% | — | — |
| Reef_Strands / Reef_Strands | 1 | 0.01% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1046 | 16.37% | — | — |
| armor_shoulder / Foundry_brass | 647 | 10.12% | — | — |
| scene / background | 556 | 8.7% | — | — |
| axe / Foundry_steel | 555 | 8.68% | — | — |
| armor_shoulder / Foundry_steel | 481 | 7.53% | — | — |
| armor_chest / Foundry_leather | 359 | 5.62% | — | — |
| armor_head / Foundry_brass | 349 | 5.46% | — | — |
| Reef_Crest / Reef_Crest | 332 | 5.19% | — | — |
| Reef_head / Lagoon | 309 | 4.83% | — | — |
| Reef_Strands / Reef_Strands | 308 | 4.82% | — | — |
| armor_head / Foundry_steel | 260 | 4.07% | — | — |
| ranged / Foundry_brass | 191 | 2.99% | — | — |
| Reef_upperArms / Lagoon | 190 | 2.97% | — | — |
| armor_shoulder / Foundry_leather | 143 | 2.24% | — | — |
| axe / Foundry_brass | 129 | 2.02% | — | — |
| ranged / Foundry_steel | 97 | 1.52% | — | — |
| ranged / Foundry_wood | 95 | 1.49% | — | — |
| armor_back / Foundry_leather | 77 | 1.2% | — | — |
| armor_wrist / Foundry_leather | 62 | 0.97% | — | — |
| Reef_forearms / Lagoon | 41 | 0.64% | — | — |
| armor_back / Foundry_brass | 29 | 0.45% | — | — |
| armor_wrist / Foundry_brass | 25 | 0.39% | — | — |
| armor_back / Foundry_cloth | 25 | 0.39% | — | — |
| ranged / Foundry_leather | 22 | 0.34% | — | — |
| armor_wrist / Foundry_steel | 19 | 0.3% | — | — |
| armor_hands / Foundry_steel | 14 | 0.22% | — | — |
| axe / Foundry_wood | 8 | 0.13% | — | — |
| armor_hands / Foundry_brass | 8 | 0.13% | — | — |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | — | — |
| armor_back / Foundry_steel | 5 | 0.08% | — | — |
| armor_hands / Foundry_leather | 1 | 0.02% | — | — |
| axe / Foundry_leather | 1 | 0.02% | — | — |
| **Box** | 6391 | 100% | — | — |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1358 | 36.47% | — | — |
| armor_chest / Foundry_leather | 746 | 20.03% | — | — |
| ranged / Foundry_wood | 270 | 7.25% | — | — |
| ranged / Foundry_brass | 201 | 5.4% | — | — |
| Reef_Crest / Reef_Crest | 188 | 5.05% | — | — |
| Reef_upperArms / Lagoon | 175 | 4.7% | — | — |
| Reef_Strands / Reef_Strands | 139 | 3.73% | — | — |
| scene / background | 106 | 2.85% | — | — |
| ranged / Foundry_steel | 92 | 2.47% | — | — |
| Reef_head / Lagoon | 81 | 2.18% | — | — |
| target / Patinated brass and salt canvas | 66 | 1.77% | — | — |
| armor_back / Foundry_leather | 60 | 1.61% | — | — |
| ranged / Foundry_leather | 53 | 1.42% | — | — |
| armor_waist / Foundry_steel | 44 | 1.18% | — | — |
| armor_legs / Foundry_leather | 44 | 1.18% | — | — |
| armor_back / Foundry_brass | 32 | 0.86% | — | — |
| armor_waist / Foundry_leather | 22 | 0.59% | — | — |
| armor_legs / Foundry_steel | 13 | 0.35% | — | — |
| armor_waist / Foundry_brass | 9 | 0.24% | — | — |
| armor_shoulder / Foundry_brass | 8 | 0.21% | — | — |
| armor_back / Foundry_steel | 7 | 0.19% | — | — |
| armor_legs / Foundry_brass | 6 | 0.16% | — | — |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | — | — |
| armor_trinket1 / Foundry_brass | 1 | 0.03% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7927 | 80.07% | — | — |
| scene / background | 889 | 8.98% | — | — |
| mace / Foundry_steel | 365 | 3.69% | — | — |
| mace / Foundry_brass | 302 | 3.05% | — | — |
| Reef_forearms / Lagoon | 125 | 1.26% | — | — |
| mace / Foundry_wood | 58 | 0.59% | — | — |
| armor_shoulder / Foundry_brass | 47 | 0.47% | — | — |
| armor_wrist / Foundry_steel | 46 | 0.46% | — | — |
| armor_wrist / Foundry_brass | 45 | 0.45% | — | — |
| armor_wrist / Foundry_leather | 45 | 0.45% | — | — |
| armor_hands / Foundry_steel | 23 | 0.23% | — | — |
| Reef_upperArms / Lagoon | 12 | 0.12% | — | — |
| armor_shoulder / Foundry_steel | 9 | 0.09% | — | — |
| armor_hands / Foundry_brass | 7 | 0.07% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1537 | 24.05% | — | — |
| scene / background | 827 | 12.94% | — | — |
| Reef_upperArms / Lagoon | 584 | 9.14% | — | — |
| armor_chest / Foundry_leather | 565 | 8.84% | — | — |
| armor_shoulder / Foundry_brass | 466 | 7.29% | — | — |
| Reef_Crest / Reef_Crest | 364 | 5.7% | — | — |
| Reef_Strands / Reef_Strands | 347 | 5.43% | — | — |
| armor_head / Foundry_brass | 344 | 5.38% | — | — |
| Reef_head / Lagoon | 285 | 4.46% | — | — |
| armor_head / Foundry_steel | 236 | 3.69% | — | — |
| armor_shoulder / Foundry_steel | 194 | 3.04% | — | — |
| armor_shoulder / Foundry_leather | 190 | 2.97% | — | — |
| ranged / Foundry_steel | 178 | 2.79% | — | — |
| ranged / Foundry_brass | 93 | 1.46% | — | — |
| armor_back / Foundry_leather | 90 | 1.41% | — | — |
| armor_back / Foundry_cloth | 40 | 0.63% | — | — |
| ranged / Foundry_leather | 13 | 0.2% | — | — |
| Reef_forearms / Lagoon | 11 | 0.17% | — | — |
| ranged / Foundry_wood | 10 | 0.16% | — | — |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | — | — |
| armor_back / Foundry_brass | 4 | 0.06% | — | — |
| armor_wrist / Foundry_brass | 2 | 0.03% | — | — |
| armor_wrist / Foundry_steel | 2 | 0.03% | — | — |
| armor_wrist / Foundry_leather | 1 | 0.02% | — | — |
| **Box** | 6391 | 100% | — | — |

