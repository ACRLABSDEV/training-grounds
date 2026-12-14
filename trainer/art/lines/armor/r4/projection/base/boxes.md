# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1188 | 31.9% | 33.74 | 5.369 |
| armor_chest / Foundry_leather | 836 | 22.45% | 9.42 | 1.833 |
| Reef_upperArms / Lagoon | 269 | 7.22% | 46.44 | 0.946 |
| Reef_Crest / Reef_Crest | 218 | 5.85% | 37.29 | 0.96 |
| Reef_Strands / Reef_Strands | 185 | 4.97% | 33.39 | 1.049 |
| ranged / Foundry_wood | 171 | 4.59% | 14.77 | 0.448 |
| scene / background | 154 | 4.14% | 49.14 | 0.606 |
| ranged / Foundry_brass | 128 | 3.44% | 42.43 | 0.734 |
| armor_back / Foundry_leather | 98 | 2.63% | 17.85 | 0.26 |
| ranged / Foundry_steel | 88 | 2.36% | 25.05 | 0.453 |
| armor_legs / Foundry_leather | 70 | 1.88% | 8.91 | 0.214 |
| ranged / Foundry_leather | 50 | 1.34% | 23.38 | 0.401 |
| armor_waist / Foundry_steel | 49 | 1.32% | 29.18 | 0.093 |
| Reef_head / Lagoon | 48 | 1.29% | 35.84 | 0.073 |
| armor_waist / Foundry_leather | 36 | 0.97% | 30.14 | 0.293 |
| armor_shoulder / Foundry_leather | 34 | 0.91% | 18.22 | 0.265 |
| armor_back / Foundry_brass | 27 | 0.73% | 49.51 | 0.192 |
| armor_legs / Foundry_steel | 27 | 0.73% | 15.56 | 0.037 |
| armor_shoulder / Foundry_brass | 15 | 0.4% | 46.8 | 0.111 |
| armor_waist / Foundry_brass | 10 | 0.27% | 45.09 | 0.071 |
| armor_shoulder / Foundry_steel | 9 | 0.24% | 24.97 | 0.097 |
| armor_legs / Foundry_brass | 6 | 0.16% | 41.58 | 0.035 |
| armor_back / Foundry_steel | 5 | 0.13% | 60.25 | 0.025 |
| Reef_forearms / Lagoon | 3 | 0.08% | 50.65 | 0.037 |
| **Box** | 3724 | 100% | 28.12 | 14.6 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8260 | 83.43% | 27.75 | 10.729 |
| scene / background | 477 | 4.82% | 51.91 | 0.451 |
| mace / Foundry_steel | 353 | 3.57% | 48.38 | 0.83 |
| mace / Foundry_brass | 330 | 3.33% | 59.86 | 0.818 |
| armor_shoulder / Foundry_brass | 180 | 1.82% | 51.68 | 0.363 |
| armor_shoulder / Foundry_steel | 121 | 1.22% | 35.13 | 0.211 |
| armor_shoulder / Foundry_leather | 58 | 0.59% | 13.28 | 0.134 |
| mace / Foundry_wood | 51 | 0.52% | 28.33 | 0.063 |
| Reef_upperArms / Lagoon | 41 | 0.41% | 41.66 | 0.033 |
| armor_wrist / Foundry_brass | 20 | 0.2% | 53.17 | 0.036 |
| armor_wrist / Foundry_steel | 6 | 0.06% | 40.49 | 0.005 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 21.43 | 0.003 |
| **Box** | 9900 | 100% | 31.28 | 13.68 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1200 | 18.78% | 41.23 | 2.793 |
| armor_shoulder / Foundry_brass | 806 | 12.61% | 56.75 | 2.64 |
| scene / background | 523 | 8.18% | 40.72 | 0.823 |
| armor_shoulder / Foundry_steel | 424 | 6.63% | 46.6 | 1.586 |
| armor_chest / Foundry_leather | 401 | 6.27% | 10.18 | 0.584 |
| Reef_upperArms / Lagoon | 378 | 5.91% | 45.28 | 0.889 |
| Reef_Crest / Reef_Crest | 372 | 5.82% | 32.44 | 1.056 |
| Reef_Strands / Reef_Strands | 357 | 5.59% | 32.69 | 1.188 |
| armor_head / Foundry_brass | 329 | 5.15% | 52.91 | 1.253 |
| Reef_head / Lagoon | 324 | 5.07% | 28.36 | 0.548 |
| armor_head / Foundry_steel | 230 | 3.6% | 28.4 | 0.56 |
| axe / Foundry_steel | 185 | 2.89% | 41.3 | 0.603 |
| ranged / Foundry_brass | 165 | 2.58% | 45.07 | 0.717 |
| armor_shoulder / Foundry_leather | 149 | 2.33% | 16.06 | 0.581 |
| ranged / Foundry_steel | 121 | 1.89% | 18.04 | 0.536 |
| armor_back / Foundry_leather | 98 | 1.53% | 19 | 0.194 |
| ranged / Foundry_wood | 64 | 1% | 15.65 | 0.143 |
| axe / Foundry_brass | 57 | 0.89% | 52.09 | 0.169 |
| axe / Foundry_wood | 37 | 0.58% | 25.43 | 0.036 |
| armor_back / Foundry_cloth | 36 | 0.56% | 16.7 | 0.131 |
| armor_wrist / Foundry_steel | 25 | 0.39% | 25.21 | 0.119 |
| armor_hands / Foundry_steel | 19 | 0.3% | 55.79 | 0.082 |
| ranged / Foundry_leather | 19 | 0.3% | 34.32 | 0.086 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 67.34 | 0.1 |
| armor_wrist / Foundry_brass | 17 | 0.27% | 43.09 | 0.087 |
| armor_back / Foundry_brass | 11 | 0.17% | 56.61 | 0.039 |
| Reef_forearms / Lagoon | 10 | 0.16% | 40.14 | 0.046 |
| armor_hands / Foundry_brass | 9 | 0.14% | 54.44 | 0.036 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 16.94 | 0.034 |
| **Box** | 6391 | 100% | 38.69 | 17.66 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1654 | 44.41% | 36.27 | 7.986 |
| armor_chest / Foundry_leather | 839 | 22.53% | 7.87 | 1.855 |
| ranged / Foundry_steel | 295 | 7.92% | 29.66 | 1.424 |
| ranged / Foundry_brass | 231 | 6.2% | 50.32 | 1.882 |
| Reef_Crest / Reef_Crest | 132 | 3.54% | 37.6 | 0.652 |
| ranged / Foundry_wood | 95 | 2.55% | 29.97 | 0.373 |
| Reef_Strands / Reef_Strands | 94 | 2.52% | 31.94 | 0.505 |
| Reef_head / Lagoon | 92 | 2.47% | 32.89 | 0.24 |
| target / Patinated brass and salt canvas | 85 | 2.28% | 23.42 | 0.317 |
| Reef_upperArms / Lagoon | 65 | 1.75% | 41.71 | 0.196 |
| ranged / Foundry_leather | 58 | 1.56% | 52.14 | 0.362 |
| scene / background | 40 | 1.07% | 49.48 | 0.127 |
| armor_back / Foundry_brass | 18 | 0.48% | 60.46 | 0.12 |
| mace / Foundry_steel | 9 | 0.24% | 45.36 | 0.037 |
| armor_waist / Foundry_leather | 5 | 0.13% | 19.03 | 0.045 |
| armor_back / Foundry_leather | 4 | 0.11% | 16.58 | 0.009 |
| mace / Foundry_brass | 3 | 0.08% | 51.99 | 0.023 |
| armor_back / Foundry_steel | 3 | 0.08% | 71.54 | 0.003 |
| armor_feet / Foundry_leather | 2 | 0.05% | 4.37 | 0.001 |
| **Box** | 3724 | 100% | 30.22 | 16.16 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8936 | 90.26% | 27.42 | 11.732 |
| scene / background | 897 | 9.06% | 51.79 | 0.777 |
| armor_shoulder / Foundry_brass | 54 | 0.55% | 51.06 | 0.09 |
| armor_shoulder / Foundry_steel | 13 | 0.13% | 33.36 | 0.024 |
| **Box** | 9900 | 100% | 29.77 | 12.62 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1723 | 26.96% | 41.28 | 3.88 |
| scene / background | 847 | 13.25% | 42.29 | 1.214 |
| armor_chest / Foundry_leather | 499 | 7.81% | 6.93 | 0.482 |
| armor_shoulder / Foundry_brass | 410 | 6.42% | 55.06 | 1.331 |
| Reef_upperArms / Lagoon | 407 | 6.37% | 44.3 | 0.912 |
| Reef_Crest / Reef_Crest | 329 | 5.15% | 32.34 | 0.977 |
| Reef_Strands / Reef_Strands | 298 | 4.66% | 32.1 | 0.943 |
| Reef_head / Lagoon | 290 | 4.54% | 25.12 | 0.502 |
| armor_head / Foundry_brass | 271 | 4.24% | 53.01 | 1.151 |
| ranged / Foundry_steel | 243 | 3.8% | 29.75 | 0.651 |
| armor_shoulder / Foundry_leather | 199 | 3.11% | 16.9 | 0.481 |
| armor_head / Foundry_steel | 185 | 2.89% | 27.69 | 0.524 |
| armor_shoulder / Foundry_steel | 155 | 2.43% | 45.79 | 0.639 |
| ranged / Foundry_brass | 135 | 2.11% | 49.81 | 0.69 |
| armor_back / Foundry_leather | 134 | 2.1% | 19.84 | 0.33 |
| mace / Foundry_brass | 66 | 1.03% | 61.13 | 0.224 |
| mace / Foundry_steel | 56 | 0.88% | 50.68 | 0.188 |
| armor_back / Foundry_cloth | 35 | 0.55% | 16.28 | 0.122 |
| armor_wrist / Foundry_steel | 26 | 0.41% | 22.38 | 0.088 |
| ranged / Foundry_leather | 15 | 0.23% | 44.97 | 0.057 |
| armor_wrist / Foundry_brass | 15 | 0.23% | 38.55 | 0.064 |
| ranged / Foundry_wood | 13 | 0.2% | 28.68 | 0.078 |
| armor_wrist / Foundry_leather | 12 | 0.19% | 17.17 | 0.045 |
| armor_back / Foundry_brass | 12 | 0.19% | 59.37 | 0.039 |
| Reef_forearms / Lagoon | 9 | 0.14% | 31.14 | 0.025 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 50.94 | 0.038 |
| **Box** | 6391 | 100% | 36.97 | 15.67 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1220 | 32.76% | 34.16 | 6.599 |
| armor_chest / Foundry_leather | 741 | 19.9% | 12 | 1.587 |
| scene / background | 435 | 11.68% | 45.87 | 1.509 |
| target / Patinated brass and salt canvas | 160 | 4.3% | 24.65 | 0.821 |
| armor_legs / Foundry_leather | 140 | 3.76% | 7.61 | 0.412 |
| armor_back / Foundry_leather | 100 | 2.69% | 19.38 | 0.427 |
| armor_waist / Foundry_steel | 100 | 2.69% | 21.94 | 0.256 |
| armor_shoulder / Foundry_brass | 97 | 2.6% | 56.49 | 0.519 |
| Reef_Crest / Reef_Crest | 95 | 2.55% | 38.58 | 0.432 |
| ranged / Foundry_brass | 93 | 2.5% | 39.11 | 0.511 |
| Reef_Strands / Reef_Strands | 92 | 2.47% | 34.63 | 0.522 |
| armor_waist / Foundry_leather | 81 | 2.18% | 26.3 | 0.486 |
| armor_shoulder / Foundry_leather | 69 | 1.85% | 15.72 | 0.35 |
| armor_legs / Foundry_steel | 65 | 1.75% | 18.68 | 0.163 |
| armor_shoulder / Foundry_steel | 50 | 1.34% | 24.37 | 0.279 |
| armor_back / Foundry_brass | 49 | 1.32% | 50.06 | 0.298 |
| ranged / Foundry_steel | 29 | 0.78% | 26.45 | 0.176 |
| Reef_upperArms / Lagoon | 23 | 0.62% | 39.85 | 0.171 |
| ranged / Foundry_leather | 23 | 0.62% | 28.45 | 0.243 |
| armor_legs / Foundry_brass | 20 | 0.54% | 39.38 | 0.174 |
| ranged / Foundry_wood | 17 | 0.46% | 14.38 | 0.072 |
| armor_waist / Foundry_brass | 15 | 0.4% | 40.51 | 0.098 |
| armor_back / Foundry_steel | 10 | 0.27% | 60.64 | 0.072 |
| **Box** | 3724 | 100% | 29.09 | 16.18 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7522 | 75.98% | 27.88 | 10.172 |
| axe / Foundry_steel | 405 | 4.09% | 46.97 | 0.726 |
| mace / Foundry_brass | 322 | 3.25% | 61.12 | 0.733 |
| mace / Foundry_steel | 309 | 3.12% | 52.02 | 0.737 |
| scene / background | 235 | 2.37% | 45.76 | 0.186 |
| armor_head / Foundry_brass | 158 | 1.6% | 50.62 | 0.305 |
| axe / Foundry_brass | 140 | 1.41% | 53.99 | 0.304 |
| armor_hands / Foundry_leather | 139 | 1.4% | 4.43 | 0.083 |
| armor_head / Foundry_steel | 129 | 1.3% | 25.89 | 0.155 |
| Reef_head / Lagoon | 81 | 0.82% | 25.81 | 0.097 |
| armor_hands / Foundry_steel | 69 | 0.7% | 19.78 | 0.111 |
| armor_wrist / Foundry_steel | 62 | 0.63% | 15.66 | 0.117 |
| axe / Foundry_wood | 55 | 0.56% | 25.99 | 0.06 |
| armor_wrist / Foundry_brass | 44 | 0.44% | 41.65 | 0.144 |
| armor_wrist / Foundry_leather | 42 | 0.42% | 21.19 | 0.071 |
| armor_shoulder / Foundry_brass | 41 | 0.41% | 47.84 | 0.11 |
| axe / Foundry_leather | 39 | 0.39% | 5.89 | 0.049 |
| Reef_Ivory / Reef_Ivory | 30 | 0.3% | 63.84 | 0.086 |
| Reef_forearms / Lagoon | 22 | 0.22% | 33.49 | 0.041 |
| armor_shoulder / Foundry_steel | 22 | 0.22% | 30.46 | 0.057 |
| armor_hands / Foundry_brass | 17 | 0.17% | 35.82 | 0.045 |
| armor_shoulder / Foundry_leather | 10 | 0.1% | 22.48 | 0.021 |
| Reef_Strands / Reef_Strands | 5 | 0.05% | 28.5 | 0.02 |
| Reef_Features / Reef_Features | 1 | 0.01% | 49.38 | 0.001 |
| Reef_Crest / Reef_Crest | 1 | 0.01% | 40.08 | 0.003 |
| **Box** | 9900 | 100% | 31.3 | 14.43 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1956 | 30.61% | 35.8 | 4.666 |
| scene / background | 995 | 15.57% | 42.48 | 1.484 |
| armor_shoulder / Foundry_brass | 451 | 7.06% | 57.76 | 1.639 |
| Reef_head / Lagoon | 394 | 6.16% | 29.89 | 0.596 |
| armor_chest / Foundry_leather | 380 | 5.95% | 15.64 | 0.56 |
| Reef_Strands / Reef_Strands | 301 | 4.71% | 33.72 | 0.995 |
| armor_shoulder / Foundry_steel | 295 | 4.62% | 41.34 | 1.014 |
| Reef_Crest / Reef_Crest | 284 | 4.44% | 32.14 | 0.794 |
| ranged / Foundry_brass | 235 | 3.68% | 45.25 | 0.969 |
| armor_head / Foundry_brass | 203 | 3.18% | 53.46 | 0.68 |
| armor_head / Foundry_steel | 186 | 2.91% | 26.96 | 0.38 |
| ranged / Foundry_wood | 165 | 2.58% | 14.35 | 0.425 |
| ranged / Foundry_steel | 96 | 1.5% | 34.22 | 0.475 |
| armor_back / Foundry_leather | 80 | 1.25% | 18.62 | 0.202 |
| armor_shoulder / Foundry_leather | 68 | 1.06% | 15.11 | 0.201 |
| armor_wrist / Foundry_leather | 67 | 1.05% | 20.13 | 0.162 |
| armor_wrist / Foundry_steel | 54 | 0.84% | 21.17 | 0.157 |
| ranged / Foundry_leather | 40 | 0.63% | 27.54 | 0.277 |
| armor_back / Foundry_cloth | 37 | 0.58% | 17.3 | 0.146 |
| armor_wrist / Foundry_brass | 32 | 0.5% | 43.31 | 0.155 |
| armor_back / Foundry_brass | 28 | 0.44% | 50.29 | 0.088 |
| Reef_forearms / Lagoon | 24 | 0.38% | 38.37 | 0.062 |
| Reef_upperArms / Lagoon | 12 | 0.19% | 49.08 | 0.065 |
| armor_back / Foundry_steel | 5 | 0.08% | 61.5 | 0.019 |
| Reef_Ivory / Reef_Ivory | 3 | 0.05% | 45.69 | 0.007 |
| **Box** | 6391 | 100% | 36.17 | 16.22 |

