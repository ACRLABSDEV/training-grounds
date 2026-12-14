# Projected parts in the critic boxes

Counts and shares use the closest surface at each pixel center. The L* and detail columns use captured RGB when a matching image exists. Each horizontal or vertical lightness difference contributes half to each endpoint. The detail column sums to the whole box gradient within rounding error.

The figure and main swing use the critic’s exact rectangles. Other poses reuse the idle rectangles for comparison. Background covers the scene outside the actor and dummy. Anti-aliasing and lighting can mix colors at an edge.

## idle_combat_050

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1850 | 49.68% | 14.14 | 1.495 |
| armor_chest / Foundry_leather | 609 | 16.35% | 13.37 | 0.424 |
| armor_head / Foundry_leather | 476 | 12.78% | 16.35 | 0.392 |
| armor_shoulder / Foundry_leather | 371 | 9.96% | 15.57 | 0.449 |
| armor_back / Foundry_leather | 129 | 3.46% | 15.11 | 0.249 |
| armor_waist / Foundry_steel | 71 | 1.91% | 16.78 | 0.036 |
| scene / background | 45 | 1.21% | 53.15 | 0.159 |
| armor_head / Foundry_steel | 38 | 1.02% | 16.42 | 0.056 |
| Reef_head / Lagoon | 37 | 0.99% | 38 | 0.073 |
| armor_legs / Foundry_leather | 35 | 0.94% | 7.84 | 0.028 |
| armor_waist / Foundry_leather | 28 | 0.75% | 17.15 | 0.043 |
| armor_legs / Foundry_steel | 21 | 0.56% | 11.98 | 0.015 |
| armor_back / Foundry_steel | 10 | 0.27% | 14.31 | 0.024 |
| Reef_Strands / Reef_Strands | 3 | 0.08% | 15.52 | 0.007 |
| Reef_forearms / Lagoon | 1 | 0.03% | 27.76 | 0.006 |
| **Box** | 3724 | 100% | 15.21 | 3.46 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 8435 | 85.2% | 32.11 | 8.97 |
| mace / Foundry_steel | 666 | 6.73% | 30.29 | 1.298 |
| scene / background | 473 | 4.78% | 55.08 | 0.536 |
| armor_shoulder / Foundry_leather | 227 | 2.29% | 14.28 | 0.126 |
| mace / Foundry_wood | 50 | 0.51% | 20.62 | 0.033 |
| armor_wrist / Foundry_steel | 26 | 0.26% | 19.01 | 0.016 |
| armor_shoulder / Foundry_steel | 17 | 0.17% | 23.54 | 0.045 |
| armor_shoulder / Foundry_brass | 3 | 0.03% | 56.35 | 0.011 |
| armor_wrist / Foundry_leather | 3 | 0.03% | 12.33 | 0 |
| **Box** | 9900 | 100% | 32.57 | 11.03 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_shoulder / Foundry_leather | 1301 | 20.36% | 13.99 | 1.178 |
| target / Patinated brass and salt canvas | 1237 | 19.36% | 42.62 | 2.018 |
| armor_head / Foundry_steel | 766 | 11.99% | 16.62 | 1.06 |
| scene / background | 681 | 10.66% | 47.74 | 0.833 |
| armor_head / Foundry_leather | 427 | 6.68% | 16.64 | 0.231 |
| armor_head / Foundry_brass | 333 | 5.21% | 39.7 | 0.81 |
| armor_shoulder / Foundry_steel | 304 | 4.76% | 22.62 | 0.768 |
| Reef_head / Lagoon | 296 | 4.63% | 32.15 | 0.311 |
| armor_back / Foundry_cloth | 243 | 3.8% | 14.24 | 0.259 |
| armor_chest / Foundry_leather | 220 | 3.44% | 15.29 | 0.152 |
| armor_shoulder / Foundry_brass | 143 | 2.24% | 47.96 | 0.509 |
| axe / Foundry_steel | 139 | 2.17% | 34.77 | 0.264 |
| armor_wrist / Foundry_steel | 56 | 0.88% | 16.15 | 0.122 |
| armor_back / Foundry_leather | 53 | 0.83% | 14.18 | 0.068 |
| axe / Foundry_wood | 44 | 0.69% | 20.68 | 0.073 |
| Reef_forearms / Lagoon | 39 | 0.61% | 43.72 | 0.14 |
| armor_wrist / Foundry_leather | 33 | 0.52% | 10.18 | 0.062 |
| armor_hands / Foundry_steel | 25 | 0.39% | 22.52 | 0.056 |
| Reef_Ivory / Reef_Ivory | 18 | 0.28% | 64.76 | 0.103 |
| ranged / Foundry_steel | 10 | 0.16% | 19.28 | 0.033 |
| armor_back / Foundry_steel | 10 | 0.16% | 14.31 | 0.014 |
| Reef_Strands / Reef_Strands | 4 | 0.06% | 28.9 | 0.012 |
| ranged / Foundry_leather | 4 | 0.06% | 8.72 | 0.006 |
| armor_hands / Foundry_brass | 2 | 0.03% | 34.23 | 0.01 |
| armor_wrist / Foundry_brass | 2 | 0.03% | 25.52 | 0.007 |
| Reef_Crest / Reef_Crest | 1 | 0.02% | 39.03 | 0.001 |
| **Box** | 6391 | 100% | 27.91 | 9.1 |

