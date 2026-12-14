# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1735 | 46.59% | 10.46 | 1.308 |
| armor_chest / Foundry_leather | 589 | 15.82% | 12.84 | 0.39 |
| armor_head / Foundry_leather | 498 | 13.37% | 16.86 | 0.437 |
| armor_shoulder / Foundry_leather | 335 | 9% | 15.13 | 0.42 |
| armor_legs / Foundry_leather | 121 | 3.25% | 7.92 | 0.11 |
| armor_back / Foundry_leather | 120 | 3.22% | 13.44 | 0.226 |
| armor_waist / Foundry_steel | 88 | 2.36% | 17 | 0.055 |
| scene / background | 59 | 1.58% | 41.91 | 0.193 |
| armor_legs / Foundry_steel | 42 | 1.13% | 11.26 | 0.032 |
| armor_head / Foundry_steel | 41 | 1.1% | 16.39 | 0.066 |
| Reef_head / Lagoon | 31 | 0.83% | 38.09 | 0.073 |
| armor_waist / Foundry_leather | 31 | 0.83% | 16.78 | 0.048 |
| armor_shoulder / Foundry_steel | 15 | 0.4% | 15.83 | 0.06 |
| armor_back / Foundry_steel | 9 | 0.24% | 14.99 | 0.017 |
| armor_shoulder / Foundry_brass | 7 | 0.19% | 38.83 | 0.044 |
| Reef_Strands / Reef_Strands | 3 | 0.08% | 15.26 | 0.006 |
| **Box** | 3724 | 100% | 13.23 | 3.48 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8321 | 84.05% | 32.28 | 8.859 |
| mace / Foundry_steel | 666 | 6.73% | 32.01 | 1.33 |
| scene / background | 473 | 4.78% | 55.08 | 0.536 |
| armor_shoulder / Foundry_steel | 170 | 1.72% | 18.79 | 0.209 |
| armor_shoulder / Foundry_leather | 112 | 1.13% | 12.49 | 0.064 |
| armor_shoulder / Foundry_brass | 79 | 0.8% | 38.87 | 0.106 |
| mace / Foundry_wood | 50 | 0.51% | 20.62 | 0.033 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 19.01 | 0.016 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 12.33 | 0 |
| **Box** | 9900 | 100% | 32.84 | 11.15 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1347 | 21.08% | 42.04 | 2.433 |
| armor_shoulder / Foundry_steel | 782 | 12.24% | 17.81 | 1.32 |
| armor_head / Foundry_steel | 774 | 12.11% | 16.58 | 1.06 |
| scene / background | 653 | 10.22% | 47.54 | 0.896 |
| armor_shoulder / Foundry_leather | 619 | 9.69% | 13.91 | 0.614 |
| armor_head / Foundry_leather | 443 | 6.93% | 17.08 | 0.245 |
| armor_head / Foundry_brass | 335 | 5.24% | 39.64 | 0.822 |
| armor_shoulder / Foundry_brass | 298 | 4.66% | 43.2 | 0.831 |
| Reef_head / Lagoon | 287 | 4.49% | 32.21 | 0.309 |
| armor_back / Foundry_cloth | 269 | 4.21% | 14.83 | 0.297 |
| armor_chest / Foundry_leather | 188 | 2.94% | 15.07 | 0.138 |
| axe / Foundry_steel | 159 | 2.49% | 32.34 | 0.312 |
| axe / Foundry_wood | 59 | 0.92% | 19.71 | 0.093 |
| armor_back / Foundry_leather | 59 | 0.92% | 12.29 | 0.062 |
| armor_wrist / Foundry_steel | 44 | 0.69% | 15.25 | 0.112 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.83 | 0.102 |
| armor_hands / Foundry_steel | 15 | 0.23% | 16.16 | 0.05 |
| ranged / Foundry_steel | 10 | 0.16% | 18.44 | 0.034 |
| armor_back / Foundry_steel | 9 | 0.14% | 14.99 | 0.01 |
| armor_wrist / Foundry_leather | 7 | 0.11% | 9.62 | 0.012 |
| Reef_forearms / Lagoon | 7 | 0.11% | 29.81 | 0.025 |
| Reef_Strands / Reef_Strands | 4 | 0.06% | 29.54 | 0.013 |
| ranged / Foundry_leather | 4 | 0.06% | 8.72 | 0.006 |
| Reef_Crest / Reef_Crest | 1 | 0.02% | 39.03 | 0.001 |
| **Box** | 6391 | 100% | 28.59 | 9.8 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1654 | 44.41% | 10.68 | 1.174 |
| armor_chest / Foundry_leather | 520 | 13.96% | 13.18 | 0.4 |
| armor_head / Foundry_leather | 366 | 9.83% | 16.73 | 0.347 |
| armor_shoulder / Foundry_leather | 176 | 4.73% | 12.99 | 0.376 |
| armor_legs / Foundry_leather | 153 | 4.11% | 7.69 | 0.114 |
| armor_back / Foundry_leather | 130 | 3.49% | 13.25 | 0.263 |
| scene / background | 110 | 2.95% | 39.09 | 0.292 |
| armor_waist / Foundry_steel | 105 | 2.82% | 16.33 | 0.083 |
| armor_head / Foundry_steel | 80 | 2.15% | 15.44 | 0.117 |
| armor_wrist / Foundry_steel | 69 | 1.85% | 16.85 | 0.195 |
| armor_wrist / Foundry_leather | 68 | 1.83% | 10.81 | 0.165 |
| armor_shoulder / Foundry_brass | 52 | 1.4% | 41.25 | 0.239 |
| armor_waist / Foundry_leather | 41 | 1.1% | 16.09 | 0.076 |
| Reef_forearms / Lagoon | 40 | 1.07% | 37.76 | 0.254 |
| armor_legs / Foundry_steel | 37 | 0.99% | 10.11 | 0.018 |
| armor_hands / Foundry_steel | 35 | 0.94% | 18.93 | 0.113 |
| armor_shoulder / Foundry_steel | 34 | 0.91% | 16.66 | 0.086 |
| target / Patinated brass and salt canvas | 19 | 0.51% | 31.8 | 0.063 |
| axe / Foundry_steel | 15 | 0.4% | 24.26 | 0.089 |
| armor_back / Foundry_steel | 8 | 0.21% | 14.77 | 0.015 |
| armor_wrist / Foundry_brass | 3 | 0.08% | 24.5 | 0.01 |
| Reef_Strands / Reef_Strands | 3 | 0.08% | 13.18 | 0.003 |
| ranged / Foundry_steel | 2 | 0.05% | 18.61 | 0.008 |
| armor_hands / Foundry_leather | 2 | 0.05% | 18.51 | 0.014 |
| armor_hands / Foundry_brass | 1 | 0.03% | 27.27 | 0.004 |
| Reef_Crest / Reef_Crest | 1 | 0.03% | 17.11 | 0.003 |
| **Box** | 3724 | 100% | 14.02 | 4.52 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7174 | 72.46% | 33.01 | 8.178 |
| mace / Foundry_steel | 743 | 7.51% | 30.3 | 1.227 |
| scene / background | 379 | 3.83% | 51.04 | 0.448 |
| armor_hands / Foundry_steel | 338 | 3.41% | 20.02 | 0.435 |
| armor_wrist / Foundry_steel | 323 | 3.26% | 16.95 | 0.3 |
| armor_shoulder / Foundry_leather | 311 | 3.14% | 13.7 | 0.139 |
| Reef_forearms / Lagoon | 210 | 2.12% | 36.02 | 0.153 |
| armor_hands / Foundry_leather | 117 | 1.18% | 9.8 | 0.077 |
| armor_head / Foundry_steel | 71 | 0.72% | 22.77 | 0.126 |
| mace / Foundry_wood | 67 | 0.68% | 20.08 | 0.064 |
| armor_head / Foundry_brass | 33 | 0.33% | 35.39 | 0.056 |
| armor_wrist / Foundry_leather | 28 | 0.28% | 15.68 | 0.051 |
| armor_shoulder / Foundry_steel | 26 | 0.26% | 18.47 | 0.026 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.61 | 0.049 |
| Reef_head / Lagoon | 13 | 0.13% | 23.64 | 0.014 |
| armor_shoulder / Foundry_brass | 13 | 0.13% | 28.67 | 0.028 |
| armor_finger2 / Foundry_brass | 12 | 0.12% | 27.59 | 0.026 |
| armor_hands / Foundry_brass | 11 | 0.11% | 40.23 | 0.026 |
| armor_wrist / Foundry_brass | 8 | 0.08% | 38.39 | 0.028 |
| mace / Foundry_leather | 5 | 0.05% | 13.17 | 0.009 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 35.36 | 0 |
| armor_finger2 / Foundry_steel | 1 | 0.01% | 54.81 | 0.004 |
| **Box** | 9900 | 100% | 31.51 | 11.47 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1002 | 15.68% | 38.21 | 2.091 |
| armor_head / Foundry_steel | 846 | 13.24% | 16.4 | 1.18 |
| armor_shoulder / Foundry_steel | 733 | 11.47% | 20.57 | 1.408 |
| axe / Foundry_steel | 656 | 10.26% | 47.14 | 1.088 |
| scene / background | 546 | 8.54% | 47.92 | 0.906 |
| armor_head / Foundry_brass | 360 | 5.63% | 39.23 | 0.875 |
| armor_head / Foundry_leather | 316 | 4.94% | 17.11 | 0.233 |
| armor_shoulder / Foundry_leather | 315 | 4.93% | 12.66 | 0.424 |
| Reef_head / Lagoon | 270 | 4.22% | 32.22 | 0.299 |
| armor_chest / Foundry_leather | 235 | 3.68% | 16.17 | 0.204 |
| armor_back / Foundry_cloth | 227 | 3.55% | 13.87 | 0.226 |
| ranged / Foundry_steel | 200 | 3.13% | 20.2 | 0.409 |
| armor_shoulder / Foundry_brass | 199 | 3.11% | 40.14 | 0.617 |
| ranged / Foundry_wood | 126 | 1.97% | 17.68 | 0.163 |
| armor_wrist / Foundry_steel | 71 | 1.11% | 17.02 | 0.121 |
| armor_wrist / Foundry_leather | 68 | 1.06% | 10.81 | 0.095 |
| armor_back / Foundry_leather | 58 | 0.91% | 12.99 | 0.079 |
| armor_hands / Foundry_steel | 43 | 0.67% | 18.03 | 0.11 |
| Reef_forearms / Lagoon | 40 | 0.63% | 37.76 | 0.146 |
| ranged / Foundry_leather | 39 | 0.61% | 12.79 | 0.098 |
| axe / Foundry_wood | 13 | 0.2% | 20.68 | 0.036 |
| armor_back / Foundry_steel | 8 | 0.13% | 14.77 | 0.009 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.65 | 0.029 |
| Reef_Strands / Reef_Strands | 4 | 0.06% | 26.76 | 0.008 |
| armor_wrist / Foundry_brass | 3 | 0.05% | 24.5 | 0.006 |
| ranged / Foundry_brass | 3 | 0.05% | 29.05 | 0.009 |
| armor_hands / Foundry_leather | 2 | 0.03% | 18.51 | 0.008 |
| armor_hands / Foundry_brass | 1 | 0.02% | 27.27 | 0.003 |
| **Box** | 6391 | 100% | 28.86 | 10.88 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1660 | 44.58% | 9.29 | 0.81 |
| armor_chest / Foundry_leather | 834 | 22.4% | 12.8 | 0.621 |
| armor_head / Foundry_leather | 453 | 12.16% | 15.89 | 0.319 |
| armor_shoulder / Foundry_leather | 219 | 5.88% | 16.45 | 0.131 |
| scene / background | 110 | 2.95% | 54.57 | 0.355 |
| Reef_head / Lagoon | 69 | 1.85% | 38.17 | 0.149 |
| target / Patinated brass and salt canvas | 68 | 1.83% | 31.79 | 0.211 |
| armor_legs / Foundry_leather | 66 | 1.77% | 7.59 | 0.049 |
| armor_waist / Foundry_steel | 63 | 1.69% | 12.31 | 0.087 |
| armor_waist / Foundry_leather | 49 | 1.32% | 12.95 | 0.164 |
| armor_legs / Foundry_steel | 47 | 1.26% | 10.77 | 0.051 |
| armor_back / Foundry_leather | 46 | 1.24% | 15.21 | 0.096 |
| armor_head / Foundry_steel | 27 | 0.73% | 13.3 | 0.034 |
| armor_shoulder / Foundry_brass | 5 | 0.13% | 43.98 | 0.006 |
| Reef_Crest / Reef_Crest | 3 | 0.08% | 19.36 | 0.013 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 25.17 | 0.004 |
| Reef_Strands / Reef_Strands | 1 | 0.03% | 10.67 | 0.001 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 37.76 | 0.002 |
| **Box** | 3724 | 100% | 13.85 | 3.1 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7896 | 79.76% | 32.92 | 8.622 |
| scene / background | 881 | 8.9% | 53.42 | 0.878 |
| mace / Foundry_steel | 660 | 6.67% | 27.21 | 0.978 |
| Reef_forearms / Lagoon | 126 | 1.27% | 33.09 | 0.055 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 17.83 | 0.071 |
| armor_shoulder / Foundry_steel | 69 | 0.7% | 24.12 | 0.153 |
| mace / Foundry_wood | 53 | 0.54% | 20.71 | 0.028 |
| armor_wrist / Foundry_leather | 44 | 0.44% | 13.33 | 0.049 |
| armor_shoulder / Foundry_brass | 33 | 0.33% | 44.11 | 0.047 |
| armor_hands / Foundry_steel | 31 | 0.31% | 18.6 | 0.019 |
| armor_shoulder / Foundry_leather | 16 | 0.16% | 15.26 | 0.024 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 24.79 | 0.01 |
| **Box** | 9900 | 100% | 33.98 | 10.93 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1517 | 23.74% | 44.4 | 2.927 |
| scene / background | 861 | 13.47% | 45.17 | 1.184 |
| armor_shoulder / Foundry_leather | 854 | 13.36% | 15.36 | 0.692 |
| armor_head / Foundry_steel | 718 | 11.23% | 15.32 | 0.902 |
| armor_chest / Foundry_leather | 518 | 8.11% | 13.35 | 0.214 |
| armor_head / Foundry_leather | 465 | 7.28% | 16.22 | 0.244 |
| armor_shoulder / Foundry_steel | 429 | 6.71% | 20.24 | 0.835 |
| armor_head / Foundry_brass | 323 | 5.05% | 37.92 | 0.724 |
| Reef_head / Lagoon | 247 | 3.86% | 32.32 | 0.287 |
| armor_back / Foundry_cloth | 205 | 3.21% | 14.4 | 0.158 |
| armor_shoulder / Foundry_brass | 180 | 2.82% | 44.56 | 0.395 |
| armor_back / Foundry_leather | 36 | 0.56% | 14.88 | 0.073 |
| armor_back / Foundry_steel | 12 | 0.19% | 16.99 | 0.015 |
| Reef_forearms / Lagoon | 11 | 0.17% | 36.1 | 0.017 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 73.65 | 0.054 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 16.07 | 0.013 |
| Reef_Strands / Reef_Strands | 2 | 0.03% | 17.15 | 0.003 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 26.35 | 0 |
| **Box** | 6391 | 100% | 29.19 | 8.74 |