## idle_combat_2_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1267 | 34.02% | 34.66 | 7.207 |
| armor_chest / Foundry_leather | 976 | 26.21% | 8.72 | 2.195 |
| ranged / Foundry_brass | 235 | 6.31% | 47.52 | 1.547 |
| ranged / Foundry_wood | 215 | 5.77% | 19.17 | 1.037 |
| Reef_Crest / Reef_Crest | 193 | 5.18% | 37.72 | 1.015 |
| Reef_upperArms / Lagoon | 171 | 4.59% | 48.25 | 0.605 |
| ranged / Foundry_steel | 148 | 3.97% | 28.97 | 0.602 |
| Reef_Strands / Reef_Strands | 139 | 3.73% | 33.31 | 0.853 |
| Reef_head / Lagoon | 93 | 2.5% | 36.03 | 0.192 |
| ranged / Foundry_leather | 51 | 1.37% | 37.64 | 0.561 |
| armor_legs / Foundry_leather | 37 | 0.99% | 8.75 | 0.078 |
| armor_waist / Foundry_leather | 36 | 0.97% | 18.55 | 0.191 |
| armor_waist / Foundry_steel | 31 | 0.83% | 18.84 | 0.094 |
| armor_back / Foundry_leather | 30 | 0.81% | 19.18 | 0.084 |
| armor_back / Foundry_brass | 25 | 0.67% | 52.01 | 0.201 |
| armor_shoulder / Foundry_leather | 17 | 0.46% | 21 | 0.144 |
| scene / background | 17 | 0.46% | 39.92 | 0.094 |
| target / Patinated brass and salt canvas | 16 | 0.43% | 12.24 | 0.072 |
| armor_legs / Foundry_steel | 13 | 0.35% | 18.93 | 0.041 |
| armor_waist / Foundry_brass | 6 | 0.16% | 32.52 | 0.043 |
| armor_legs / Foundry_brass | 5 | 0.13% | 33.09 | 0.024 |
| armor_back / Foundry_steel | 3 | 0.08% | 65.94 | 0.026 |
| **Box** | 3724 | 100% | 27.64 | 16.91 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7242 | 73.15% | 29.05 | 9.724 |
| scene / background | 843 | 8.52% | 51.9 | 0.719 |
| mace / Foundry_brass | 341 | 3.44% | 56.62 | 0.801 |
| mace / Foundry_steel | 337 | 3.4% | 43.45 | 0.752 |
| armor_shoulder / Foundry_brass | 208 | 2.1% | 56.55 | 0.435 |
| armor_hands / Foundry_steel | 177 | 1.79% | 34.84 | 0.274 |
| Reef_upperArms / Lagoon | 135 | 1.36% | 42.52 | 0.096 |
| Reef_forearms / Lagoon | 100 | 1.01% | 39.57 | 0.122 |
| armor_shoulder / Foundry_steel | 98 | 0.99% | 43.15 | 0.201 |
| armor_wrist / Foundry_steel | 90 | 0.91% | 27.4 | 0.237 |
| armor_wrist / Foundry_brass | 80 | 0.81% | 45.53 | 0.227 |
| armor_shoulder / Foundry_leather | 67 | 0.68% | 10.7 | 0.12 |
| mace / Foundry_wood | 64 | 0.65% | 25.68 | 0.065 |
| armor_wrist / Foundry_leather | 64 | 0.65% | 16.62 | 0.123 |
| armor_hands / Foundry_brass | 42 | 0.42% | 44.14 | 0.109 |
| armor_hands / Foundry_leather | 4 | 0.04% | 19.67 | 0.011 |
| mace / Foundry_leather | 4 | 0.04% | 14.46 | 0.02 |
| armor_finger2 / Foundry_brass | 4 | 0.04% | 41.49 | 0.007 |
| **Box** | 9900 | 100% | 33.49 | 14.04 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1581 | 24.74% | 42.43 | 3.674 |
| armor_chest / Foundry_leather | 571 | 8.93% | 8.13 | 0.732 |
| armor_shoulder / Foundry_brass | 563 | 8.81% | 57 | 2.053 |
| Reef_upperArms / Lagoon | 446 | 6.98% | 43.21 | 1.018 |
| Reef_Crest / Reef_Crest | 389 | 6.09% | 33.29 | 1.175 |
| scene / background | 350 | 5.48% | 40.92 | 0.616 |
| Reef_Strands / Reef_Strands | 326 | 5.1% | 32.42 | 1.113 |
| Reef_head / Lagoon | 322 | 5.04% | 26.6 | 0.541 |
| armor_head / Foundry_brass | 279 | 4.37% | 53.16 | 1.265 |
| armor_shoulder / Foundry_steel | 252 | 3.94% | 47.99 | 1.011 |
| armor_shoulder / Foundry_leather | 228 | 3.57% | 16.06 | 0.667 |
| ranged / Foundry_steel | 203 | 3.18% | 28.71 | 0.684 |
| ranged / Foundry_brass | 190 | 2.97% | 47.54 | 0.866 |
| armor_head / Foundry_steel | 189 | 2.96% | 26.43 | 0.516 |
| armor_back / Foundry_leather | 103 | 1.61% | 19.3 | 0.198 |
| ranged / Foundry_wood | 54 | 0.84% | 21.27 | 0.181 |
| armor_wrist / Foundry_steel | 52 | 0.81% | 28.81 | 0.201 |
| axe / Foundry_wood | 45 | 0.7% | 26.12 | 0.08 |
| armor_wrist / Foundry_brass | 42 | 0.66% | 45.92 | 0.196 |
| armor_hands / Foundry_steel | 40 | 0.63% | 37.09 | 0.175 |
| axe / Foundry_steel | 29 | 0.45% | 44.19 | 0.062 |
| armor_hands / Foundry_leather | 27 | 0.42% | 7.61 | 0.08 |
| armor_back / Foundry_cloth | 22 | 0.34% | 11.42 | 0.071 |
| ranged / Foundry_leather | 21 | 0.33% | 40.16 | 0.14 |
| axe / Foundry_brass | 20 | 0.31% | 42.07 | 0.063 |
| armor_hands / Foundry_brass | 19 | 0.3% | 56.27 | 0.083 |
| armor_wrist / Foundry_leather | 12 | 0.19% | 23.63 | 0.067 |
| Reef_Ivory / Reef_Ivory | 11 | 0.17% | 55.02 | 0.066 |
| axe / Foundry_leather | 4 | 0.06% | 9.83 | 0.019 |
| armor_chest / Foundry_brass | 1 | 0.02% | 32.48 | 0.001 |
| **Box** | 6391 | 100% | 36.71 | 17.61 |