## attack_mh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1756 | 47.15% | 14.66 | 1.409 |
| armor_chest / Foundry_leather | 520 | 13.96% | 13.56 | 0.393 |
| armor_head / Foundry_leather | 410 | 11.01% | 16.04 | 0.334 |
| armor_shoulder / Foundry_leather | 187 | 5.02% | 14.7 | 0.401 |
| armor_back / Foundry_leather | 125 | 3.36% | 14.56 | 0.259 |
| armor_waist / Foundry_steel | 95 | 2.55% | 16.75 | 0.073 |
| scene / background | 86 | 2.31% | 47.94 | 0.263 |
| armor_legs / Foundry_leather | 81 | 2.18% | 8.12 | 0.082 |
| armor_wrist / Foundry_leather | 79 | 2.12% | 11.24 | 0.21 |
| armor_head / Foundry_steel | 73 | 1.96% | 15.6 | 0.096 |
| armor_wrist / Foundry_steel | 70 | 1.88% | 17.37 | 0.201 |
| Reef_forearms / Lagoon | 46 | 1.24% | 40.12 | 0.284 |
| armor_waist / Foundry_leather | 38 | 1.02% | 16.26 | 0.074 |
| armor_hands / Foundry_steel | 36 | 0.97% | 19.35 | 0.118 |
| armor_legs / Foundry_steel | 36 | 0.97% | 10.11 | 0.017 |
| axe / Foundry_steel | 24 | 0.64% | 21.43 | 0.128 |
| target / Patinated brass and salt canvas | 17 | 0.46% | 33.97 | 0.06 |
| armor_shoulder / Foundry_brass | 15 | 0.4% | 48.71 | 0.085 |
| armor_shoulder / Foundry_steel | 9 | 0.24% | 19.71 | 0.046 |
| armor_back / Foundry_steel | 8 | 0.21% | 15.04 | 0.015 |
| armor_wrist / Foundry_brass | 3 | 0.08% | 24.5 | 0.01 |
| Reef_Strands / Reef_Strands | 3 | 0.08% | 12.77 | 0.002 |
| ranged / Foundry_steel | 2 | 0.05% | 18.61 | 0.008 |
| armor_hands / Foundry_leather | 2 | 0.05% | 18.51 | 0.016 |
| Reef_Crest / Reef_Crest | 2 | 0.05% | 13.13 | 0.006 |
| armor_hands / Foundry_brass | 1 | 0.03% | 27.27 | 0.004 |
| **Box** | 3724 | 100% | 15.96 | 4.59 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7179 | 72.52% | 33.02 | 8.194 |
| mace / Foundry_steel | 743 | 7.51% | 28.65 | 1.216 |
| scene / background | 381 | 3.85% | 51.01 | 0.453 |
| armor_shoulder / Foundry_leather | 343 | 3.46% | 13.5 | 0.157 |
| armor_hands / Foundry_steel | 338 | 3.41% | 20.02 | 0.435 |
| armor_wrist / Foundry_steel | 323 | 3.26% | 16.95 | 0.3 |
| Reef_forearms / Lagoon | 210 | 2.12% | 36.02 | 0.153 |
| armor_hands / Foundry_leather | 117 | 1.18% | 9.8 | 0.077 |
| armor_head / Foundry_steel | 71 | 0.72% | 22.7 | 0.127 |
| mace / Foundry_wood | 67 | 0.68% | 20.08 | 0.064 |
| armor_head / Foundry_brass | 33 | 0.33% | 35.58 | 0.057 |
| armor_wrist / Foundry_leather | 28 | 0.28% | 15.68 | 0.051 |
| Reef_Ivory / Reef_Ivory | 16 | 0.16% | 70.61 | 0.049 |
| Reef_head / Lagoon | 13 | 0.13% | 23.66 | 0.014 |
| armor_finger2 / Foundry_brass | 12 | 0.12% | 27.59 | 0.026 |
| armor_hands / Foundry_brass | 11 | 0.11% | 40.23 | 0.026 |
| armor_wrist / Foundry_brass | 8 | 0.08% | 38.39 | 0.028 |
| mace / Foundry_leather | 5 | 0.05% | 13.17 | 0.009 |
| Reef_Strands / Reef_Strands | 1 | 0.01% | 35.36 | 0 |
| armor_finger2 / Foundry_steel | 1 | 0.01% | 54.81 | 0.004 |
| **Box** | 9900 | 100% | 31.37 | 11.44 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_shoulder / Foundry_leather | 980 | 15.33% | 14.01 | 1.114 |
| target / Patinated brass and salt canvas | 871 | 13.63% | 39.32 | 1.996 |
| armor_head / Foundry_steel | 831 | 13% | 16.47 | 1.164 |
| axe / Foundry_steel | 708 | 11.08% | 44.89 | 1.189 |
| scene / background | 578 | 9.04% | 47.91 | 0.984 |
| armor_head / Foundry_brass | 360 | 5.63% | 39.3 | 0.882 |
| armor_head / Foundry_leather | 340 | 5.32% | 16.44 | 0.221 |
| armor_shoulder / Foundry_steel | 274 | 4.29% | 22.38 | 0.65 |
| Reef_head / Lagoon | 218 | 3.41% | 30.09 | 0.251 |
| armor_chest / Foundry_leather | 214 | 3.35% | 16.37 | 0.156 |
| armor_back / Foundry_cloth | 208 | 3.25% | 13.43 | 0.176 |
| ranged / Foundry_steel | 200 | 3.13% | 20.23 | 0.41 |
| ranged / Foundry_wood | 126 | 1.97% | 17.68 | 0.163 |
| armor_shoulder / Foundry_brass | 86 | 1.35% | 43.94 | 0.316 |
| armor_wrist / Foundry_leather | 79 | 1.24% | 11.24 | 0.121 |
| armor_wrist / Foundry_steel | 75 | 1.17% | 17.78 | 0.137 |
| armor_back / Foundry_leather | 53 | 0.83% | 13.05 | 0.071 |
| Reef_forearms / Lagoon | 46 | 0.72% | 40.12 | 0.163 |
| armor_hands / Foundry_steel | 44 | 0.69% | 18.4 | 0.113 |
| ranged / Foundry_leather | 39 | 0.61% | 12.79 | 0.098 |
| axe / Foundry_wood | 33 | 0.52% | 19.49 | 0.058 |
| armor_back / Foundry_steel | 8 | 0.13% | 15.04 | 0.009 |
| Reef_Ivory / Reef_Ivory | 7 | 0.11% | 66.65 | 0.029 |
| Reef_Strands / Reef_Strands | 4 | 0.06% | 26.82 | 0.008 |
| armor_wrist / Foundry_brass | 3 | 0.05% | 24.5 | 0.006 |
| ranged / Foundry_brass | 3 | 0.05% | 29.05 | 0.009 |
| armor_hands / Foundry_leather | 2 | 0.03% | 18.51 | 0.009 |
| armor_hands / Foundry_brass | 1 | 0.02% | 27.27 | 0.003 |
| **Box** | 6391 | 100% | 27.78 | 10.51 |

