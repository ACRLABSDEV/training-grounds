# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2235 | 60.02% | 4.1 | 1.569 |
| armor_chest / Foundry_leather | 271 | 7.28% | 8.14 | 0.427 |
| Reef_upperArms / Lagoon | 250 | 6.71% | 46.62 | 1.003 |
| Reef_Crest / Reef_Crest | 217 | 5.83% | 35.92 | 1.016 |
| Reef_Strands / Reef_Strands | 185 | 4.97% | 31.74 | 1.094 |
| armor_legs / Foundry_leather | 150 | 4.03% | 2.37 | 0.097 |
| armor_back / Foundry_leather | 128 | 3.44% | 4.72 | 0.315 |
| armor_waist / Foundry_steel | 90 | 2.42% | 11.95 | 0.066 |
| Reef_head / Lagoon | 48 | 1.29% | 35.51 | 0.074 |
| armor_legs / Foundry_steel | 42 | 1.13% | 4.8 | 0.029 |
| scene / background | 32 | 0.86% | 20.83 | 0.068 |
| armor_shoulder / Foundry_leather | 29 | 0.78% | 5.3 | 0.14 |
| armor_waist / Foundry_leather | 20 | 0.54% | 8.24 | 0.026 |
| armor_shoulder / Foundry_steel | 14 | 0.38% | 12.01 | 0.084 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 33.51 | 0.055 |
| Reef_forearms / Lagoon | 3 | 0.08% | 38.65 | 0.027 |
| armor_back / Foundry_steel | 2 | 0.05% | 7.37 | 0.011 |
| target / Patinated brass and salt canvas | 1 | 0.03% | 4.09 | 0.001 |
| **Box** | 3724 | 100% | 11.32 | 6.1 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.1 | 5.25 |
| **Box** | 13125 | 100% | 53.1 | 5.25 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8327 | 84.11% | 26.67 | 10.518 |
| mace / Foundry_steel | 666 | 6.73% | 17.96 | 1.09 |
| scene / background | 473 | 4.78% | 54.99 | 0.539 |
| armor_shoulder / Foundry_steel | 188 | 1.9% | 13.61 | 0.238 |
| armor_shoulder / Foundry_leather | 66 | 0.67% | 5.86 | 0.082 |
| armor_shoulder / Foundry_brass | 59 | 0.6% | 20.83 | 0.078 |
| mace / Foundry_wood | 50 | 0.51% | 11.3 | 0.045 |
| Reef_upperArms / Lagoon | 42 | 0.42% | 39.15 | 0.049 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 14.65 | 0.019 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 5.09 | 0 |
| **Box** | 9900 | 100% | 26.95 | 12.66 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1554 | 24.32% | 36.59 | 3.499 |
| armor_shoulder / Foundry_steel | 834 | 13.05% | 15.17 | 1.784 |
| armor_back / Foundry_cloth | 609 | 9.53% | 8.12 | 0.685 |
| scene / background | 476 | 7.45% | 45.45 | 0.922 |
| armor_head / Foundry_steel | 378 | 5.91% | 11.49 | 0.774 |
| Reef_Crest / Reef_Crest | 373 | 5.84% | 31.58 | 1.05 |
| Reef_upperArms / Lagoon | 359 | 5.62% | 44.02 | 0.922 |
| Reef_Strands / Reef_Strands | 357 | 5.59% | 31.77 | 1.202 |
| Reef_head / Lagoon | 325 | 5.09% | 27.24 | 0.5 |
| armor_shoulder / Foundry_brass | 202 | 3.16% | 25.25 | 0.607 |
| axe / Foundry_steel | 159 | 2.49% | 29.44 | 0.348 |
| ranged / Foundry_leather | 142 | 2.22% | 3.44 | 0.157 |
| armor_shoulder / Foundry_leather | 135 | 2.11% | 4.27 | 0.223 |
| armor_chest / Foundry_leather | 111 | 1.74% | 16.75 | 0.223 |
| armor_head / Foundry_brass | 107 | 1.67% | 26.53 | 0.406 |
| armor_back / Foundry_leather | 90 | 1.41% | 4.42 | 0.197 |
| axe / Foundry_wood | 59 | 0.92% | 10.19 | 0.125 |
| ranged / Foundry_steel | 41 | 0.64% | 14.96 | 0.121 |
| armor_hands / Foundry_steel | 21 | 0.33% | 12.03 | 0.069 |
| armor_wrist / Foundry_steel | 19 | 0.3% | 11.31 | 0.058 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.27 | 0.109 |
| armor_back / Foundry_steel | 15 | 0.23% | 10.62 | 0.032 |
| Reef_forearms / Lagoon | 4 | 0.06% | 40.41 | 0.025 |
| armor_wrist / Foundry_leather | 3 | 0.05% | 4.78 | 0.004 |
| **Box** | 6391 | 100% | 26.18 | 14.04 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2055 | 55.18% | 4.65 | 1.996 |
| armor_chest / Foundry_leather | 226 | 6.07% | 10.31 | 0.396 |
| Reef_Crest / Reef_Crest | 201 | 5.4% | 35.46 | 1.024 |
| armor_back / Foundry_leather | 192 | 5.16% | 5.44 | 0.493 |
| armor_legs / Foundry_leather | 170 | 4.56% | 2.23 | 0.08 |
| scene / background | 151 | 4.05% | 39.62 | 0.533 |
| Reef_Strands / Reef_Strands | 128 | 3.44% | 31.33 | 0.651 |
| Reef_upperArms / Lagoon | 114 | 3.06% | 50.12 | 0.39 |
| armor_waist / Foundry_steel | 100 | 2.69% | 11.14 | 0.083 |
| ranged / Foundry_leather | 52 | 1.4% | 1.93 | 0.042 |
| armor_shoulder / Foundry_brass | 47 | 1.26% | 18.59 | 0.202 |
| armor_shoulder / Foundry_leather | 45 | 1.21% | 6.77 | 0.167 |
| armor_shoulder / Foundry_steel | 42 | 1.13% | 10.93 | 0.116 |
| armor_legs / Foundry_steel | 37 | 0.99% | 3.49 | 0.012 |
| armor_waist / Foundry_leather | 36 | 0.97% | 6.9 | 0.046 |
| armor_wrist / Foundry_steel | 33 | 0.89% | 11.24 | 0.096 |
| armor_wrist / Foundry_leather | 29 | 0.78% | 5.26 | 0.042 |
| armor_hands / Foundry_steel | 26 | 0.7% | 13.61 | 0.092 |
| armor_back / Foundry_steel | 20 | 0.54% | 6.15 | 0.026 |
| target / Patinated brass and salt canvas | 12 | 0.32% | 13.2 | 0.04 |
| axe / Foundry_steel | 3 | 0.08% | 7.19 | 0.012 |
| Reef_forearms / Lagoon | 2 | 0.05% | 33.86 | 0.029 |
| armor_wrist / Foundry_brass | 1 | 0.03% | 11 | 0.004 |
| armor_hands / Foundry_leather | 1 | 0.03% | 9.82 | 0.004 |
| armor_hands / Foundry_brass | 1 | 0.03% | 21.79 | 0.004 |
| **Box** | 3724 | 100% | 10.92 | 6.58 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.1 | 5.25 |
| **Box** | 13125 | 100% | 53.1 | 5.25 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7149 | 72.21% | 27.91 | 9.653 |
| mace / Foundry_steel | 783 | 7.91% | 18.2 | 1.169 |
| scene / background | 444 | 4.48% | 53.22 | 0.549 |
| armor_wrist / Foundry_steel | 337 | 3.4% | 15.46 | 0.468 |
| armor_hands / Foundry_steel | 313 | 3.16% | 12.85 | 0.388 |
| Reef_forearms / Lagoon | 186 | 1.88% | 32.48 | 0.193 |
| Reef_upperArms / Lagoon | 169 | 1.71% | 40.39 | 0.172 |
| armor_hands / Foundry_leather | 134 | 1.35% | 4.24 | 0.109 |
| armor_shoulder / Foundry_leather | 76 | 0.77% | 5.87 | 0.125 |
| armor_head / Foundry_steel | 71 | 0.72% | 19.19 | 0.147 |
| mace / Foundry_wood | 63 | 0.64% | 9.1 | 0.035 |
| armor_head / Foundry_brass | 33 | 0.33% | 26.02 | 0.078 |
| armor_shoulder / Foundry_steel | 31 | 0.31% | 12.55 | 0.041 |
| armor_wrist / Foundry_leather | 24 | 0.24% | 11.55 | 0.043 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.34 | 0.052 |
| Reef_head / Lagoon | 13 | 0.13% | 16.58 | 0.017 |
| armor_shoulder / Foundry_brass | 13 | 0.13% | 21.75 | 0.027 |
| armor_finger2 / Foundry_brass | 13 | 0.13% | 26.9 | 0.025 |
| mace / Foundry_leather | 12 | 0.12% | 5.25 | 0.015 |
| armor_hands / Foundry_brass | 10 | 0.1% | 40.86 | 0.03 |
| armor_wrist / Foundry_brass | 7 | 0.07% | 28.33 | 0.016 |
| armor_finger2 / Foundry_steel | 2 | 0.02% | 36.53 | 0.007 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 33.84 | 0 |
| **Box** | 9900 | 100% | 26.94 | 13.36 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1169 | 18.29% | 34.9 | 2.862 |
| armor_shoulder / Foundry_steel | 784 | 12.27% | 16.12 | 1.637 |
| axe / Foundry_steel | 613 | 9.59% | 45.64 | 1.15 |
| scene / background | 525 | 8.21% | 47.28 | 0.989 |
| armor_back / Foundry_cloth | 490 | 7.67% | 8.91 | 0.641 |
| armor_head / Foundry_steel | 426 | 6.67% | 11.35 | 0.882 |
| Reef_Crest / Reef_Crest | 327 | 5.12% | 30.28 | 0.892 |
| Reef_head / Lagoon | 312 | 4.88% | 27.42 | 0.461 |
| Reef_Strands / Reef_Strands | 309 | 4.83% | 32.36 | 0.949 |
| ranged / Foundry_leather | 179 | 2.8% | 4 | 0.226 |
| ranged / Foundry_steel | 176 | 2.75% | 15.81 | 0.443 |
| ranged / Foundry_wood | 162 | 2.53% | 10.94 | 0.235 |
| Reef_upperArms / Lagoon | 143 | 2.24% | 49 | 0.339 |
| armor_shoulder / Foundry_leather | 140 | 2.19% | 5.78 | 0.311 |
| armor_shoulder / Foundry_brass | 135 | 2.11% | 22.04 | 0.396 |
| armor_chest / Foundry_leather | 125 | 1.96% | 19.11 | 0.228 |
| armor_head / Foundry_brass | 118 | 1.85% | 25.58 | 0.447 |
| armor_back / Foundry_leather | 116 | 1.82% | 4.38 | 0.161 |
| armor_wrist / Foundry_steel | 34 | 0.53% | 11.41 | 0.06 |
| armor_hands / Foundry_steel | 33 | 0.52% | 11.91 | 0.102 |
| armor_wrist / Foundry_leather | 29 | 0.45% | 5.26 | 0.024 |
| axe / Foundry_wood | 14 | 0.22% | 9.71 | 0.027 |
| armor_back / Foundry_steel | 14 | 0.22% | 6.41 | 0.01 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.25 | 0.031 |
| ranged / Foundry_brass | 6 | 0.09% | 19.07 | 0.016 |
| Reef_forearms / Lagoon | 2 | 0.03% | 33.86 | 0.017 |
| armor_wrist / Foundry_brass | 1 | 0.02% | 11 | 0.002 |
| armor_hands / Foundry_leather | 1 | 0.02% | 9.82 | 0.002 |
| armor_hands / Foundry_brass | 1 | 0.02% | 21.79 | 0.003 |
| **Box** | 6391 | 100% | 26.24 | 13.55 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2513 | 67.48% | 2.95 | 1.115 |
| Reef_Crest / Reef_Crest | 216 | 5.8% | 34.73 | 1.13 |
| Reef_Strands / Reef_Strands | 165 | 4.43% | 29.8 | 0.954 |
| armor_chest / Foundry_leather | 133 | 3.57% | 4 | 0.237 |
| Reef_upperArms / Lagoon | 106 | 2.85% | 41.86 | 0.36 |
| armor_back / Foundry_leather | 101 | 2.71% | 5.37 | 0.219 |
| armor_legs / Foundry_leather | 94 | 2.52% | 2.35 | 0.056 |
| Reef_head / Lagoon | 81 | 2.18% | 36.71 | 0.195 |
| scene / background | 74 | 1.99% | 50.95 | 0.325 |
| target / Patinated brass and salt canvas | 68 | 1.83% | 25.4 | 0.287 |
| armor_legs / Foundry_steel | 68 | 1.83% | 5.44 | 0.074 |
| armor_waist / Foundry_steel | 57 | 1.53% | 6.61 | 0.076 |
| armor_waist / Foundry_leather | 20 | 0.54% | 7.01 | 0.072 |
| armor_back / Foundry_steel | 19 | 0.51% | 13.22 | 0.07 |
| armor_shoulder / Foundry_brass | 5 | 0.13% | 32.48 | 0.015 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 15.87 | 0.002 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 35.04 | 0.002 |
| **Box** | 3724 | 100% | 9.51 | 5.19 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.1 | 5.25 |
| **Box** | 13125 | 100% | 53.1 | 5.25 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7902 | 79.82% | 27.5 | 10.239 |
| scene / background | 886 | 8.95% | 53.4 | 0.85 |
| mace / Foundry_steel | 654 | 6.61% | 14.43 | 0.804 |
| Reef_forearms / Lagoon | 125 | 1.26% | 31.27 | 0.073 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 13.28 | 0.093 |
| armor_shoulder / Foundry_steel | 75 | 0.76% | 20.46 | 0.184 |
| mace / Foundry_wood | 56 | 0.57% | 11.94 | 0.047 |
| armor_wrist / Foundry_leather | 45 | 0.45% | 8.14 | 0.05 |
| armor_hands / Foundry_steel | 30 | 0.3% | 13.52 | 0.023 |
| armor_shoulder / Foundry_brass | 24 | 0.24% | 23.11 | 0.037 |
| Reef_upperArms / Lagoon | 12 | 0.12% | 35.54 | 0.009 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 26.74 | 0.016 |
| **Box** | 9900 | 100% | 28.61 | 12.42 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1632 | 25.54% | 41.4 | 3.811 |
| scene / background | 832 | 13.02% | 45.33 | 1.189 |
| armor_back / Foundry_cloth | 823 | 12.88% | 4.38 | 0.48 |
| armor_shoulder / Foundry_steel | 468 | 7.32% | 15.26 | 0.997 |
| Reef_upperArms / Lagoon | 455 | 7.12% | 45.13 | 0.937 |
| Reef_Crest / Reef_Crest | 392 | 6.13% | 30.73 | 1.13 |
| armor_head / Foundry_steel | 391 | 6.12% | 11.99 | 0.823 |
| Reef_Strands / Reef_Strands | 373 | 5.84% | 31.83 | 1.213 |
| Reef_head / Lagoon | 285 | 4.46% | 26.59 | 0.47 |
| armor_shoulder / Foundry_leather | 204 | 3.19% | 5.29 | 0.359 |
| armor_chest / Foundry_leather | 172 | 2.69% | 7.49 | 0.231 |
| armor_shoulder / Foundry_brass | 138 | 2.16% | 28.36 | 0.344 |
| armor_head / Foundry_brass | 105 | 1.64% | 25.38 | 0.362 |
| armor_back / Foundry_leather | 62 | 0.97% | 5.76 | 0.166 |
| armor_back / Foundry_steel | 35 | 0.55% | 9.97 | 0.051 |
| Reef_forearms / Lagoon | 11 | 0.17% | 35.46 | 0.016 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 72.83 | 0.064 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 11.13 | 0.016 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 22.81 | 0 |
| **Box** | 6391 | 100% | 28.7 | 12.66 |

