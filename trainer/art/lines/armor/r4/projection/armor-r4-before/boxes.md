# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1188 | 31.9% | 33.14 | 5.297 |
| armor_chest / Foundry_leather | 836 | 22.45% | 8.89 | 1.789 |
| Reef_upperArms / Lagoon | 269 | 7.22% | 46.12 | 0.949 |
| Reef_Crest / Reef_Crest | 218 | 5.85% | 36.45 | 0.959 |
| Reef_Strands / Reef_Strands | 185 | 4.97% | 32.61 | 1.047 |
| ranged / Foundry_wood | 171 | 4.59% | 14.52 | 0.437 |
| scene / background | 154 | 4.14% | 45.42 | 0.565 |
| ranged / Foundry_brass | 128 | 3.44% | 36.89 | 0.684 |
| armor_back / Foundry_leather | 98 | 2.63% | 16.96 | 0.256 |
| ranged / Foundry_steel | 88 | 2.36% | 24.16 | 0.411 |
| armor_legs / Foundry_leather | 70 | 1.88% | 8.05 | 0.21 |
| ranged / Foundry_leather | 50 | 1.34% | 22.52 | 0.395 |
| armor_waist / Foundry_steel | 49 | 1.32% | 28.86 | 0.089 |
| Reef_head / Lagoon | 48 | 1.29% | 35.51 | 0.074 |
| armor_waist / Foundry_leather | 36 | 0.97% | 29.55 | 0.291 |
| armor_shoulder / Foundry_leather | 34 | 0.91% | 17.45 | 0.262 |
| armor_back / Foundry_brass | 27 | 0.73% | 46.81 | 0.191 |
| armor_legs / Foundry_steel | 27 | 0.73% | 14.14 | 0.037 |
| armor_shoulder / Foundry_brass | 15 | 0.4% | 45.46 | 0.111 |
| armor_waist / Foundry_brass | 10 | 0.27% | 43.92 | 0.068 |
| armor_shoulder / Foundry_steel | 9 | 0.24% | 23.76 | 0.094 |
| armor_legs / Foundry_brass | 6 | 0.16% | 39.94 | 0.036 |
| armor_back / Foundry_steel | 5 | 0.13% | 56.7 | 0.027 |
| Reef_forearms / Lagoon | 3 | 0.08% | 50.36 | 0.038 |
| **Box** | 3724 | 100% | 27.2 | 14.32 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 36.3 | 3.104 |
| **Box** | 13125 | 100% | 36.3 | 3.1 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8260 | 83.43% | 26.65 | 10.505 |
| scene / background | 477 | 4.82% | 48.04 | 0.43 |
| mace / Foundry_steel | 353 | 3.57% | 46.64 | 0.823 |
| mace / Foundry_brass | 330 | 3.33% | 57.35 | 0.838 |
| armor_shoulder / Foundry_brass | 180 | 1.82% | 47.8 | 0.392 |
| armor_shoulder / Foundry_steel | 121 | 1.22% | 32.93 | 0.215 |
| armor_shoulder / Foundry_leather | 58 | 0.59% | 12.6 | 0.131 |
| mace / Foundry_wood | 51 | 0.52% | 27.16 | 0.06 |
| Reef_upperArms / Lagoon | 41 | 0.41% | 41.11 | 0.033 |
| armor_wrist / Foundry_brass | 20 | 0.2% | 51.73 | 0.036 |
| armor_wrist / Foundry_steel | 6 | 0.06% | 38.74 | 0.005 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 21.04 | 0.002 |
| **Box** | 9900 | 100% | 29.92 | 13.47 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1200 | 18.78% | 39.75 | 2.757 |
| armor_shoulder / Foundry_brass | 806 | 12.61% | 54.6 | 2.736 |
| scene / background | 523 | 8.18% | 30.98 | 0.726 |
| armor_shoulder / Foundry_steel | 424 | 6.63% | 45.46 | 1.613 |
| armor_chest / Foundry_leather | 401 | 6.27% | 9.84 | 0.569 |
| Reef_upperArms / Lagoon | 378 | 5.91% | 44.76 | 0.891 |
| Reef_Crest / Reef_Crest | 372 | 5.82% | 31.82 | 1.051 |
| Reef_Strands / Reef_Strands | 357 | 5.59% | 32.01 | 1.185 |
| armor_head / Foundry_brass | 329 | 5.15% | 50.23 | 1.319 |
| Reef_head / Lagoon | 324 | 5.07% | 27.45 | 0.55 |
| armor_head / Foundry_steel | 230 | 3.6% | 27.48 | 0.566 |
| axe / Foundry_steel | 185 | 2.89% | 36.94 | 0.584 |
| ranged / Foundry_brass | 165 | 2.58% | 42.69 | 0.718 |
| armor_shoulder / Foundry_leather | 149 | 2.33% | 15.14 | 0.567 |
| ranged / Foundry_steel | 121 | 1.89% | 17.11 | 0.521 |
| armor_back / Foundry_leather | 98 | 1.53% | 18.03 | 0.187 |
| ranged / Foundry_wood | 64 | 1% | 15.07 | 0.124 |
| axe / Foundry_brass | 57 | 0.89% | 46.73 | 0.154 |
| axe / Foundry_wood | 37 | 0.58% | 24.22 | 0.03 |
| armor_back / Foundry_cloth | 36 | 0.56% | 14.22 | 0.114 |
| armor_wrist / Foundry_steel | 25 | 0.39% | 21.94 | 0.122 |
| armor_hands / Foundry_steel | 19 | 0.3% | 55.19 | 0.084 |
| ranged / Foundry_leather | 19 | 0.3% | 33.11 | 0.086 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 66.17 | 0.101 |
| armor_wrist / Foundry_brass | 17 | 0.27% | 38.15 | 0.083 |
| armor_back / Foundry_brass | 11 | 0.17% | 55.28 | 0.041 |
| Reef_forearms / Lagoon | 10 | 0.16% | 39.67 | 0.047 |
| armor_hands / Foundry_brass | 9 | 0.14% | 51.14 | 0.041 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 15.83 | 0.034 |
| **Box** | 6391 | 100% | 36.57 | 17.6 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1654 | 44.41% | 35.69 | 7.935 |
| armor_chest / Foundry_leather | 839 | 22.53% | 7.45 | 1.812 |
| ranged / Foundry_steel | 295 | 7.92% | 28.97 | 1.361 |
| ranged / Foundry_brass | 231 | 6.2% | 48.02 | 1.817 |
| Reef_Crest / Reef_Crest | 132 | 3.54% | 36.98 | 0.648 |
| ranged / Foundry_wood | 95 | 2.55% | 29.12 | 0.353 |
| Reef_Strands / Reef_Strands | 94 | 2.52% | 31.21 | 0.503 |
| Reef_head / Lagoon | 92 | 2.47% | 32.51 | 0.244 |
| target / Patinated brass and salt canvas | 85 | 2.28% | 21.98 | 0.307 |
| Reef_upperArms / Lagoon | 65 | 1.75% | 41.39 | 0.196 |
| ranged / Foundry_leather | 58 | 1.56% | 51.45 | 0.362 |
| scene / background | 40 | 1.07% | 35.74 | 0.117 |
| armor_back / Foundry_brass | 18 | 0.48% | 59.27 | 0.124 |
| mace / Foundry_steel | 9 | 0.24% | 44.57 | 0.035 |
| armor_waist / Foundry_leather | 5 | 0.13% | 18.53 | 0.045 |
| armor_back / Foundry_leather | 4 | 0.11% | 15.98 | 0.009 |
| mace / Foundry_brass | 3 | 0.08% | 49.98 | 0.023 |
| armor_back / Foundry_steel | 3 | 0.08% | 70.38 | 0.003 |
| armor_feet / Foundry_leather | 2 | 0.05% | 4.12 | 0.001 |
| **Box** | 3724 | 100% | 29.39 | 15.89 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 36.3 | 3.104 |
| **Box** | 13125 | 100% | 36.3 | 3.1 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8936 | 90.26% | 26.31 | 11.476 |
| scene / background | 897 | 9.06% | 45.9 | 0.692 |
| armor_shoulder / Foundry_brass | 54 | 0.55% | 47.32 | 0.091 |
| armor_shoulder / Foundry_steel | 13 | 0.13% | 31.38 | 0.024 |
| **Box** | 9900 | 100% | 28.2 | 12.28 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1723 | 26.96% | 39.75 | 3.837 |
| scene / background | 847 | 13.25% | 31.85 | 1.044 |
| armor_chest / Foundry_leather | 499 | 7.81% | 6.69 | 0.472 |
| armor_shoulder / Foundry_brass | 410 | 6.42% | 52.93 | 1.384 |
| Reef_upperArms / Lagoon | 407 | 6.37% | 43.58 | 0.922 |
| Reef_Crest / Reef_Crest | 329 | 5.15% | 31.81 | 0.969 |
| Reef_Strands / Reef_Strands | 298 | 4.66% | 31.5 | 0.941 |
| Reef_head / Lagoon | 290 | 4.54% | 24.26 | 0.477 |
| armor_head / Foundry_brass | 271 | 4.24% | 50.42 | 1.188 |
| ranged / Foundry_steel | 243 | 3.8% | 29.25 | 0.643 |
| armor_shoulder / Foundry_leather | 199 | 3.11% | 15.73 | 0.45 |
| armor_head / Foundry_steel | 185 | 2.89% | 26.66 | 0.518 |
| armor_shoulder / Foundry_steel | 155 | 2.43% | 44.87 | 0.637 |
| ranged / Foundry_brass | 135 | 2.11% | 48.56 | 0.692 |
| armor_back / Foundry_leather | 134 | 2.1% | 19.19 | 0.322 |
| mace / Foundry_brass | 66 | 1.03% | 57.34 | 0.239 |
| mace / Foundry_steel | 56 | 0.88% | 49.3 | 0.182 |
| armor_back / Foundry_cloth | 35 | 0.55% | 15.84 | 0.119 |
| armor_wrist / Foundry_steel | 26 | 0.41% | 19.47 | 0.089 |
| ranged / Foundry_leather | 15 | 0.23% | 44.47 | 0.056 |
| armor_wrist / Foundry_brass | 15 | 0.23% | 35.15 | 0.062 |
| ranged / Foundry_wood | 13 | 0.2% | 27.64 | 0.077 |
| armor_wrist / Foundry_leather | 12 | 0.19% | 16.25 | 0.044 |
| armor_back / Foundry_brass | 12 | 0.19% | 58.84 | 0.039 |
| Reef_forearms / Lagoon | 9 | 0.14% | 30.15 | 0.024 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 49.68 | 0.038 |
| **Box** | 6391 | 100% | 34.54 | 15.46 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1220 | 32.76% | 33.58 | 6.514 |
| armor_chest / Foundry_leather | 741 | 19.9% | 11.52 | 1.533 |
| scene / background | 435 | 11.68% | 38.61 | 1.231 |
| target / Patinated brass and salt canvas | 160 | 4.3% | 23.24 | 0.766 |
| armor_legs / Foundry_leather | 140 | 3.76% | 6.9 | 0.404 |
| armor_back / Foundry_leather | 100 | 2.69% | 18.32 | 0.383 |
| armor_waist / Foundry_steel | 100 | 2.69% | 21.63 | 0.241 |
| armor_shoulder / Foundry_brass | 97 | 2.6% | 55.16 | 0.513 |
| Reef_Crest / Reef_Crest | 95 | 2.55% | 37.77 | 0.435 |
| ranged / Foundry_brass | 93 | 2.5% | 36.86 | 0.501 |
| Reef_Strands / Reef_Strands | 92 | 2.47% | 34.1 | 0.523 |
| armor_waist / Foundry_leather | 81 | 2.18% | 25.58 | 0.486 |
| armor_shoulder / Foundry_leather | 69 | 1.85% | 14.43 | 0.31 |
| armor_legs / Foundry_steel | 65 | 1.75% | 17.94 | 0.158 |
| armor_shoulder / Foundry_steel | 50 | 1.34% | 23.3 | 0.269 |
| armor_back / Foundry_brass | 49 | 1.32% | 46.94 | 0.304 |
| ranged / Foundry_steel | 29 | 0.78% | 24.13 | 0.177 |
| Reef_upperArms / Lagoon | 23 | 0.62% | 39.13 | 0.171 |
| ranged / Foundry_leather | 23 | 0.62% | 26.26 | 0.241 |
| armor_legs / Foundry_brass | 20 | 0.54% | 37.07 | 0.168 |
| ranged / Foundry_wood | 17 | 0.46% | 13.48 | 0.06 |
| armor_waist / Foundry_brass | 15 | 0.4% | 38.32 | 0.091 |
| armor_back / Foundry_steel | 10 | 0.27% | 57.94 | 0.079 |
| **Box** | 3724 | 100% | 27.53 | 15.56 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 36.3 | 3.104 |
| **Box** | 13125 | 100% | 36.3 | 3.1 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7522 | 75.98% | 26.79 | 9.985 |
| axe / Foundry_steel | 405 | 4.09% | 45.22 | 0.729 |
| mace / Foundry_brass | 322 | 3.25% | 58.81 | 0.751 |
| mace / Foundry_steel | 309 | 3.12% | 50.54 | 0.747 |
| scene / background | 235 | 2.37% | 35.56 | 0.144 |
| armor_head / Foundry_brass | 158 | 1.6% | 47.4 | 0.319 |
| axe / Foundry_brass | 140 | 1.41% | 51.77 | 0.306 |
| armor_hands / Foundry_leather | 139 | 1.4% | 4.01 | 0.077 |
| armor_head / Foundry_steel | 129 | 1.3% | 24.97 | 0.153 |
| Reef_head / Lagoon | 81 | 0.82% | 24.71 | 0.094 |
| armor_hands / Foundry_steel | 69 | 0.7% | 18.52 | 0.107 |
| armor_wrist / Foundry_steel | 62 | 0.63% | 15.34 | 0.114 |
| axe / Foundry_wood | 55 | 0.56% | 24.76 | 0.057 |
| armor_wrist / Foundry_brass | 44 | 0.44% | 40.39 | 0.142 |
| armor_wrist / Foundry_leather | 42 | 0.42% | 19.92 | 0.07 |
| armor_shoulder / Foundry_brass | 41 | 0.41% | 46.19 | 0.109 |
| axe / Foundry_leather | 39 | 0.39% | 5.37 | 0.046 |
| Reef_Ivory / Reef_Ivory | 30 | 0.3% | 62.68 | 0.088 |
| Reef_forearms / Lagoon | 22 | 0.22% | 32.46 | 0.039 |
| armor_shoulder / Foundry_steel | 22 | 0.22% | 28.77 | 0.055 |
| armor_hands / Foundry_brass | 17 | 0.17% | 34.54 | 0.045 |
| armor_shoulder / Foundry_leather | 10 | 0.1% | 21.2 | 0.02 |
| Reef_Strands / Reef_Strands | 5 | 0.05% | 27.09 | 0.019 |
| Reef_Features / Reef_Features | 1 | 0.01% | 47.25 | 0.001 |
| Reef_Crest / Reef_Crest | 1 | 0.01% | 37.54 | 0.002 |
| **Box** | 9900 | 100% | 29.88 | 14.22 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1956 | 30.61% | 34.23 | 4.57 |
| scene / background | 995 | 15.57% | 31.58 | 1.144 |
| armor_shoulder / Foundry_brass | 451 | 7.06% | 56.42 | 1.673 |
| Reef_head / Lagoon | 394 | 6.16% | 29.07 | 0.592 |
| armor_chest / Foundry_leather | 380 | 5.95% | 15.36 | 0.539 |
| Reef_Strands / Reef_Strands | 301 | 4.71% | 33.1 | 0.991 |
| armor_shoulder / Foundry_steel | 295 | 4.62% | 40.14 | 1.025 |
| Reef_Crest / Reef_Crest | 284 | 4.44% | 31.61 | 0.792 |
| ranged / Foundry_brass | 235 | 3.68% | 42.97 | 0.983 |
| armor_head / Foundry_brass | 203 | 3.18% | 51.39 | 0.715 |
| armor_head / Foundry_steel | 186 | 2.91% | 26.21 | 0.379 |
| ranged / Foundry_wood | 165 | 2.58% | 13.84 | 0.398 |
| ranged / Foundry_steel | 96 | 1.5% | 32.01 | 0.498 |
| armor_back / Foundry_leather | 80 | 1.25% | 17.6 | 0.175 |
| armor_shoulder / Foundry_leather | 68 | 1.06% | 13.82 | 0.177 |
| armor_wrist / Foundry_leather | 67 | 1.05% | 19.12 | 0.16 |
| armor_wrist / Foundry_steel | 54 | 0.84% | 20.76 | 0.152 |
| ranged / Foundry_leather | 40 | 0.63% | 25.89 | 0.271 |
| armor_back / Foundry_cloth | 37 | 0.58% | 16.16 | 0.127 |
| armor_wrist / Foundry_brass | 32 | 0.5% | 42.25 | 0.153 |
| armor_back / Foundry_brass | 28 | 0.44% | 47.39 | 0.092 |
| Reef_forearms / Lagoon | 24 | 0.38% | 37.87 | 0.062 |
| Reef_upperArms / Lagoon | 12 | 0.19% | 48.96 | 0.065 |
| armor_back / Foundry_steel | 5 | 0.08% | 58.79 | 0.022 |
| Reef_Ivory / Reef_Ivory | 3 | 0.05% | 43.7 | 0.007 |
| **Box** | 6391 | 100% | 33.43 | 15.76 |

