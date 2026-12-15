from math import cos, sin, pi, radians
import numpy as np


def tint(code):
    return (np.array(tuple(bytes.fromhex(code))) / 255) ** 2.2


def hands(spec, joints):
    output = {"armor_hands": {}, "armor_finger1": {}, "armor_finger2": {}}
    for side, key, slot in [(1, "_l", "armor_finger1"), (-1, "_r", "armor_finger2")]:
        socket = spec["sockets"]["hand" + key]
        shaft, up = np.array(socket["forward"]), np.array(socket["up"])
        axes = np.array([side * np.cross(up, shaft), up, shaft])
        anchor = joints.index(socket["bone"])
        wrist = joints.index("forearm_twist" + key)

        def loft(rows, color, material, mesh="armor_hands", loop=True, reverse=False, wrap=False):
            grid = np.array([r[0] for r in rows])
            nr, nc = grid.shape[:2]
            grid = grid.reshape(-1, 3)
            positions = np.array(socket["position"]) + grid @ axes * .001
            a = np.arange(nr * nc).reshape(nr, nc)[:-1]
            b = np.roll(a, -1, axis=1)
            if not loop:
                a, b = a[:, :-1], b[:, :-1]
            tri = np.stack([a, b, a + nc, b, b + nc, a + nc], axis=-1).reshape(-1, 3)
            if reverse != (side < 0):
                tri = tri[:, ::-1]
            p, q, r = positions[tri.T]
            face = np.cross(q - p, r - p)
            normal = np.zeros_like(positions)
            for col in tri.T:
                np.add.at(normal, col, face)
            normal /= np.maximum(1e-14, np.linalg.norm(normal, axis=1, keepdims=True))
            shade = np.stack([np.broadcast_to(x[1], (nc,)) for x in rows]).ravel()
            rgb = np.clip(tint(color)[None, :] * shade[:, None], 0, 1)
            weight = np.clip((grid[:, 1] - 121) / 65, 0, 1) if wrap else np.zeros(len(grid))
            joint = np.tile([anchor, wrist, 0, 0], (len(positions), 1))
            weights = np.column_stack((1 - weight, weight, weight * 0, weight * 0))
            u = np.tile(np.linspace(.54, .96, nc), nr)
            v = np.repeat(np.linspace(.19 if material == 2 else .54, .71 if material == 2 else .93, nr), nc)
            data = dict(POSITION=positions, NORMAL=normal, TEXCOORD_0=np.column_stack((u, v)),
                        JOINTS_0=joint, WEIGHTS_0=weights, COLOR_0=np.column_stack((rgb, np.ones(len(grid)))))
            output[mesh].setdefault(material, []).append((data, tri))

        def gauntlet(profile, color, mat, opening=pi, count=20, wrap=False):
            closed = opening == pi
            angle = np.linspace(-opening, opening, count, endpoint=not closed)
            c, s = np.cos(angle), np.sin(angle)
            rows = []
            for y, x, radius, width, value in profile:
                drop = 0 if closed else 13 * c ** 3
                points = np.stack([x + radius * c, y - drop + 0 * c, width * s], axis=1)
                rows.append((points, value * (.85 + .15 * c)))
            loft(rows, color, mat, loop=closed, wrap=wrap)

        gauntlet([(217, -15, 70, 67, .31), (197, -9, 81, 77, .65), (153, 6, 78, 74, .84),
                  (120, 13, 75, 80, .73), (93, 22, 76, 94, .85), (73, 26, 79, 104, .96),
                  (53, 36, 75, 109, .94), (36, 52, 57, 112, .81), (22, 67, 37, 107, .69),
                  (8, 72, 35, 101, .54), (-4, 72, 28, 97, .39), (-11, 72, 5, 74, .32)],
                 "4b2423", 2, count=24, wrap=True)
        gauntlet([(183, -5, 78, 77, .43), (178, -3, 89, 86, .78), (171, 1, 90, 87, 1.22),
                  (163, 4, 87, 85, .72), (140, 10, 84, 82, 1.07), (134, 12, 85, 83, .72),
                  (126, 14, 88, 86, 1.21), (121, 15, 78, 79, .41)], "572226", 2, wrap=True)
        gauntlet([(168, 2, 87, 86, .65), (164, 4, 92, 90, 1.22), (157, 5, 92, 90, .89),
                  (154, 6, 85, 84, .72)], "e3a44f", 1, wrap=True)
        for y, x, w, color in [(135, 22, 90, "4b7098"), (91, 41, 107, "294674")]:
            gauntlet([(y, x, 68, w - 11, .4), (y - 4, x, 78, w, 1.17), (y - 12, x, 81, w + 2, .97),
                      (y - 34, x, 83, w + 6, .83), (y - 45, x, 83, w + 6, .73),
                      (y - 50, x, 72, w - 4, .32)], color, 0, 1.38, 17)
            gauntlet([(y - 35, x, 82, w + 6, .51), (y - 38, x, 86, w + 9, 1.56),
                      (y - 44, x, 86, w + 9, 1), (y - 48, x, 78, w + 1, .4)], "e9ad5c", 1, 1.39, 17)

        def curl(profile, color, material, mesh="armor_hands", count=14, opening=pi, reverse=False):
            closed = opening == pi
            u = np.linspace(-opening, opening, count, endpoint=not closed)
            c, s = np.cos(u), np.sin(u)
            rows = []
            for angle, z, low, high, width, light in profile:
                d = radians(angle)
                r = (low + high + (high - low) * c) * .5
                points = np.column_stack((r * cos(d), -r * sin(d), z + width * s))
                shade = .043 + .957 * np.maximum(c, 0) ** 1.77 if material == 2 else .24 + .76 * np.maximum(c, 0) ** .68
                rows.append((points, light * shade))
            loft(rows, color, material, mesh, closed, reverse)

        curl([(-60, -4, 48, 66, 48, .26), (-78, -4, 36, 73, 85, .44), (-92, -4, 31, 78, 99, .39),
              (-106, -5, 31, 80, 99, .59), (-121, -7, 31, 79, 99, .39), (-136, -7, 31, 77, 97, .42),
              (-147, -7, 31, 75, 93, .33), (-159, -7, 32, 69, 87, .17), (-168, -7, 39, 54, 78, .12)],
             "542227", 2, count=14, reverse=True)
        for digit, z, offset in [(0, 76, -4), (1, 0, 0), (2, -74, 6)]:
            joints_profile = [
                (-34, 46, 92, 26, .38), (-18, 34, 108, 36, .68), (-5, 31, 113, 38, 1.13),
                (7, 30, 111, 37, .93), (20, 30, 104, 35, .76), (31, 30, 104, 35, .86),
                (41, 30, 110, 36, 1.52), (51, 30, 110, 37, 1.09), (62, 31, 102, 35, .67),
                (66, 32, 96, 33, .08), (71, 30, 102, 35, .83), (85, 30, 103, 36, 1.46),
                (97, 30, 101, 35, .89), (106, 30, 104, 35, 1.09), (114, 30, 103, 35, 1.17),
                (122, 31, 96, 34, .61), (126, 32, 92, 32, .074), (132, 31, 96, 34, .83),
                (147, 30, 94, 34, 1.08), (163, 30, 91, 33, .89), (177, 31, 87, 31, .77),
                (189, 36, 80, 26, .72), (198, 45, 67, 16, .47), (201, 54, 57, 3, .39)]
            curl([(a - offset, z, low, high - (4 if digit == 2 else 0), width - (1 if digit == 2 else 0), value)
                  for a, low, high, width, value in joints_profile], "743028" if digit != 1 else "652226", 2)
            if digit != 2:
                curl([(a - offset, z, low, high, width, light) for a, low, high, width, light in [
                    (-5, 34, 106, 34, .47), (0, 36, 117, 37, 1.52), (14, 37, 117, 36, 1.17),
                    (27, 39, 112, 35, .84), (31, 37, 104, 32, .53)]], "7692a9", 0, count=9, opening=1.29)
        curl([(-43, 68, 62, 121, 21, .53), (-61, 76, 54, 121, 35, .94), (-77, 78, 41, 119, 39, 1.09),
              (-95, 79, 32, 116, 42, .86), (-111, 80, 31, 114, 40, .99), (-124, 80, 31, 112, 38, 1.19),
              (-136, 78, 35, 111, 38, .91), (-144, 76, 55, 116, 36, .52), (-150, 73, 67, 129, 38, .92),
              (-159, 65, 73, 144, 40, 1.36), (-165, 59, 78, 147, 39, 1.01), (-170, 50, 81, 141, 37, .6),
              (-173, 45, 83, 136, 35, .13), (-176, 40, 86, 142, 37, .81), (-184, 30, 88, 143, 36, 1.29),
              (-192, 22, 89, 140, 34, .91), (-199, 15, 94, 132, 27, .8), (-203, 11, 100, 124, 16, .62),
              (-205, 9, 111, 114, 3, .45)], "79332a", 2, count=16, reverse=True)
        curl([(-112, 80, 38, 108, 36, .56), (-116, 80, 38, 120, 40, 1.4),
              (-130, 79, 40, 119, 40, .86), (-138, 78, 40, 110, 36, .62)], "7291ac", 0,
             count=9, opening=1.27, reverse=True)
        curl([(6, -74, 31, 104, 34, .55), (8, -74, 31, 114, 38, 1.2), (11, -74, 31, 114, 38, 1.48),
              (17, -74, 31, 114, 38, .88), (20, -74, 31, 114, 38, 1.34), (22, -74, 31, 106, 34, .44)],
             "f8c36a", 1, slot, count=16)
        d = radians(14)
        direction = np.array((cos(d), -sin(d), 0))
        across = np.array((sin(d), cos(d), 0))
        rows = []
        for distance, size, value in [(109, 15, .4), (117, 18, 1.24), (122, 16, 1.44), (131, 3, 1)]:
            center = distance * direction + np.array([0, 0, -74])
            rows.append(([center + size * (across * cos(u) + np.array([0, 0, sin(u)]))
                          for u in np.arange(4) * pi / 2], value))
        loft(rows, "28dde7" if side > 0 else "c54aff", 0, slot)
    for groups in output.values():
        for mat, parts in groups.items():
            attributes = {k: np.concatenate([a[k] for a, f in parts]) for k in parts[0][0]}
            offsets = np.cumsum([0] + [len(a["POSITION"]) for a, f in parts])
            groups[mat] = (attributes, np.concatenate([f + i for i, (a, f) in zip(offsets, parts)]))
    return output