## whirlwind_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 625 | 16.78% | 51.69 | 1.578 |
| armor_chest / Foundry_leather | 410 | 11.01% | 9.23 | 1.06 |
| armor_shoulder / Foundry_brass | 350 | 9.4% | 52.63 | 2.373 |
| Reef_upperArms / Lagoon | 238 | 6.39% | 41.5 | 0.709 |
| target / Patinated brass and salt canvas | 231 | 6.2% | 23.9 | 1.248 |
| armor_shoulder / Foundry_steel | 197 | 5.29% | 51.01 | 0.988 |
| armor_wrist / Foundry_steel | 193 | 5.18% | 19.56 | 0.782 |
| armor_shoulder / Foundry_leather | 155 | 4.16% | 14.28 | 0.884 |
| armor_waist / Foundry_steel | 152 | 4.08% | 14.36 | 0.496 |
| Reef_Crest / Reef_Crest | 146 | 3.92% | 38.06 | 1.02 |
| armor_legs / Foundry_steel | 123 | 3.3% | 16.93 | 0.405 |
| armor_legs / Foundry_leather | 117 | 3.14% | 5.99 | 0.37 |
| armor_back / Foundry_cloth | 107 | 2.87% | 10.79 | 0.674 |
| ranged / Foundry_brass | 105 | 2.82% | 46.83 | 0.502 |
| Reef_Strands / Reef_Strands | 86 | 2.31% | 38.88 | 0.507 |
| Reef_head / Lagoon | 70 | 1.88% | 40.87 | 0.219 |
| Reef_forearms / Lagoon | 68 | 1.83% | 31.86 | 0.169 |
| armor_waist / Foundry_leather | 66 | 1.77% | 31.33 | 0.584 |
| armor_wrist / Foundry_brass | 65 | 1.75% | 41.86 | 0.497 |
| armor_back / Foundry_leather | 43 | 1.15% | 19.6 | 0.226 |
| armor_back / Foundry_brass | 36 | 0.97% | 48.03 | 0.22 |
| armor_feet / Foundry_leather | 32 | 0.86% | 24.98 | 0.161 |
| armor_waist / Foundry_brass | 31 | 0.83% | 41.88 | 0.305 |
| armor_legs / Foundry_brass | 26 | 0.7% | 42.42 | 0.208 |
| armor_head / Foundry_brass | 15 | 0.4% | 45.41 | 0.095 |
| ranged / Foundry_steel | 12 | 0.32% | 32.96 | 0.086 |
| armor_back / Foundry_steel | 7 | 0.19% | 61.27 | 0.041 |
| ranged / Foundry_leather | 5 | 0.13% | 55.02 | 0.013 |
| armor_trinket2 / Foundry_steel | 4 | 0.11% | 11.76 | 0.048 |
| armor_trinket2 / Foundry_brass | 4 | 0.11% | 46.2 | 0.048 |
| armor_feet / Foundry_brass | 2 | 0.05% | 45.4 | 0.009 |
| armor_head / Foundry_steel | 1 | 0.03% | 42.89 | 0.004 |
| armor_wrist / Foundry_leather | 1 | 0.03% | 23.39 | 0.004 |
| armor_feet / Foundry_steel | 1 | 0.03% | 2.05 | 0.002 |
| **Box** | 3724 | 100% | 33.2 | 16.53 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 12870 | 98.06% | 52.41 | 4.544 |
| axe / Foundry_steel | 152 | 1.16% | 54.68 | 0.157 |
| armor_legs / Foundry_steel | 25 | 0.19% | 33.24 | 0.036 |
| armor_hands / Foundry_leather | 24 | 0.18% | 5.78 | 0.021 |
| armor_feet / Foundry_brass | 15 | 0.11% | 52.6 | 0.014 |
| axe / Foundry_wood | 13 | 0.1% | 26.18 | 0.007 |
| axe / Foundry_brass | 10 | 0.08% | 42.02 | 0.013 |
| armor_hands / Foundry_steel | 10 | 0.08% | 20.35 | 0.011 |
| armor_legs / Foundry_brass | 5 | 0.04% | 53.03 | 0.007 |
| armor_feet / Foundry_steel | 1 | 0.01% | 45.77 | 0.003 |
| **Box** | 13125 | 100% | 52.25 | 4.81 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8993 | 90.84% | 27.46 | 11.877 |
| scene / background | 895 | 9.04% | 51.74 | 0.774 |
| ranged / Foundry_brass | 5 | 0.05% | 51.08 | 0.016 |
| ranged / Foundry_wood | 3 | 0.03% | 26.06 | 0.006 |
| ranged / Foundry_leather | 3 | 0.03% | 55.32 | 0.007 |
| ranged / Foundry_steel | 1 | 0.01% | 21.2 | 0.003 |
| **Box** | 9900 | 100% | 29.67 | 12.68 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 3023 | 47.3% | 36.1 | 7.521 |
| scene / background | 1925 | 30.12% | 45.63 | 2.342 |
| ranged / Foundry_brass | 207 | 3.24% | 47.83 | 0.713 |
| armor_head / Foundry_steel | 166 | 2.6% | 26.58 | 0.293 |
| Reef_Crest / Reef_Crest | 156 | 2.44% | 37.19 | 0.628 |
| Reef_head / Lagoon | 149 | 2.33% | 31.9 | 0.262 |
| armor_head / Foundry_brass | 143 | 2.24% | 53.36 | 0.485 |
| armor_chest / Foundry_leather | 141 | 2.21% | 13.51 | 0.187 |
| armor_shoulder / Foundry_brass | 132 | 2.07% | 53.25 | 0.554 |
| Reef_Strands / Reef_Strands | 98 | 1.53% | 37.04 | 0.337 |
| armor_shoulder / Foundry_steel | 77 | 1.2% | 43.87 | 0.286 |
| ranged / Foundry_steel | 54 | 0.84% | 33.71 | 0.24 |
| armor_back / Foundry_leather | 32 | 0.5% | 18.48 | 0.08 |
| ranged / Foundry_wood | 30 | 0.47% | 34.6 | 0.117 |
| ranged / Foundry_leather | 25 | 0.39% | 54.63 | 0.043 |
| Reef_upperArms / Lagoon | 16 | 0.25% | 44.16 | 0.065 |
| armor_shoulder / Foundry_leather | 8 | 0.13% | 16.2 | 0.037 |
| armor_back / Foundry_cloth | 6 | 0.09% | 13.22 | 0.025 |
| armor_back / Foundry_brass | 3 | 0.05% | 44.83 | 0.003 |
| **Box** | 6391 | 100% | 39.32 | 14.22 |

