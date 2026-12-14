# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2295 | 61.63% | 14.18 | 1.23 |
| armor_head / Foundry_leather | 410 | 11.01% | 13.71 | 0.336 |
| armor_chest / Foundry_leather | 292 | 7.84% | 11.73 | 0.216 |
| armor_shoulder / Foundry_leather | 204 | 5.48% | 14 | 0.148 |
| armor_legs / Foundry_leather | 139 | 3.73% | 9 | 0.092 |
| armor_back / Foundry_leather | 99 | 2.66% | 10.98 | 0.075 |
| armor_waist / Foundry_steel | 90 | 2.42% | 16.25 | 0.041 |
| armor_legs / Foundry_steel | 42 | 1.13% | 11.55 | 0.027 |
| armor_waist / Foundry_leather | 30 | 0.81% | 14.6 | 0.031 |
| Reef_head / Lagoon | 27 | 0.73% | 37.35 | 0.062 |
| scene / background | 27 | 0.73% | 21.37 | 0.045 |
| armor_head / Foundry_steel | 23 | 0.62% | 16.49 | 0.045 |
| Reef_Crest / Reef_Crest | 19 | 0.51% | 35.22 | 0.129 |
| armor_shoulder / Foundry_steel | 13 | 0.35% | 14.63 | 0.044 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 38.9 | 0.044 |
| Reef_Strands / Reef_Strands | 5 | 0.13% | 19.7 | 0.022 |
| armor_back / Foundry_steel | 2 | 0.05% | 11.36 | 0.001 |
| **Box** | 3724 | 100% | 14.07 | 2.59 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 3.683 |
| **Box** | 13125 | 100% | 53.14 | 3.68 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8321 | 84.05% | 29.83 | 9.108 |
| mace / Foundry_steel | 498 | 5.03% | 25.46 | 0.919 |
| scene / background | 473 | 4.78% | 55.37 | 0.466 |
| armor_shoulder / Foundry_steel | 170 | 1.72% | 19.05 | 0.191 |
| mace / Foundry_brass | 168 | 1.7% | 49.76 | 0.43 |
| armor_shoulder / Foundry_leather | 112 | 1.13% | 11.66 | 0.047 |
| armor_shoulder / Foundry_brass | 79 | 0.8% | 34.32 | 0.094 |
| mace / Foundry_wood | 50 | 0.51% | 16.96 | 0.032 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 18.55 | 0.014 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 12.1 | 0 |
| **Box** | 9900 | 100% | 30.71 | 11.3 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1513 | 23.67% | 39.09 | 3.002 |
| armor_back / Foundry_cloth | 808 | 12.64% | 15.28 | 0.541 |
| armor_shoulder / Foundry_steel | 780 | 12.2% | 18.71 | 1.386 |
| armor_head / Foundry_steel | 772 | 12.08% | 17.26 | 1.111 |
| scene / background | 430 | 6.73% | 44.88 | 0.731 |
| armor_shoulder / Foundry_leather | 422 | 6.6% | 13.1 | 0.297 |
| armor_head / Foundry_leather | 406 | 6.35% | 13.78 | 0.204 |
| armor_shoulder / Foundry_brass | 298 | 4.66% | 43.33 | 0.9 |
| Reef_head / Lagoon | 282 | 4.41% | 28.95 | 0.344 |
| axe / Foundry_steel | 159 | 2.49% | 32.11 | 0.302 |
| armor_head / Foundry_brass | 158 | 2.47% | 29.67 | 0.439 |
| armor_back / Foundry_leather | 73 | 1.14% | 10.7 | 0.063 |
| armor_chest / Foundry_leather | 64 | 1% | 20.34 | 0.083 |
| axe / Foundry_wood | 59 | 0.92% | 16.76 | 0.101 |
| armor_wrist / Foundry_steel | 44 | 0.69% | 15.83 | 0.103 |
| ranged / Foundry_steel | 41 | 0.64% | 19.39 | 0.102 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.52 | 0.105 |
| armor_back / Foundry_steel | 16 | 0.25% | 13.76 | 0.013 |
| armor_hands / Foundry_steel | 15 | 0.23% | 16.46 | 0.048 |
| Reef_Strands / Reef_Strands | 11 | 0.17% | 29.26 | 0.037 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 10.55 | 0.012 |
| Reef_forearms / Lagoon | 7 | 0.11% | 30.29 | 0.025 |
| Reef_Crest / Reef_Crest | 4 | 0.06% | 36.66 | 0.016 |
| ranged / Foundry_leather | 4 | 0.06% | 9.97 | 0.006 |
| **Box** | 6391 | 100% | 26.24 | 9.97 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2158 | 57.95% | 14.63 | 1.496 |
| armor_head / Foundry_leather | 331 | 8.89% | 13.52 | 0.308 |
| armor_chest / Foundry_leather | 309 | 8.3% | 12.17 | 0.293 |
| armor_legs / Foundry_leather | 170 | 4.56% | 8.78 | 0.09 |
| armor_waist / Foundry_steel | 116 | 3.11% | 15.28 | 0.069 |
| armor_shoulder / Foundry_leather | 114 | 3.06% | 13.33 | 0.088 |
| armor_back / Foundry_leather | 114 | 3.06% | 11.64 | 0.127 |
| armor_head / Foundry_steel | 56 | 1.5% | 16.3 | 0.066 |
| scene / background | 55 | 1.48% | 21.52 | 0.092 |
| armor_shoulder / Foundry_brass | 55 | 1.48% | 34.05 | 0.22 |
| armor_waist / Foundry_leather | 40 | 1.07% | 13.64 | 0.044 |
| armor_legs / Foundry_steel | 37 | 0.99% | 10.53 | 0.015 |
| armor_shoulder / Foundry_steel | 34 | 0.91% | 16.2 | 0.079 |
| armor_wrist / Foundry_steel | 27 | 0.73% | 17.49 | 0.09 |
| target / Patinated brass and salt canvas | 24 | 0.64% | 27.02 | 0.07 |
| armor_back / Foundry_steel | 24 | 0.64% | 14.29 | 0.037 |
| Reef_Crest / Reef_Crest | 20 | 0.54% | 33.39 | 0.132 |
| armor_hands / Foundry_steel | 17 | 0.46% | 18.53 | 0.034 |
| armor_wrist / Foundry_leather | 10 | 0.27% | 14.19 | 0.02 |
| Reef_Strands / Reef_Strands | 7 | 0.19% | 17.45 | 0.029 |
| armor_wrist / Foundry_brass | 3 | 0.08% | 19.82 | 0.006 |
| ranged / Foundry_leather | 1 | 0.03% | 9.99 | 0.004 |
| ranged / Foundry_steel | 1 | 0.03% | 13.65 | 0.007 |
| armor_hands / Foundry_brass | 1 | 0.03% | 23.91 | 0.002 |
| **Box** | 3724 | 100% | 14.55 | 3.42 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 3.683 |
| **Box** | 13125 | 100% | 53.14 | 3.68 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7143 | 72.15% | 30.87 | 8.372 |
| mace / Foundry_steel | 615 | 6.21% | 26.02 | 1.055 |
| scene / background | 444 | 4.48% | 53.57 | 0.479 |
| armor_wrist / Foundry_steel | 337 | 3.4% | 20.09 | 0.404 |
| armor_hands / Foundry_steel | 315 | 3.18% | 17.46 | 0.306 |
| armor_shoulder / Foundry_leather | 251 | 2.54% | 11.94 | 0.073 |
| Reef_forearms / Lagoon | 186 | 1.88% | 32.76 | 0.172 |
| mace / Foundry_brass | 167 | 1.69% | 49.85 | 0.367 |
| armor_hands / Foundry_leather | 131 | 1.32% | 10.81 | 0.091 |
| armor_head / Foundry_steel | 71 | 0.72% | 23.2 | 0.123 |
| mace / Foundry_wood | 64 | 0.65% | 15.47 | 0.022 |
| armor_head / Foundry_brass | 33 | 0.33% | 28.07 | 0.062 |
| armor_shoulder / Foundry_steel | 27 | 0.27% | 17.44 | 0.029 |
| armor_wrist / Foundry_leather | 24 | 0.24% | 16.94 | 0.035 |
| armor_shoulder / Foundry_brass | 18 | 0.18% | 26.12 | 0.03 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.46 | 0.051 |
| Reef_head / Lagoon | 13 | 0.13% | 21.25 | 0.014 |
| armor_finger2 / Foundry_brass | 13 | 0.13% | 28.43 | 0.021 |
| mace / Foundry_leather | 12 | 0.12% | 11.6 | 0.013 |
| armor_hands / Foundry_brass | 10 | 0.1% | 42.66 | 0.027 |
| armor_wrist / Foundry_brass | 7 | 0.07% | 29.97 | 0.014 |
| armor_finger2 / Foundry_steel | 2 | 0.02% | 36.46 | 0.006 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 33.84 | 0 |
| **Box** | 9900 | 100% | 30.2 | 11.76 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1163 | 18.2% | 37.23 | 2.505 |
| armor_head / Foundry_steel | 840 | 13.14% | 16.92 | 1.2 |
| armor_shoulder / Foundry_steel | 727 | 11.38% | 19.95 | 1.299 |
| armor_back / Foundry_cloth | 712 | 11.14% | 15.79 | 0.516 |
| axe / Foundry_steel | 637 | 9.97% | 47.38 | 1.012 |
| scene / background | 456 | 7.14% | 47.13 | 0.749 |
| armor_head / Foundry_leather | 327 | 5.12% | 13.67 | 0.201 |
| Reef_head / Lagoon | 266 | 4.16% | 29.37 | 0.339 |
| armor_shoulder / Foundry_leather | 249 | 3.9% | 12.67 | 0.223 |
| armor_shoulder / Foundry_brass | 212 | 3.32% | 36.05 | 0.6 |
| ranged / Foundry_steel | 189 | 2.96% | 20.48 | 0.41 |
| armor_head / Foundry_brass | 167 | 2.61% | 28.31 | 0.433 |
| ranged / Foundry_wood | 130 | 2.03% | 16.54 | 0.143 |
| armor_chest / Foundry_leather | 85 | 1.33% | 21.55 | 0.135 |
| armor_back / Foundry_leather | 55 | 0.86% | 12.08 | 0.079 |
| ranged / Foundry_leather | 47 | 0.74% | 11.22 | 0.089 |
| armor_wrist / Foundry_steel | 27 | 0.42% | 17.49 | 0.054 |
| armor_hands / Foundry_steel | 24 | 0.38% | 17.34 | 0.05 |
| armor_back / Foundry_steel | 24 | 0.38% | 14.29 | 0.022 |
| axe / Foundry_wood | 13 | 0.2% | 17.69 | 0.028 |
| Reef_Strands / Reef_Strands | 10 | 0.16% | 30.97 | 0.029 |
| armor_wrist / Foundry_leather | 10 | 0.16% | 14.19 | 0.012 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.51 | 0.029 |
| ranged / Foundry_brass | 6 | 0.09% | 21.8 | 0.014 |
| Reef_Crest / Reef_Crest | 4 | 0.06% | 36.51 | 0.015 |
| armor_wrist / Foundry_brass | 3 | 0.05% | 19.82 | 0.004 |
| armor_hands / Foundry_brass | 1 | 0.02% | 23.91 | 0.002 |
| **Box** | 6391 | 100% | 27.31 | 10.19 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2676 | 71.86% | 13.14 | 0.811 |
| armor_head / Foundry_leather | 405 | 10.88% | 12.3 | 0.21 |
| scene / background | 87 | 2.34% | 55.06 | 0.292 |
| armor_chest / Foundry_leather | 86 | 2.31% | 11.01 | 0.114 |
| armor_legs / Foundry_leather | 71 | 1.91% | 9.01 | 0.043 |
| target / Patinated brass and salt canvas | 68 | 1.83% | 28.07 | 0.242 |
| Reef_head / Lagoon | 67 | 1.8% | 38.08 | 0.168 |
| armor_back / Foundry_leather | 53 | 1.42% | 12.72 | 0.062 |
| armor_legs / Foundry_steel | 52 | 1.4% | 11.62 | 0.047 |
| armor_shoulder / Foundry_leather | 39 | 1.05% | 14.82 | 0.049 |
| armor_waist / Foundry_steel | 32 | 0.86% | 13.56 | 0.034 |
| armor_head / Foundry_steel | 24 | 0.64% | 14.13 | 0.05 |
| Reef_Crest / Reef_Crest | 22 | 0.59% | 33.7 | 0.141 |
| armor_back / Foundry_steel | 17 | 0.46% | 18.13 | 0.04 |
| Reef_Strands / Reef_Strands | 9 | 0.24% | 24.44 | 0.044 |
| armor_waist / Foundry_leather | 7 | 0.19% | 15.55 | 0.025 |
| armor_shoulder / Foundry_brass | 5 | 0.13% | 41.88 | 0.009 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 19.77 | 0.002 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 37.87 | 0.002 |
| **Box** | 3724 | 100% | 14.85 | 2.38 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 3.683 |
| **Box** | 13125 | 100% | 53.14 | 3.68 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7896 | 79.76% | 30.51 | 8.917 |
| scene / background | 881 | 8.9% | 53.61 | 0.749 |
| mace / Foundry_steel | 501 | 5.06% | 22.23 | 0.772 |
| mace / Foundry_brass | 158 | 1.6% | 46.58 | 0.419 |
| Reef_forearms / Lagoon | 127 | 1.28% | 31.3 | 0.071 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 17.57 | 0.067 |
| armor_shoulder / Foundry_steel | 69 | 0.7% | 24.12 | 0.145 |
| mace / Foundry_wood | 54 | 0.55% | 16.8 | 0.026 |
| armor_wrist / Foundry_leather | 43 | 0.43% | 13.86 | 0.034 |
| armor_shoulder / Foundry_brass | 33 | 0.33% | 37.45 | 0.043 |
| armor_hands / Foundry_steel | 31 | 0.31% | 18.37 | 0.017 |
| armor_shoulder / Foundry_leather | 16 | 0.16% | 14.27 | 0.024 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 28.04 | 0.012 |
| **Box** | 9900 | 100% | 32.06 | 11.3 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1613 | 25.24% | 42.57 | 3.386 |
| armor_back / Foundry_cloth | 992 | 15.52% | 12.59 | 0.322 |
| scene / background | 788 | 12.33% | 45.28 | 1.05 |
| armor_head / Foundry_steel | 785 | 12.28% | 16.96 | 1.104 |
| armor_shoulder / Foundry_leather | 562 | 8.79% | 14.26 | 0.457 |
| armor_head / Foundry_leather | 461 | 7.21% | 12.75 | 0.194 |
| armor_shoulder / Foundry_steel | 429 | 6.71% | 20.11 | 0.805 |
| Reef_head / Lagoon | 244 | 3.82% | 29.04 | 0.35 |
| armor_shoulder / Foundry_brass | 180 | 2.82% | 46.73 | 0.471 |
| armor_head / Foundry_brass | 158 | 2.47% | 29.77 | 0.41 |
| armor_chest / Foundry_leather | 100 | 1.56% | 13.7 | 0.078 |
| armor_back / Foundry_leather | 25 | 0.39% | 10.36 | 0.021 |
| armor_back / Foundry_steel | 20 | 0.31% | 17.5 | 0.025 |
| Reef_forearms / Lagoon | 11 | 0.17% | 35.62 | 0.017 |
| Reef_Strands / Reef_Strands | 9 | 0.14% | 28.44 | 0.026 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 73.19 | 0.06 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 16.13 | 0.013 |
| Reef_Crest / Reef_Crest | 1 | 0.02% | 32.31 | 0.003 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 26.27 | 0 |
| **Box** | 6391 | 100% | 27.57 | 8.79 |

