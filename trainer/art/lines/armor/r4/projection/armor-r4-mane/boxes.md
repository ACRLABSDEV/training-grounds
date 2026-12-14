# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2301 | 61.79% | 19.61 | 2.154 |
| armor_head / Foundry_leather | 432 | 11.6% | 16.74 | 0.388 |
| armor_chest / Foundry_leather | 287 | 7.71% | 14.21 | 0.212 |
| armor_shoulder / Foundry_leather | 203 | 5.45% | 16.08 | 0.189 |
| armor_legs / Foundry_leather | 132 | 3.54% | 7.9 | 0.118 |
| armor_back / Foundry_leather | 102 | 2.74% | 12.48 | 0.115 |
| armor_waist / Foundry_steel | 90 | 2.42% | 17.2 | 0.052 |
| armor_legs / Foundry_steel | 42 | 1.13% | 11.3 | 0.032 |
| armor_waist / Foundry_leather | 30 | 0.81% | 16.49 | 0.05 |
| Reef_head / Lagoon | 27 | 0.73% | 38.7 | 0.061 |
| armor_head / Foundry_steel | 21 | 0.56% | 16.99 | 0.038 |
| scene / background | 21 | 0.56% | 22.23 | 0.052 |
| armor_shoulder / Foundry_steel | 13 | 0.35% | 13.33 | 0.046 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 38.96 | 0.044 |
| Reef_Crest / Reef_Crest | 7 | 0.19% | 31.96 | 0.054 |
| armor_back / Foundry_steel | 5 | 0.13% | 12.45 | 0.005 |
| Reef_Strands / Reef_Strands | 4 | 0.11% | 18.54 | 0.014 |
| **Box** | 3724 | 100% | 18.04 | 3.62 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.24 | 6.008 |
| **Box** | 13125 | 100% | 53.24 | 6.01 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8359 | 84.43% | 32.3 | 8.945 |
| scene / background | 487 | 4.92% | 55.26 | 0.551 |
| mace / Foundry_steel | 439 | 4.43% | 22.98 | 0.908 |
| mace / Foundry_brass | 175 | 1.77% | 55.31 | 0.439 |
| armor_shoulder / Foundry_steel | 170 | 1.72% | 19 | 0.208 |
| armor_shoulder / Foundry_leather | 112 | 1.13% | 12.53 | 0.064 |
| armor_shoulder / Foundry_brass | 79 | 0.8% | 39.06 | 0.106 |
| mace / Foundry_wood | 50 | 0.51% | 20.64 | 0.032 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 19.06 | 0.016 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 12.33 | 0 |
| **Box** | 9900 | 100% | 32.92 | 11.27 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1482 | 23.19% | 41.42 | 2.711 |
| armor_back / Foundry_cloth | 828 | 12.96% | 18.78 | 0.668 |
| armor_shoulder / Foundry_steel | 780 | 12.2% | 19.03 | 1.49 |
| armor_head / Foundry_steel | 722 | 11.3% | 16.33 | 1.181 |
| scene / background | 443 | 6.93% | 45.35 | 0.712 |
| armor_shoulder / Foundry_leather | 421 | 6.59% | 14.4 | 0.363 |
| armor_head / Foundry_leather | 408 | 6.38% | 16.9 | 0.226 |
| armor_shoulder / Foundry_brass | 298 | 4.66% | 43.64 | 0.838 |
| Reef_head / Lagoon | 283 | 4.43% | 32.3 | 0.303 |
| armor_head / Foundry_brass | 251 | 3.93% | 37.1 | 0.655 |
| axe / Foundry_steel | 159 | 2.49% | 32.42 | 0.313 |
| armor_chest / Foundry_leather | 65 | 1.02% | 22.5 | 0.081 |
| armor_back / Foundry_leather | 63 | 0.99% | 10.42 | 0.047 |
| axe / Foundry_wood | 59 | 0.92% | 19.82 | 0.095 |
| armor_wrist / Foundry_steel | 44 | 0.69% | 15.31 | 0.113 |
| armor_back / Foundry_steel | 19 | 0.3% | 13.66 | 0.018 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.65 | 0.102 |
| armor_hands / Foundry_steel | 15 | 0.23% | 16.23 | 0.05 |
| ranged / Foundry_steel | 10 | 0.16% | 18.81 | 0.035 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 9.66 | 0.012 |
| Reef_forearms / Lagoon | 7 | 0.11% | 29.98 | 0.026 |
| Reef_Strands / Reef_Strands | 4 | 0.06% | 29.63 | 0.014 |
| ranged / Foundry_leather | 4 | 0.06% | 8.84 | 0.006 |
| Reef_Crest / Reef_Crest | 1 | 0.02% | 39.18 | 0.001 |
| **Box** | 6391 | 100% | 28.09 | 10.06 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2167 | 58.19% | 19.88 | 2.349 |
| armor_head / Foundry_leather | 344 | 9.24% | 16.22 | 0.32 |
| armor_chest / Foundry_leather | 306 | 8.22% | 14.72 | 0.3 |
| armor_legs / Foundry_leather | 170 | 4.56% | 7.68 | 0.129 |
| armor_waist / Foundry_steel | 116 | 3.11% | 15.95 | 0.094 |
| armor_shoulder / Foundry_leather | 114 | 3.06% | 14.69 | 0.12 |
| armor_back / Foundry_leather | 112 | 3.01% | 13.24 | 0.186 |
| armor_head / Foundry_steel | 63 | 1.69% | 17.03 | 0.076 |
| armor_shoulder / Foundry_brass | 55 | 1.48% | 41.05 | 0.245 |
| scene / background | 49 | 1.32% | 21.63 | 0.089 |
| armor_waist / Foundry_leather | 40 | 1.07% | 16.18 | 0.075 |
| armor_legs / Foundry_steel | 37 | 0.99% | 10.17 | 0.018 |
| armor_shoulder / Foundry_steel | 34 | 0.91% | 16.26 | 0.092 |
| armor_wrist / Foundry_steel | 27 | 0.73% | 17.92 | 0.099 |
| armor_back / Foundry_steel | 24 | 0.64% | 14.41 | 0.047 |
| target / Patinated brass and salt canvas | 21 | 0.56% | 30.18 | 0.067 |
| armor_hands / Foundry_steel | 17 | 0.46% | 18.93 | 0.036 |
| armor_wrist / Foundry_leather | 10 | 0.27% | 14.67 | 0.021 |
| Reef_Crest / Reef_Crest | 6 | 0.16% | 25.87 | 0.036 |
| Reef_Strands / Reef_Strands | 6 | 0.16% | 17.45 | 0.02 |
| armor_wrist / Foundry_brass | 3 | 0.08% | 24.75 | 0.01 |
| ranged / Foundry_steel | 2 | 0.05% | 18.55 | 0.008 |
| armor_hands / Foundry_brass | 1 | 0.03% | 27.59 | 0.004 |
| **Box** | 3724 | 100% | 18.2 | 4.44 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.24 | 6.008 |
| **Box** | 13125 | 100% | 53.24 | 6.01 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7188 | 72.61% | 33.42 | 8.143 |
| mace / Foundry_steel | 555 | 5.61% | 23.02 | 0.996 |
| scene / background | 447 | 4.52% | 53.47 | 0.518 |
| armor_wrist / Foundry_steel | 337 | 3.4% | 19.99 | 0.421 |
| armor_hands / Foundry_steel | 315 | 3.18% | 17.32 | 0.32 |
| armor_shoulder / Foundry_leather | 251 | 2.54% | 13.77 | 0.111 |
| Reef_forearms / Lagoon | 186 | 1.88% | 34.38 | 0.155 |
| mace / Foundry_brass | 179 | 1.81% | 55.35 | 0.391 |
| armor_hands / Foundry_leather | 131 | 1.32% | 10.32 | 0.098 |
| armor_head / Foundry_steel | 71 | 0.72% | 22.96 | 0.127 |
| mace / Foundry_wood | 64 | 0.65% | 19.28 | 0.031 |
| armor_head / Foundry_brass | 33 | 0.33% | 35.63 | 0.056 |
| armor_shoulder / Foundry_steel | 27 | 0.27% | 17.39 | 0.029 |
| armor_wrist / Foundry_leather | 24 | 0.24% | 16.9 | 0.038 |
| armor_shoulder / Foundry_brass | 18 | 0.18% | 27.56 | 0.033 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.65 | 0.049 |
| Reef_head / Lagoon | 13 | 0.13% | 23.7 | 0.014 |
| armor_finger2 / Foundry_brass | 13 | 0.13% | 27.77 | 0.022 |
| mace / Foundry_leather | 12 | 0.12% | 11.78 | 0.013 |
| armor_hands / Foundry_brass | 10 | 0.1% | 38.1 | 0.023 |
| armor_wrist / Foundry_brass | 7 | 0.07% | 33.27 | 0.015 |
| armor_finger2 / Foundry_steel | 2 | 0.02% | 36.58 | 0.006 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 35.36 | 0 |
| **Box** | 9900 | 100% | 32.15 | 11.61 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1133 | 17.73% | 39.38 | 2.319 |
| armor_head / Foundry_steel | 764 | 11.95% | 15.67 | 1.217 |
| armor_back / Foundry_cloth | 731 | 11.44% | 18.8 | 0.682 |
| armor_shoulder / Foundry_steel | 729 | 11.41% | 20.45 | 1.415 |
| axe / Foundry_steel | 637 | 9.97% | 47.56 | 1.023 |
| scene / background | 441 | 6.9% | 46.83 | 0.82 |
| armor_head / Foundry_leather | 322 | 5.04% | 16.68 | 0.227 |
| armor_head / Foundry_brass | 282 | 4.41% | 36.17 | 0.739 |
| Reef_head / Lagoon | 266 | 4.16% | 32.36 | 0.296 |
| armor_shoulder / Foundry_leather | 250 | 3.91% | 13.37 | 0.28 |
| armor_shoulder / Foundry_brass | 212 | 3.32% | 40.19 | 0.637 |
| ranged / Foundry_steel | 205 | 3.21% | 20.9 | 0.432 |
| ranged / Foundry_wood | 128 | 2% | 17.64 | 0.162 |
| armor_chest / Foundry_leather | 85 | 1.33% | 24.41 | 0.145 |
| armor_back / Foundry_leather | 53 | 0.83% | 12.22 | 0.074 |
| ranged / Foundry_leather | 38 | 0.59% | 11.17 | 0.085 |
| armor_wrist / Foundry_steel | 27 | 0.42% | 17.92 | 0.059 |
| armor_hands / Foundry_steel | 24 | 0.38% | 17.56 | 0.053 |
| armor_back / Foundry_steel | 24 | 0.38% | 14.41 | 0.027 |
| axe / Foundry_wood | 13 | 0.2% | 20.69 | 0.036 |
| armor_wrist / Foundry_leather | 10 | 0.16% | 14.67 | 0.012 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.66 | 0.029 |
| Reef_Strands / Reef_Strands | 3 | 0.05% | 29.48 | 0.007 |
| armor_wrist / Foundry_brass | 3 | 0.05% | 24.75 | 0.006 |
| ranged / Foundry_brass | 3 | 0.05% | 29.05 | 0.009 |
| armor_hands / Foundry_brass | 1 | 0.02% | 27.59 | 0.003 |
| **Box** | 6391 | 100% | 28.84 | 10.79 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 2691 | 72.26% | 18.64 | 2.021 |
| armor_head / Foundry_leather | 427 | 11.47% | 15.64 | 0.309 |
| armor_chest / Foundry_leather | 84 | 2.26% | 12.95 | 0.105 |
| scene / background | 71 | 1.91% | 54.61 | 0.27 |
| armor_legs / Foundry_leather | 71 | 1.91% | 7.81 | 0.066 |
| target / Patinated brass and salt canvas | 68 | 1.83% | 31.86 | 0.212 |
| Reef_head / Lagoon | 66 | 1.77% | 38.79 | 0.147 |
| armor_legs / Foundry_steel | 52 | 1.4% | 11.08 | 0.059 |
| armor_back / Foundry_leather | 51 | 1.37% | 14.97 | 0.097 |
| armor_shoulder / Foundry_leather | 39 | 1.05% | 16.16 | 0.051 |
| armor_waist / Foundry_steel | 32 | 0.86% | 12.63 | 0.049 |
| armor_head / Foundry_steel | 23 | 0.62% | 14.38 | 0.047 |
| armor_back / Foundry_steel | 17 | 0.46% | 19.2 | 0.043 |
| Reef_Crest / Reef_Crest | 11 | 0.3% | 26.93 | 0.055 |
| armor_waist / Foundry_leather | 7 | 0.19% | 16.19 | 0.028 |
| armor_shoulder / Foundry_brass | 5 | 0.13% | 43.17 | 0.008 |
| Reef_Strands / Reef_Strands | 5 | 0.13% | 21.05 | 0.011 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 25.17 | 0.004 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 39.11 | 0.002 |
| **Box** | 3724 | 100% | 19.06 | 3.58 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.24 | 6.008 |
| **Box** | 13125 | 100% | 53.24 | 6.01 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7932 | 80.12% | 32.94 | 8.726 |
| scene / background | 887 | 8.96% | 53.6 | 0.852 |
| mace / Foundry_steel | 463 | 4.68% | 20.51 | 0.747 |
| mace / Foundry_brass | 154 | 1.56% | 52.79 | 0.396 |
| Reef_forearms / Lagoon | 127 | 1.28% | 33.09 | 0.058 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 17.98 | 0.072 |
| armor_shoulder / Foundry_steel | 69 | 0.7% | 23.97 | 0.153 |
| mace / Foundry_wood | 54 | 0.55% | 20.69 | 0.029 |
| armor_wrist / Foundry_leather | 43 | 0.43% | 13.15 | 0.045 |
| armor_shoulder / Foundry_brass | 33 | 0.33% | 44.27 | 0.047 |
| armor_hands / Foundry_steel | 31 | 0.31% | 18.61 | 0.018 |
| armor_shoulder / Foundry_leather | 16 | 0.16% | 15.62 | 0.024 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 25 | 0.01 |
| **Box** | 9900 | 100% | 34.14 | 11.18 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1577 | 24.68% | 44.38 | 3.042 |
| armor_back / Foundry_cloth | 1001 | 15.66% | 15.9 | 0.526 |
| scene / background | 785 | 12.28% | 45.23 | 1.072 |
| armor_head / Foundry_steel | 720 | 11.27% | 15.57 | 1.082 |
| armor_shoulder / Foundry_leather | 562 | 8.79% | 15.38 | 0.547 |
| armor_head / Foundry_leather | 458 | 7.17% | 15.99 | 0.236 |
| armor_shoulder / Foundry_steel | 429 | 6.71% | 20.25 | 0.833 |
| armor_head / Foundry_brass | 265 | 4.15% | 36.55 | 0.677 |
| Reef_head / Lagoon | 244 | 3.82% | 32.4 | 0.288 |
| armor_shoulder / Foundry_brass | 180 | 2.82% | 44.76 | 0.398 |
| armor_chest / Foundry_leather | 99 | 1.55% | 15.82 | 0.082 |
| armor_back / Foundry_leather | 25 | 0.39% | 10.11 | 0.025 |
| armor_back / Foundry_steel | 20 | 0.31% | 18.43 | 0.027 |
| Reef_forearms / Lagoon | 11 | 0.17% | 36.02 | 0.017 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 73.34 | 0.055 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 15.95 | 0.013 |
| Reef_Strands / Reef_Strands | 2 | 0.03% | 17.15 | 0.006 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 26.23 | 0 |
| **Box** | 6391 | 100% | 29.14 | 8.93 |