## whirlwind_040

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 637 | 17.11% | — | — |
| armor_chest / Foundry_leather | 429 | 11.52% | — | — |
| armor_back / Foundry_cloth | 370 | 9.94% | — | — |
| armor_shoulder / Foundry_brass | 221 | 5.93% | — | — |
| target / Patinated brass and salt canvas | 210 | 5.64% | — | — |
| Reef_upperArms / Lagoon | 167 | 4.48% | — | — |
| Reef_Strands / Reef_Strands | 142 | 3.81% | — | — |
| Reef_Crest / Reef_Crest | 139 | 3.73% | — | — |
| armor_shoulder / Foundry_leather | 130 | 3.49% | — | — |
| armor_waist / Foundry_steel | 124 | 3.33% | — | — |
| ranged / Foundry_brass | 122 | 3.28% | — | — |
| armor_wrist / Foundry_steel | 120 | 3.22% | — | — |
| armor_hands / Foundry_leather | 98 | 2.63% | — | — |
| armor_shoulder / Foundry_steel | 96 | 2.58% | — | — |
| armor_back / Foundry_leather | 95 | 2.55% | — | — |
| armor_legs / Foundry_leather | 93 | 2.5% | — | — |
| armor_hands / Foundry_steel | 67 | 1.8% | — | — |
| armor_legs / Foundry_steel | 59 | 1.58% | — | — |
| armor_wrist / Foundry_brass | 53 | 1.42% | — | — |
| armor_back / Foundry_brass | 46 | 1.24% | — | — |
| armor_waist / Foundry_leather | 44 | 1.18% | — | — |
| armor_wrist / Foundry_leather | 43 | 1.15% | — | — |
| ranged / Foundry_wood | 37 | 0.99% | — | — |
| ranged / Foundry_steel | 34 | 0.91% | — | — |
| ranged / Foundry_leather | 32 | 0.86% | — | — |
| armor_hands / Foundry_brass | 31 | 0.83% | — | — |
| armor_waist / Foundry_brass | 27 | 0.73% | — | — |
| mace / Foundry_brass | 19 | 0.51% | — | — |
| armor_finger2 / Foundry_brass | 13 | 0.35% | — | — |
| armor_back / Foundry_steel | 9 | 0.24% | — | — |
| mace / Foundry_steel | 8 | 0.21% | — | — |
| axe / Foundry_brass | 3 | 0.08% | — | — |
| armor_legs / Foundry_brass | 3 | 0.08% | — | — |
| axe / Foundry_steel | 2 | 0.05% | — | — |
| armor_finger1 / Foundry_steel | 1 | 0.03% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8370 | 84.55% | — | — |
| scene / background | 852 | 8.61% | — | — |
| armor_head / Foundry_brass | 252 | 2.55% | — | — |
| armor_head / Foundry_steel | 176 | 1.78% | — | — |
| Reef_head / Lagoon | 145 | 1.46% | — | — |
| Reef_Ivory / Reef_Ivory | 39 | 0.39% | — | — |
| armor_shoulder / Foundry_steel | 29 | 0.29% | — | — |
| Reef_Strands / Reef_Strands | 12 | 0.12% | — | — |
| armor_shoulder / Foundry_brass | 12 | 0.12% | — | — |
| Reef_Crest / Reef_Crest | 10 | 0.1% | — | — |
| Reef_Features / Reef_Features | 3 | 0.03% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 2665 | 41.7% | — | — |
| scene / background | 1345 | 21.05% | — | — |
| Reef_head / Lagoon | 391 | 6.12% | — | — |
| armor_shoulder / Foundry_brass | 298 | 4.66% | — | — |
| Reef_Strands / Reef_Strands | 262 | 4.1% | — | — |
| armor_head / Foundry_steel | 200 | 3.13% | — | — |
| armor_shoulder / Foundry_steel | 184 | 2.88% | — | — |
| Reef_Crest / Reef_Crest | 179 | 2.8% | — | — |
| armor_head / Foundry_brass | 173 | 2.71% | — | — |
| ranged / Foundry_brass | 172 | 2.69% | — | — |
| ranged / Foundry_steel | 102 | 1.6% | — | — |
| armor_chest / Foundry_leather | 99 | 1.55% | — | — |
| Reef_upperArms / Lagoon | 80 | 1.25% | — | — |
| armor_shoulder / Foundry_leather | 77 | 1.2% | — | — |
| ranged / Foundry_wood | 66 | 1.03% | — | — |
| armor_back / Foundry_leather | 61 | 0.95% | — | — |
| armor_back / Foundry_cloth | 13 | 0.2% | — | — |
| armor_wrist / Foundry_brass | 9 | 0.14% | — | — |
| ranged / Foundry_leather | 8 | 0.13% | — | — |
| armor_wrist / Foundry_leather | 4 | 0.06% | — | — |
| armor_wrist / Foundry_steel | 3 | 0.05% | — | — |
| **Box** | 6391 | 100% | — | — |