## attack_oh_025

### fig · 1706, 1082, 38, 98

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| armor_back / Foundry_cloth | 1807 | 48.52% | 13.89 | 1.029 |
| armor_chest / Foundry_leather | 844 | 22.66% | 13.28 | 0.624 |
| armor_head / Foundry_leather | 435 | 11.68% | 15.37 | 0.287 |
| armor_shoulder / Foundry_leather | 219 | 5.88% | 16.55 | 0.129 |
| scene / background | 115 | 3.09% | 54.34 | 0.348 |
| Reef_head / Lagoon | 75 | 2.01% | 37.5 | 0.153 |
| target / Patinated brass and salt canvas | 65 | 1.75% | 31.34 | 0.196 |
| armor_waist / Foundry_leather | 46 | 1.24% | 12.45 | 0.152 |
| armor_waist / Foundry_steel | 44 | 1.18% | 12.43 | 0.063 |
| armor_back / Foundry_leather | 41 | 1.1% | 16.81 | 0.078 |
| armor_head / Foundry_steel | 25 | 0.67% | 13.13 | 0.025 |
| Reef_Crest / Reef_Crest | 3 | 0.08% | 23.3 | 0.016 |
| armor_trinket1 / Foundry_leather | 3 | 0.08% | 25.17 | 0.004 |
| Reef_Strands / Reef_Strands | 1 | 0.03% | 11.29 | 0 |
| armor_trinket1 / Foundry_steel | 1 | 0.03% | 37.76 | 0.002 |
| **Box** | 3724 | 100% | 16.12 | 3.11 |

