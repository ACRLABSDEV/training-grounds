# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2448 | 65.74% | 8.14 | 2.025 |
| armor_head / Foundry_leather | 487 | 13.08% | 5.94 | 0.355 |
| armor_head / Foundry_steel | 189 | 5.08% | 5.87 | 0.234 |
| armor_shoulder / Foundry_leather | 140 | 3.76% | 7.99 | 0.178 |
| armor_back / Foundry_leather | 106 | 2.85% | 6.1 | 0.167 |
| armor_legs / Foundry_leather | 95 | 2.55% | 2.43 | 0.074 |
| armor_chest / Foundry_leather | 68 | 1.83% | 13.57 | 0.109 |
| armor_waist / Foundry_steel | 46 | 1.24% | 11.73 | 0.038 |
| armor_legs / Foundry_steel | 41 | 1.1% | 4.67 | 0.022 |
| scene / background | 35 | 0.94% | 30.97 | 0.14 |
| armor_back / Foundry_steel | 21 | 0.56% | 6.07 | 0.023 |
| Reef_head / Lagoon | 19 | 0.51% | 37.26 | 0.066 |
| armor_shoulder / Foundry_steel | 14 | 0.38% | 9.72 | 0.062 |
| armor_waist / Foundry_leather | 8 | 0.21% | 8.18 | 0.01 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 33.47 | 0.055 |
| **Box** | 3724 | 100% | 8.04 | 3.56 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.13 | 3.774 |
| **Box** | 13125 | 100% | 53.13 | 3.77 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8324 | 84.08% | 26.66 | 10.506 |
| mace / Foundry_steel | 666 | 6.73% | 17.96 | 1.091 |
| scene / background | 473 | 4.78% | 55.15 | 0.519 |
| armor_shoulder / Foundry_steel | 188 | 1.9% | 13.43 | 0.237 |
| armor_shoulder / Foundry_leather | 111 | 1.12% | 4.47 | 0.048 |
| armor_shoulder / Foundry_brass | 59 | 0.6% | 21.81 | 0.079 |
| mace / Foundry_wood | 50 | 0.51% | 11.3 | 0.045 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 14.66 | 0.019 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 5.09 | 0 |
| **Box** | 9900 | 100% | 26.79 | 12.54 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1547 | 24.21% | 36.63 | 3.482 |
| armor_shoulder / Foundry_steel | 847 | 13.25% | 15.07 | 1.768 |
| armor_head / Foundry_steel | 645 | 10.09% | 9.45 | 0.94 |
| armor_back / Foundry_cloth | 605 | 9.47% | 9.7 | 0.65 |
| scene / background | 594 | 9.29% | 46.79 | 0.939 |
| armor_head / Foundry_leather | 413 | 6.46% | 8.06 | 0.23 |
| armor_shoulder / Foundry_leather | 390 | 6.1% | 6.21 | 0.427 |
| Reef_head / Lagoon | 280 | 4.38% | 27.19 | 0.456 |
| armor_shoulder / Foundry_brass | 226 | 3.54% | 25.82 | 0.682 |
| axe / Foundry_steel | 159 | 2.49% | 29.43 | 0.347 |
| Reef_Strands / Reef_Strands | 129 | 2.02% | 33.56 | 0.451 |
| armor_head / Foundry_brass | 123 | 1.92% | 25.62 | 0.45 |
| Reef_Crest / Reef_Crest | 96 | 1.5% | 28.47 | 0.247 |
| axe / Foundry_wood | 59 | 0.92% | 10.18 | 0.126 |
| armor_chest / Foundry_leather | 56 | 0.88% | 16.29 | 0.085 |
| armor_back / Foundry_leather | 53 | 0.83% | 4.38 | 0.044 |
| ranged / Foundry_steel | 51 | 0.8% | 14.81 | 0.161 |
| armor_wrist / Foundry_steel | 46 | 0.72% | 10.57 | 0.129 |
| armor_back / Foundry_steel | 21 | 0.33% | 6.07 | 0.015 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.14 | 0.11 |
| armor_hands / Foundry_steel | 15 | 0.23% | 11.18 | 0.057 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 3.73 | 0.013 |
| Reef_forearms / Lagoon | 7 | 0.11% | 27.15 | 0.03 |
| ranged / Foundry_leather | 4 | 0.06% | 2.87 | 0.007 |
| **Box** | 6391 | 100% | 23.15 | 11.85 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2126 | 57.09% | 9.17 | 2.128 |
| armor_head / Foundry_leather | 358 | 9.61% | 6 | 0.311 |
| scene / background | 218 | 5.85% | 46.73 | 0.549 |
| armor_head / Foundry_steel | 180 | 4.83% | 6.16 | 0.181 |
| armor_legs / Foundry_leather | 121 | 3.25% | 2.36 | 0.068 |
| armor_shoulder / Foundry_leather | 103 | 2.77% | 6.46 | 0.167 |
| armor_back / Foundry_leather | 87 | 2.34% | 6.65 | 0.206 |
| armor_chest / Foundry_leather | 77 | 2.07% | 15.42 | 0.189 |
| armor_waist / Foundry_steel | 61 | 1.64% | 11.92 | 0.047 |
| armor_wrist / Foundry_steel | 60 | 1.61% | 11.66 | 0.23 |
| armor_wrist / Foundry_leather | 57 | 1.53% | 4.78 | 0.129 |
| armor_shoulder / Foundry_brass | 45 | 1.21% | 17.05 | 0.18 |
| armor_shoulder / Foundry_steel | 42 | 1.13% | 9.9 | 0.097 |
| Reef_forearms / Lagoon | 37 | 0.99% | 37.16 | 0.256 |
| armor_legs / Foundry_steel | 37 | 0.99% | 3.49 | 0.012 |
| armor_hands / Foundry_steel | 35 | 0.94% | 14.72 | 0.142 |
| axe / Foundry_steel | 31 | 0.83% | 13.61 | 0.175 |
| target / Patinated brass and salt canvas | 18 | 0.48% | 29.73 | 0.074 |
| armor_waist / Foundry_leather | 13 | 0.35% | 8.02 | 0.014 |
| armor_back / Foundry_steel | 11 | 0.3% | 9.61 | 0.042 |
| armor_wrist / Foundry_brass | 3 | 0.08% | 16.14 | 0.008 |
| ranged / Foundry_leather | 1 | 0.03% | 3.02 | 0.005 |
| ranged / Foundry_steel | 1 | 0.03% | 7.44 | 0.008 |
| armor_hands / Foundry_leather | 1 | 0.03% | 9.96 | 0.01 |
| armor_hands / Foundry_brass | 1 | 0.03% | 20.8 | 0.003 |
| **Box** | 3724 | 100% | 11.23 | 5.23 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.13 | 3.774 |
| **Box** | 13125 | 100% | 53.13 | 3.77 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7143 | 72.15% | 27.92 | 9.62 |
| mace / Foundry_steel | 782 | 7.9% | 18.14 | 1.177 |
| scene / background | 444 | 4.48% | 53.38 | 0.522 |
| armor_wrist / Foundry_steel | 337 | 3.4% | 15.45 | 0.468 |
| armor_hands / Foundry_steel | 315 | 3.18% | 12.74 | 0.384 |
| armor_shoulder / Foundry_leather | 251 | 2.54% | 4.67 | 0.078 |
| Reef_forearms / Lagoon | 186 | 1.88% | 32.24 | 0.203 |
| armor_hands / Foundry_leather | 131 | 1.32% | 4.18 | 0.105 |
| armor_head / Foundry_steel | 71 | 0.72% | 19.26 | 0.148 |
| mace / Foundry_wood | 64 | 0.65% | 8.91 | 0.032 |
| armor_head / Foundry_brass | 33 | 0.33% | 25.73 | 0.073 |
| armor_shoulder / Foundry_steel | 29 | 0.29% | 13.09 | 0.042 |
| armor_wrist / Foundry_leather | 24 | 0.24% | 11.81 | 0.044 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.34 | 0.052 |
| armor_shoulder / Foundry_brass | 16 | 0.16% | 22.23 | 0.032 |
| Reef_head / Lagoon | 13 | 0.13% | 16.6 | 0.017 |
| armor_finger2 / Foundry_brass | 13 | 0.13% | 26.68 | 0.025 |
| mace / Foundry_leather | 12 | 0.12% | 4.84 | 0.016 |
| armor_hands / Foundry_brass | 10 | 0.1% | 40.87 | 0.03 |
| armor_wrist / Foundry_brass | 7 | 0.07% | 28.39 | 0.016 |
| armor_finger2 / Foundry_steel | 2 | 0.02% | 36.14 | 0.006 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 33.84 | 0 |
| **Box** | 9900 | 100% | 26.32 | 13.09 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1186 | 18.56% | 34.89 | 2.941 |
| armor_shoulder / Foundry_steel | 785 | 12.28% | 16.16 | 1.673 |
| armor_head / Foundry_steel | 721 | 11.28% | 9.05 | 1.071 |
| axe / Foundry_steel | 668 | 10.45% | 44.82 | 1.209 |
| scene / background | 587 | 9.18% | 48.1 | 0.969 |
| armor_back / Foundry_cloth | 432 | 6.76% | 11.15 | 0.506 |
| Reef_head / Lagoon | 266 | 4.16% | 27.11 | 0.43 |
| armor_head / Foundry_leather | 261 | 4.08% | 9.21 | 0.212 |
| armor_shoulder / Foundry_leather | 237 | 3.71% | 5.75 | 0.285 |
| ranged / Foundry_steel | 202 | 3.16% | 15.39 | 0.5 |
| armor_shoulder / Foundry_brass | 156 | 2.44% | 22.26 | 0.453 |
| ranged / Foundry_wood | 137 | 2.14% | 10.45 | 0.177 |
| armor_head / Foundry_brass | 132 | 2.07% | 24.5 | 0.472 |
| Reef_Strands / Reef_Strands | 119 | 1.86% | 36.06 | 0.366 |
| Reef_Crest / Reef_Crest | 108 | 1.69% | 28.03 | 0.25 |
| armor_chest / Foundry_leather | 77 | 1.2% | 18.97 | 0.173 |
| armor_wrist / Foundry_steel | 61 | 0.95% | 11.72 | 0.139 |
| armor_wrist / Foundry_leather | 57 | 0.89% | 4.78 | 0.074 |
| ranged / Foundry_leather | 47 | 0.74% | 4.49 | 0.096 |
| armor_hands / Foundry_steel | 43 | 0.67% | 13.53 | 0.134 |
| Reef_forearms / Lagoon | 37 | 0.58% | 37.16 | 0.147 |
| armor_back / Foundry_leather | 30 | 0.47% | 2.95 | 0.03 |
| axe / Foundry_wood | 13 | 0.2% | 9.42 | 0.026 |
| armor_back / Foundry_steel | 11 | 0.17% | 9.61 | 0.024 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.25 | 0.031 |
| ranged / Foundry_brass | 6 | 0.09% | 19.14 | 0.016 |
| armor_wrist / Foundry_brass | 3 | 0.05% | 16.14 | 0.005 |
| armor_hands / Foundry_leather | 1 | 0.02% | 9.96 | 0.006 |
| armor_hands / Foundry_brass | 1 | 0.02% | 20.8 | 0.003 |
| **Box** | 6391 | 100% | 24.83 | 12.42 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2638 | 70.84% | 6.31 | 0.938 |
| armor_head / Foundry_leather | 471 | 12.65% | 4.81 | 0.228 |
| armor_head / Foundry_steel | 127 | 3.41% | 4.47 | 0.124 |
| armor_chest / Foundry_leather | 75 | 2.01% | 3.83 | 0.102 |
| target / Patinated brass and salt canvas | 68 | 1.83% | 25.36 | 0.289 |
| armor_back / Foundry_leather | 67 | 1.8% | 5.91 | 0.127 |
| Reef_head / Lagoon | 59 | 1.58% | 38.64 | 0.166 |
| armor_legs / Foundry_leather | 52 | 1.4% | 2.41 | 0.028 |
| scene / background | 48 | 1.29% | 49.51 | 0.221 |
| armor_legs / Foundry_steel | 43 | 1.15% | 5.24 | 0.047 |
| armor_shoulder / Foundry_leather | 31 | 0.83% | 8.28 | 0.059 |
| armor_waist / Foundry_steel | 19 | 0.51% | 7.41 | 0.026 |
| armor_back / Foundry_steel | 16 | 0.43% | 13.51 | 0.047 |
| armor_shoulder / Foundry_brass | 5 | 0.13% | 32.72 | 0.014 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 12.82 | 0.002 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 20.74 | 0.002 |
| armor_waist / Foundry_leather | 1 | 0.03% | 17.16 | 0.008 |
| **Box** | 3724 | 100% | 7.45 | 2.43 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.13 | 3.774 |
| **Box** | 13125 | 100% | 53.13 | 3.77 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7898 | 79.78% | 27.51 | 10.243 |
| scene / background | 881 | 8.9% | 53.48 | 0.814 |
| mace / Foundry_steel | 659 | 6.66% | 14.57 | 0.828 |
| Reef_forearms / Lagoon | 127 | 1.28% | 30.87 | 0.085 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 13.26 | 0.092 |
| armor_shoulder / Foundry_steel | 76 | 0.77% | 20.09 | 0.183 |
| mace / Foundry_wood | 54 | 0.55% | 11.19 | 0.04 |
| armor_wrist / Foundry_leather | 43 | 0.43% | 7.71 | 0.044 |
| armor_hands / Foundry_steel | 31 | 0.31% | 13.99 | 0.022 |
| armor_shoulder / Foundry_brass | 24 | 0.24% | 24.04 | 0.036 |
| armor_shoulder / Foundry_leather | 16 | 0.16% | 7.45 | 0.03 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 25.38 | 0.014 |
| **Box** | 9900 | 100% | 28.56 | 12.43 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1621 | 25.36% | 41.3 | 3.738 |
| armor_back / Foundry_cloth | 988 | 15.46% | 5.97 | 0.452 |
| scene / background | 776 | 12.14% | 44.97 | 1.131 |
| armor_head / Foundry_steel | 668 | 10.45% | 9.39 | 1.047 |
| armor_shoulder / Foundry_leather | 536 | 8.39% | 7.77 | 0.49 |
| armor_shoulder / Foundry_steel | 468 | 7.32% | 15.15 | 0.983 |
| armor_head / Foundry_leather | 450 | 7.04% | 6.49 | 0.199 |
| Reef_head / Lagoon | 241 | 3.77% | 27.09 | 0.418 |
| armor_shoulder / Foundry_brass | 138 | 2.16% | 28.37 | 0.341 |
| Reef_Strands / Reef_Strands | 127 | 1.99% | 35.2 | 0.4 |
| armor_head / Foundry_brass | 119 | 1.86% | 24.85 | 0.401 |
| Reef_Crest / Reef_Crest | 104 | 1.63% | 26.95 | 0.265 |
| armor_chest / Foundry_leather | 88 | 1.38% | 7.23 | 0.087 |
| armor_back / Foundry_leather | 25 | 0.39% | 4.65 | 0.024 |
| armor_back / Foundry_steel | 18 | 0.28% | 12.46 | 0.032 |
| Reef_forearms / Lagoon | 11 | 0.17% | 34.94 | 0.02 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 72.83 | 0.064 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 11.25 | 0.015 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 22.73 | 0 |
| **Box** | 6391 | 100% | 23.61 | 10.11 |