## heroic_strike_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1538 | 41.3% | 35.73 | 7.715 |
| armor_chest / Foundry_leather | 765 | 20.54% | 7.71 | 1.717 |
| ranged / Foundry_steel | 403 | 10.82% | 23.66 | 2.149 |
| ranged / Foundry_brass | 259 | 6.95% | 44.75 | 2.263 |
| Reef_head / Lagoon | 131 | 3.52% | 29.71 | 0.31 |
| Reef_upperArms / Lagoon | 131 | 3.52% | 49.74 | 0.527 |
| ranged / Foundry_wood | 109 | 2.93% | 27.65 | 0.478 |
| target / Patinated brass and salt canvas | 89 | 2.39% | 22.49 | 0.36 |
| Reef_Crest / Reef_Crest | 84 | 2.26% | 35.37 | 0.412 |
| Reef_Strands / Reef_Strands | 72 | 1.93% | 32.34 | 0.371 |
| ranged / Foundry_leather | 34 | 0.91% | 50.56 | 0.197 |
| armor_back / Foundry_brass | 24 | 0.64% | 58.85 | 0.171 |
| armor_back / Foundry_leather | 21 | 0.56% | 20.58 | 0.053 |
| scene / background | 19 | 0.51% | 48.34 | 0.099 |
| mace / Foundry_brass | 13 | 0.35% | 39.62 | 0.072 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 60.63 | 0.032 |
| armor_back / Foundry_steel | 7 | 0.19% | 73.6 | 0.022 |
| armor_shoulder / Foundry_leather | 6 | 0.16% | 19.68 | 0.077 |
| Reef_Ivory / Reef_Ivory | 5 | 0.13% | 48.59 | 0.046 |
| armor_shoulder / Foundry_steel | 2 | 0.05% | 39.19 | 0.007 |
| mace / Foundry_steel | 2 | 0.05% | 23.22 | 0.014 |
| armor_head / Foundry_steel | 1 | 0.03% | 37.88 | 0.004 |
| armor_head / Foundry_brass | 1 | 0.03% | 27.97 | 0.003 |
| armor_feet / Foundry_leather | 1 | 0.03% | 8.41 | 0.004 |
| **Box** | 3724 | 100% | 29.32 | 17.11 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 9001 | 90.92% | 27.48 | 11.899 |
| scene / background | 899 | 9.08% | 51.79 | 0.779 |
| **Box** | 9900 | 100% | 29.68 | 12.68 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 2123 | 33.22% | 39.7 | 4.869 |
| scene / background | 714 | 11.17% | 44.24 | 1.076 |
| armor_chest / Foundry_leather | 426 | 6.67% | 5.71 | 0.417 |
| armor_shoulder / Foundry_brass | 378 | 5.91% | 54.98 | 1.289 |
| Reef_upperArms / Lagoon | 347 | 5.43% | 46.78 | 0.746 |
| Reef_Crest / Reef_Crest | 323 | 5.05% | 32.55 | 0.948 |
| Reef_Strands / Reef_Strands | 294 | 4.6% | 33.42 | 0.982 |
| Reef_head / Lagoon | 277 | 4.33% | 25.17 | 0.475 |
| armor_head / Foundry_brass | 271 | 4.24% | 53.77 | 1.181 |
| ranged / Foundry_steel | 234 | 3.66% | 25.37 | 0.702 |
| armor_shoulder / Foundry_leather | 215 | 3.36% | 15.39 | 0.575 |
| armor_head / Foundry_steel | 183 | 2.86% | 25.62 | 0.538 |
| armor_shoulder / Foundry_steel | 126 | 1.97% | 47.11 | 0.551 |
| ranged / Foundry_brass | 124 | 1.94% | 46.04 | 0.639 |
| armor_back / Foundry_leather | 114 | 1.78% | 19.87 | 0.267 |
| mace / Foundry_brass | 52 | 0.81% | 57.67 | 0.163 |
| armor_wrist / Foundry_steel | 36 | 0.56% | 24.37 | 0.113 |
| armor_back / Foundry_cloth | 34 | 0.53% | 13.73 | 0.125 |
| armor_wrist / Foundry_brass | 20 | 0.31% | 41.59 | 0.082 |
| armor_wrist / Foundry_leather | 18 | 0.28% | 19.14 | 0.07 |
| mace / Foundry_steel | 16 | 0.25% | 51.41 | 0.059 |
| ranged / Foundry_leather | 16 | 0.25% | 52.26 | 0.055 |
| ranged / Foundry_wood | 16 | 0.25% | 24.97 | 0.066 |
| armor_back / Foundry_brass | 15 | 0.23% | 57.43 | 0.056 |
| Reef_forearms / Lagoon | 10 | 0.16% | 30.41 | 0.031 |
| Reef_Ivory / Reef_Ivory | 6 | 0.09% | 48.52 | 0.033 |
| armor_hands / Foundry_steel | 1 | 0.02% | 36.32 | 0.006 |
| armor_hands / Foundry_brass | 1 | 0.02% | 65.32 | 0.008 |
| armor_back / Foundry_steel | 1 | 0.02% | 74.68 | 0 |
| **Box** | 6391 | 100% | 36.65 | 16.12 |