### ground · 1575, 1165, 105, 125

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| scene / background | 13125 | 100% | 53.14 | 6.446 |
| **Box** | 13125 | 100% | 53.14 | 6.45 |

### target · 1768, 1018, 90, 110

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 7864 | 79.43% | 32.72 | 8.63 |
| scene / background | 881 | 8.9% | 53.42 | 0.878 |
| mace / Foundry_steel | 660 | 6.67% | 25.57 | 0.936 |
| Reef_forearms / Lagoon | 126 | 1.27% | 33.09 | 0.055 |
| armor_wrist / Foundry_steel | 85 | 0.86% | 17.83 | 0.071 |
| armor_shoulder / Foundry_leather | 66 | 0.67% | 11.9 | 0.065 |
| mace / Foundry_wood | 53 | 0.54% | 20.71 | 0.028 |
| armor_shoulder / Foundry_brass | 45 | 0.45% | 42.49 | 0.067 |
| armor_wrist / Foundry_leather | 44 | 0.44% | 13.33 | 0.049 |
| armor_shoulder / Foundry_steel | 39 | 0.39% | 21.44 | 0.092 |
| armor_hands / Foundry_steel | 31 | 0.31% | 18.6 | 0.019 |
| armor_wrist / Foundry_brass | 6 | 0.06% | 24.79 | 0.01 |
| **Box** | 9900 | 100% | 33.62 | 10.9 |

### fig_upper · 1691, 1041, 83, 77

| Mesh / material | Pixels | Share | Mean L* | Detail contribution |
| --- | ---: | ---: | ---: | ---: |
| target / Patinated brass and salt canvas | 1429 | 22.36% | 43.36 | 2.877 |
| armor_shoulder / Foundry_leather | 1162 | 18.18% | 15.24 | 0.998 |
| scene / background | 962 | 15.05% | 45.41 | 1.248 |
| armor_head / Foundry_steel | 710 | 11.11% | 15.36 | 0.891 |
| armor_chest / Foundry_leather | 522 | 8.17% | 13.62 | 0.207 |
| armor_head / Foundry_leather | 446 | 6.98% | 15.63 | 0.217 |
| armor_head / Foundry_brass | 323 | 5.05% | 38.15 | 0.729 |
| Reef_head / Lagoon | 259 | 4.05% | 32.07 | 0.296 |
| armor_back / Foundry_cloth | 204 | 3.19% | 13.09 | 0.158 |
| armor_shoulder / Foundry_steel | 175 | 2.74% | 24.34 | 0.541 |
| armor_shoulder / Foundry_brass | 128 | 2% | 43.09 | 0.275 |
| armor_back / Foundry_leather | 31 | 0.49% | 13.48 | 0.066 |
| armor_back / Foundry_steel | 13 | 0.2% | 16.56 | 0.015 |
| Reef_forearms / Lagoon | 11 | 0.17% | 36.09 | 0.017 |
| Reef_Ivory / Reef_Ivory | 8 | 0.13% | 73.65 | 0.054 |
| armor_wrist / Foundry_steel | 4 | 0.06% | 16.07 | 0.013 |
| Reef_Strands / Reef_Strands | 3 | 0.05% | 21.94 | 0.007 |
| armor_wrist / Foundry_leather | 1 | 0.02% | 26.35 | 0 |
| **Box** | 6391 | 100% | 28.66 | 8.61 |