## execute_030

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1411 | 37.89% | 34.65 | 7.737 |
| armor_chest / Foundry_leather | 741 | 19.9% | 8.39 | 1.964 |
| ranged / Foundry_steel | 363 | 9.75% | 22.11 | 2.071 |
| ranged / Foundry_brass | 266 | 7.14% | 43.67 | 2.29 |
| Reef_head / Lagoon | 175 | 4.7% | 22.39 | 0.496 |
| ranged / Foundry_wood | 139 | 3.73% | 24.87 | 0.527 |
| Reef_upperArms / Lagoon | 112 | 3.01% | 45.85 | 0.586 |
| armor_shoulder / Foundry_brass | 95 | 2.55% | 51.63 | 0.552 |
| scene / background | 89 | 2.39% | 51.28 | 0.416 |
| armor_back / Foundry_leather | 74 | 1.99% | 18.79 | 0.302 |
| ranged / Foundry_leather | 50 | 1.34% | 46.13 | 0.432 |
| target / Patinated brass and salt canvas | 45 | 1.21% | 16.4 | 0.281 |
| armor_shoulder / Foundry_leather | 42 | 1.13% | 13.87 | 0.189 |
| Reef_Strands / Reef_Strands | 34 | 0.91% | 22.45 | 0.216 |
| Reef_Crest / Reef_Crest | 28 | 0.75% | 23.65 | 0.148 |
| armor_head / Foundry_brass | 21 | 0.56% | 46.65 | 0.126 |
| armor_shoulder / Foundry_steel | 17 | 0.46% | 32.45 | 0.115 |
| armor_back / Foundry_brass | 15 | 0.4% | 62.45 | 0.126 |
| Reef_Ivory / Reef_Ivory | 2 | 0.05% | 25.84 | 0.009 |
| armor_waist / Foundry_brass | 2 | 0.05% | 27.88 | 0.006 |
| armor_head / Foundry_steel | 1 | 0.03% | 6.8 | 0.011 |
| armor_back / Foundry_steel | 1 | 0.03% | 68.69 | 0.007 |
| armor_trinket1 / Foundry_brass | 1 | 0.03% | 48.45 | 0.006 |
| **Box** | 3724 | 100% | 28.43 | 18.61 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8957 | 90.47% | 27.43 | 11.8 |
| scene / background | 865 | 8.74% | 51.83 | 0.755 |
| mace / Foundry_brass | 18 | 0.18% | 54.28 | 0.038 |
| armor_wrist / Foundry_brass | 18 | 0.18% | 44.78 | 0.034 |
| mace / Foundry_steel | 17 | 0.17% | 45.67 | 0.044 |
| ranged / Foundry_steel | 11 | 0.11% | 19.7 | 0.009 |
| armor_wrist / Foundry_steel | 7 | 0.07% | 42.73 | 0.015 |
| ranged / Foundry_brass | 4 | 0.04% | 56.97 | 0.003 |
| armor_hands / Foundry_brass | 2 | 0.02% | 37.27 | 0.004 |
| armor_hands / Foundry_steel | 1 | 0.01% | 21.34 | 0.005 |
| **Box** | 9900 | 100% | 29.69 | 12.71 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 2541 | 39.76% | 37.39 | 6.104 |
| scene / background | 681 | 10.66% | 42.56 | 1.093 |
| armor_shoulder / Foundry_brass | 343 | 5.37% | 54.29 | 1.139 |
| armor_chest / Foundry_leather | 307 | 4.8% | 6.07 | 0.306 |
| Reef_Crest / Reef_Crest | 285 | 4.46% | 30.92 | 0.764 |
| Reef_Strands / Reef_Strands | 284 | 4.44% | 33.02 | 0.914 |
| armor_head / Foundry_brass | 232 | 3.63% | 52.48 | 0.95 |
| armor_shoulder / Foundry_leather | 220 | 3.44% | 15.64 | 0.479 |
| ranged / Foundry_steel | 211 | 3.3% | 23.72 | 0.73 |
| Reef_head / Lagoon | 203 | 3.18% | 22.3 | 0.341 |
| mace / Foundry_steel | 196 | 3.07% | 45.28 | 0.72 |
| Reef_upperArms / Lagoon | 187 | 2.93% | 47.29 | 0.479 |
| armor_head / Foundry_steel | 167 | 2.61% | 25.9 | 0.445 |
| ranged / Foundry_brass | 132 | 2.07% | 45.27 | 0.675 |
| mace / Foundry_brass | 120 | 1.88% | 50.04 | 0.424 |
| armor_shoulder / Foundry_steel | 97 | 1.52% | 42.5 | 0.432 |
| armor_back / Foundry_leather | 72 | 1.13% | 18.49 | 0.152 |
| armor_back / Foundry_cloth | 35 | 0.55% | 14.68 | 0.123 |
| ranged / Foundry_leather | 22 | 0.34% | 49.77 | 0.089 |
| armor_wrist / Foundry_brass | 16 | 0.25% | 51.48 | 0.07 |
| armor_wrist / Foundry_leather | 16 | 0.25% | 14.81 | 0.028 |
| armor_wrist / Foundry_steel | 14 | 0.22% | 26.22 | 0.05 |
| ranged / Foundry_wood | 8 | 0.13% | 31.19 | 0.034 |
| Reef_Ivory / Reef_Ivory | 2 | 0.03% | 25.84 | 0.005 |
| **Box** | 6391 | 100% | 36.09 | 16.54 |

## bloodthirst_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1526 | 40.98% | 35.06 | 7.874 |
| armor_chest / Foundry_leather | 680 | 18.26% | 7.82 | 1.743 |
| ranged / Foundry_steel | 431 | 11.57% | 21.94 | 2.282 |
| ranged / Foundry_brass | 299 | 8.03% | 43.9 | 2.492 |
| Reef_head / Lagoon | 141 | 3.79% | 29.21 | 0.322 |
| Reef_upperArms / Lagoon | 115 | 3.09% | 47.85 | 0.649 |
| ranged / Foundry_wood | 106 | 2.85% | 26.88 | 0.508 |
| target / Patinated brass and salt canvas | 84 | 2.26% | 26.85 | 0.359 |
| armor_back / Foundry_leather | 70 | 1.88% | 19.34 | 0.299 |
| armor_shoulder / Foundry_leather | 54 | 1.45% | 15.42 | 0.265 |
| armor_back / Foundry_brass | 33 | 0.89% | 62.34 | 0.234 |
| ranged / Foundry_leather | 29 | 0.78% | 44.35 | 0.229 |
| Reef_Crest / Reef_Crest | 29 | 0.78% | 42.19 | 0.259 |
| armor_hands / Foundry_steel | 27 | 0.73% | 60.22 | 0.229 |
| Reef_Strands / Reef_Strands | 23 | 0.62% | 25.27 | 0.162 |
| armor_shoulder / Foundry_brass | 22 | 0.59% | 48.5 | 0.1 |
| armor_hands / Foundry_brass | 18 | 0.48% | 65.1 | 0.156 |
| scene / background | 15 | 0.4% | 45.01 | 0.13 |
| armor_shoulder / Foundry_steel | 6 | 0.16% | 28.13 | 0.034 |
| Reef_Ivory / Reef_Ivory | 6 | 0.16% | 50.88 | 0.049 |
| armor_back / Foundry_steel | 6 | 0.16% | 75.2 | 0.02 |
| armor_head / Foundry_brass | 3 | 0.08% | 44.21 | 0.019 |
| armor_waist / Foundry_leather | 1 | 0.03% | 15.1 | 0.011 |
| **Box** | 3724 | 100% | 29.29 | 18.42 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 52.59 | 4.557 |
| **Box** | 13125 | 100% | 52.59 | 4.56 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 9001 | 90.92% | 27.48 | 11.899 |
| scene / background | 899 | 9.08% | 51.79 | 0.779 |
| **Box** | 9900 | 100% | 29.68 | 12.68 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 2355 | 36.85% | 38.31 | 5.595 |
| scene / background | 838 | 13.11% | 47.29 | 1.132 |
| armor_chest / Foundry_leather | 410 | 6.42% | 5.33 | 0.441 |
| armor_shoulder / Foundry_brass | 370 | 5.79% | 55.1 | 1.348 |
| Reef_Crest / Reef_Crest | 341 | 5.34% | 31.94 | 0.96 |
| Reef_Strands / Reef_Strands | 319 | 4.99% | 32.7 | 1.01 |
| Reef_head / Lagoon | 241 | 3.77% | 25.23 | 0.374 |
| Reef_upperArms / Lagoon | 239 | 3.74% | 47.27 | 0.599 |
| armor_head / Foundry_brass | 216 | 3.38% | 52.54 | 0.927 |
| ranged / Foundry_steel | 204 | 3.19% | 23.04 | 0.622 |
| armor_head / Foundry_steel | 177 | 2.77% | 27.51 | 0.481 |
| armor_shoulder / Foundry_leather | 162 | 2.53% | 19.76 | 0.513 |
| armor_shoulder / Foundry_steel | 125 | 1.96% | 47.86 | 0.55 |
| ranged / Foundry_brass | 118 | 1.85% | 45.54 | 0.563 |
| armor_back / Foundry_leather | 95 | 1.49% | 20.15 | 0.223 |
| armor_back / Foundry_cloth | 38 | 0.59% | 15.87 | 0.142 |
| armor_hands / Foundry_steel | 27 | 0.42% | 60.22 | 0.132 |
| mace / Foundry_brass | 23 | 0.36% | 53.31 | 0.071 |
| ranged / Foundry_leather | 22 | 0.34% | 45.76 | 0.113 |
| armor_hands / Foundry_brass | 18 | 0.28% | 65.1 | 0.09 |
| ranged / Foundry_wood | 15 | 0.23% | 26.91 | 0.053 |
| armor_back / Foundry_brass | 14 | 0.22% | 62.94 | 0.048 |
| mace / Foundry_steel | 12 | 0.19% | 29.46 | 0.041 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 50.04 | 0.036 |
| mace / Foundry_wood | 2 | 0.03% | 41.58 | 0.007 |
| armor_back / Foundry_steel | 2 | 0.03% | 75.58 | 0.001 |
| armor_wrist / Foundry_brass | 1 | 0.02% | 41.53 | 0.003 |
| **Box** | 6391 | 100% | 36.99 | 16.07 |

## attack_mh_2_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1719 | 46.16% | — | — |
| armor_chest / Foundry_leather | 778 | 20.89% | — | — |
| ranged / Foundry_steel | 310 | 8.32% | — | — |
| ranged / Foundry_brass | 264 | 7.09% | — | — |
| Reef_Crest / Reef_Crest | 145 | 3.89% | — | — |
| ranged / Foundry_wood | 114 | 3.06% | — | — |
| Reef_upperArms / Lagoon | 110 | 2.95% | — | — |
| Reef_Strands / Reef_Strands | 91 | 2.44% | — | — |
| scene / background | 55 | 1.48% | — | — |
| Reef_head / Lagoon | 46 | 1.24% | — | — |
| target / Patinated brass and salt canvas | 41 | 1.1% | — | — |
| ranged / Foundry_leather | 30 | 0.81% | — | — |
| armor_back / Foundry_leather | 8 | 0.21% | — | — |
| armor_back / Foundry_brass | 5 | 0.13% | — | — |
| armor_waist / Foundry_leather | 3 | 0.08% | — | — |
| armor_feet / Foundry_leather | 3 | 0.08% | — | — |
| armor_legs / Foundry_leather | 2 | 0.05% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8637 | 87.24% | — | — |
| scene / background | 895 | 9.04% | — | — |
| armor_shoulder / Foundry_brass | 239 | 2.41% | — | — |
| armor_shoulder / Foundry_steel | 95 | 0.96% | — | — |
| armor_shoulder / Foundry_leather | 18 | 0.18% | — | — |
| armor_wrist / Foundry_brass | 7 | 0.07% | — | — |
| armor_wrist / Foundry_steel | 6 | 0.06% | — | — |
| Reef_upperArms / Lagoon | 3 | 0.03% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1080 | 16.9% | — | — |
| scene / background | 997 | 15.6% | — | — |
| armor_chest / Foundry_leather | 533 | 8.34% | — | — |
| Reef_upperArms / Lagoon | 500 | 7.82% | — | — |
| armor_shoulder / Foundry_brass | 393 | 6.15% | — | — |
| Reef_Crest / Reef_Crest | 392 | 6.13% | — | — |
| Reef_Strands / Reef_Strands | 319 | 4.99% | — | — |
| Reef_head / Lagoon | 305 | 4.77% | — | — |
| ranged / Foundry_steel | 290 | 4.54% | — | — |
| armor_head / Foundry_brass | 279 | 4.37% | — | — |
| armor_head / Foundry_steel | 185 | 2.89% | — | — |
| armor_back / Foundry_leather | 166 | 2.6% | — | — |
| ranged / Foundry_brass | 158 | 2.47% | — | — |
| armor_wrist / Foundry_steel | 144 | 2.25% | — | — |
| armor_shoulder / Foundry_steel | 138 | 2.16% | — | — |
| armor_hands / Foundry_steel | 99 | 1.55% | — | — |
| armor_wrist / Foundry_brass | 71 | 1.11% | — | — |
| armor_shoulder / Foundry_leather | 67 | 1.05% | — | — |
| axe / Foundry_steel | 64 | 1% | — | — |
| armor_wrist / Foundry_leather | 39 | 0.61% | — | — |
| armor_hands / Foundry_leather | 35 | 0.55% | — | — |
| armor_hands / Foundry_brass | 28 | 0.44% | — | — |
| armor_back / Foundry_cloth | 27 | 0.42% | — | — |
| mace / Foundry_wood | 24 | 0.38% | — | — |
| Reef_forearms / Lagoon | 14 | 0.22% | — | — |
| ranged / Foundry_leather | 12 | 0.19% | — | — |
| armor_back / Foundry_brass | 10 | 0.16% | — | — |
| axe / Foundry_brass | 9 | 0.14% | — | — |
| ranged / Foundry_wood | 9 | 0.14% | — | — |
| Reef_Ivory / Reef_Ivory | 4 | 0.06% | — | — |
| **Box** | 6391 | 100% | — | — |

## sunder_armor_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1660 | 44.58% | — | — |
| armor_chest / Foundry_leather | 827 | 22.21% | — | — |
| ranged / Foundry_steel | 257 | 6.9% | — | — |
| ranged / Foundry_brass | 243 | 6.53% | — | — |
| Reef_Crest / Reef_Crest | 124 | 3.33% | — | — |
| ranged / Foundry_wood | 112 | 3.01% | — | — |
| Reef_head / Lagoon | 94 | 2.52% | — | — |
| target / Patinated brass and salt canvas | 93 | 2.5% | — | — |
| Reef_upperArms / Lagoon | 88 | 2.36% | — | — |
| Reef_Strands / Reef_Strands | 84 | 2.26% | — | — |
| ranged / Foundry_leather | 47 | 1.26% | — | — |
| scene / background | 45 | 1.21% | — | — |
| armor_back / Foundry_brass | 27 | 0.73% | — | — |
| armor_back / Foundry_leather | 8 | 0.21% | — | — |
| armor_back / Foundry_steel | 7 | 0.19% | — | — |
| armor_waist / Foundry_leather | 4 | 0.11% | — | — |
| Reef_Ivory / Reef_Ivory | 2 | 0.05% | — | — |
| armor_shoulder / Foundry_leather | 2 | 0.05% | — | — |
| **Box** | 3724 | 100% | — | — |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | — | — |
| **Box** | 13125 | 100% | — | — |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8398 | 84.83% | — | — |
| scene / background | 848 | 8.57% | — | — |
| Reef_forearms / Lagoon | 132 | 1.33% | — | — |
| armor_wrist / Foundry_brass | 92 | 0.93% | — | — |
| armor_wrist / Foundry_leather | 92 | 0.93% | — | — |
| armor_hands / Foundry_steel | 89 | 0.9% | — | — |
| Reef_upperArms / Lagoon | 60 | 0.61% | — | — |
| armor_wrist / Foundry_steel | 58 | 0.59% | — | — |
| mace / Foundry_brass | 34 | 0.34% | — | — |
| armor_hands / Foundry_brass | 32 | 0.32% | — | — |
| armor_shoulder / Foundry_brass | 26 | 0.26% | — | — |
| mace / Foundry_steel | 22 | 0.22% | — | — |
| mace / Foundry_wood | 17 | 0.17% | — | — |
| **Box** | 9900 | 100% | — | — |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1750 | 27.38% | — | — |
| scene / background | 928 | 14.52% | — | — |
| Reef_upperArms / Lagoon | 498 | 7.79% | — | — |
| armor_chest / Foundry_leather | 483 | 7.56% | — | — |
| armor_shoulder / Foundry_brass | 361 | 5.65% | — | — |
| Reef_Crest / Reef_Crest | 323 | 5.05% | — | — |
| Reef_head / Lagoon | 280 | 4.38% | — | — |
| armor_head / Foundry_brass | 277 | 4.33% | — | — |
| Reef_Strands / Reef_Strands | 277 | 4.33% | — | — |
| ranged / Foundry_steel | 241 | 3.77% | — | — |
| armor_shoulder / Foundry_leather | 196 | 3.07% | — | — |
| armor_head / Foundry_steel | 175 | 2.74% | — | — |
| ranged / Foundry_brass | 156 | 2.44% | — | — |
| armor_shoulder / Foundry_steel | 129 | 2.02% | — | — |
| armor_back / Foundry_leather | 122 | 1.91% | — | — |
| Reef_forearms / Lagoon | 50 | 0.78% | — | — |
| armor_back / Foundry_cloth | 40 | 0.63% | — | — |
| armor_wrist / Foundry_leather | 32 | 0.5% | — | — |
| armor_wrist / Foundry_brass | 27 | 0.42% | — | — |
| ranged / Foundry_leather | 14 | 0.22% | — | — |
| ranged / Foundry_wood | 11 | 0.17% | — | — |
| armor_back / Foundry_brass | 10 | 0.16% | — | — |
| armor_wrist / Foundry_steel | 7 | 0.11% | — | — |
| Reef_Ivory / Reef_Ivory | 4 | 0.06% | — | — |
| **Box** | 6391 | 100% | — | — |

