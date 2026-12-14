import numpy as np
from numpy import exp, sin, clip, abs


def points(data, key):
    xyz = np.empty(len(data.vertices) * 3, np.float32)
    data.vertices.foreach_get(key, xyz)
    return xyz.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]


def mask(d):
    t = clip(0.5 + d * 0.5, 0, 1)
    return t * t * (3 - 2 * t)


def bell(d):
    return exp(-d * d)


def carve(obj, revision):
    mesh = obj.data
    xyz = points(mesh, "co") * 1000
    normals = points(mesh, "normal")
    X, y, z = xyz.T
    x = abs(X)
    if revision == 1:
        return
    front = mask((z - 16) / 90)
    back = 1 - front
    core = mask((y - 1120) / 50) * mask((330 - x) / 66) * mask((2045 - y) / 45)

    def stroke(a, b, r, s):
        return bell(a / r) * bell(b / s)

    def ellipse(dx, dy, dz, w, h, d):
        return stroke(dx, dy, w, h) * bell(dz / d)

    delta = 0.0
    chest = 21 * stroke(x - 128, y - 1816 - 0.1 * x, 110, 78) + 16 * stroke(x - 118, y - 1788 + 0.042 * x, 102, 40)
    chest += 10 * stroke(x - 193, y - 1852 + 0.29 * x, 100, 73)
    chest -= 11 * stroke(x, y - 1825, 17, 112) + 10 * stroke(x - 113, y - 1743 - 0.00097 * (x - 94) ** 2, 114, 14)
    chest += 14 * stroke(x - 128, y - 1920 - 0.14 * x + 8 * sin(x * 0.026), 117, 14)
    chest -= 11 * stroke(x - 104, y - 1953 - 0.12 * x, 92, 25)
    chest += 8 * stroke(x - 24, y - 1918, 15, 16)
    chest -= 10 * stroke(x, y - 1936, 18, 24)
    absfold = 0.0
    for j, (level, w) in enumerate([(1692, 62), (1607, 60), (1526, 55), (1440, 49)]):
        absfold += 17 * stroke(x - w, y - level - 0.13 * x, 53, 42 if j < 3 else 67)
        absfold -= 5 * stroke(x - w, y - level + 37 - 0.06 * x, 67, 13)
    absfold -= 9 * stroke(x, y - 1571, 13, 159) + 9 * stroke(x, y - 1484, 10, 13)
    absfold -= 6 * stroke(x - 119 - 0.10 * (y - 1580), y - 1590, 19, 152)
    absfold += 9 * stroke(x - 168 - 0.19 * (y - 1520), y - 1550, 51, 120)
    absfold -= 8 * stroke(x - 147, y - 1395 - 0.51 * (x - 112), 95, 18)
    for j in range(3):
        absfold += 8 * stroke(x - 188 - j * 14, y - 1562 - j * 47 - 0.65 * (x - 157), 53, 24)
    delta += core * front * (chest + 0.88 * absfold)
    traps = 16 * stroke(x - 75, y - 1905 - 0.86 * x, 103, 76)
    traps += 15 * stroke(x - 84 - 0.49 * (y - 1814), y - 1802, 56, 129)
    traps += 22 * stroke(x - 180, y - 1843 + 0.42 * (x - 180), 79, 80)
    traps -= 9 * stroke(x - 200, y - 1903 - 0.38 * (x - 170), 81, 17)
    traps -= 10 * stroke(x - 122 - 0.5 * (y - 1752), y - 1802, 20, 101)
    traps += 19 * stroke(x - 194 - 0.32 * (y - 1654), y - 1708, 76, 126)
    traps -= 8 * stroke(x - 158, y - 1642 - 0.8 * (x - 130), 93, 21)
    traps += 14 * stroke(x - 54 - 0.21 * (y - 1550), y - 1539, 36, 165)
    traps -= 13 * stroke(x, y - 1730, 19, 276)
    traps += 4 * stroke(x, y - 1702, 12, 206) * (1 + sin(0.112 * y))
    delta += core * back * traps
    throat = mask((300 - z) / 34) * mask((y - 1915) / 70) * mask((2166 - y) / 56) * mask((168 - x) / 24)
    delta += throat * (
        front
        * (
            13 * stroke(x - 51 - 0.35 * (y - 1990), y - 2030, 20, 139)
            + 10 * stroke(x, y - 2034, 27, 26)
            - 8 * stroke(x - 28, y - 2030, 15, 90)
        )
        + back * 11 * stroke(x - 47, y - 2044, 29, 108)
    )
    limb = mask((x - 313) / 45)
    t = (x - 324) * 0.47 + (1922 - y) * 0.88
    r = (x - 324) * 0.88 + (y - 1922) * 0.47
    b = z - 52 + t * 0.067
    shoulder = 25 * stroke(t - 44, r - 89, 117, 91) * bell(b / 145) + 14 * stroke(t - 54, abs(b) - 99, 107, 65)
    shoulder -= 10 * stroke(t - 164 - 0.40 * r + 0.13 * b, r - 40, 27, 95)
    shoulder -= 8 * stroke(b - 51 + 0.61 * t, t - 34, 17, 105) * mask(r / 72)
    shoulder -= 8 * stroke(b + 60 - 0.45 * t, t - 42, 17, 92) * mask(r / 72)
    upper = 18 * stroke(t - 273, r + 8 + 0.22 * (t - 254), 100, 61) * mask((b - 48) / 30)
    upper += 16 * stroke(t - 248, r - 44 + 0.30 * (t - 260), 111, 48) * mask((-b - 42) / 45)
    upper += 9 * stroke(t - 300, r + 26, 110, 29) * mask((-b - 41) / 45)
    upper -= 7 * stroke(t - 324, b + 14 + 0.35 * (t - 287), 113, 17) * mask((r - 36) / 27)
    upper += 10 * stroke(t - 367, b - 22, 88, 39) * mask((r - 47) / 22)
    delta += limb * (shoulder + upper) * mask((480 - t) / 74)
    delta += 14 * ellipse(x - 556, y - 1514, z + 65, 44, 40, 25) + 10 * ellipse(
        x - 608, y - 1544, z - 15, 33, 42, 33
    )
    t = 0.398 * (x - 545) - 0.853 * (y - 1508) + 0.338 * (z - 20)
    r = 0.906 * (x - 545) + 0.422 * (y - 1508)
    b = z - 20 - 0.338 * t
    fore = 16 * stroke(t - 128, b - 48 + 0.24 * (t - 135), 119, 39) * mask((r - 1) / 45)
    fore += 11 * stroke(t - 155, r + 24 - 0.16 * (t - 107), 103, 41) * mask((b - 23) / 58)
    fore += 13 * stroke(t - 157, r - 22 - 0.22 * (t - 145), 102, 43) * mask((-b - 29) / 49)
    fore -= 7 * stroke(t - 210, b - 12 + 0.30 * (t - 130), 136, 14) * mask(r / 28)
    fore -= 7 * stroke(t - 236, r + 13 - 0.28 * (t - 127), 134, 12) * mask(-b / 32)
    for j in (-1, 0, 1):
        fore += 5 * stroke(t - 337, b - j * 32 + 0.13 * (t - 352), 113, 11) * mask((r - 27) / 24)
    fore += 8 * stroke(t - 429, b + 43, 25, 17) * mask((r - 20) / 24)
    delta += fore * mask((x - 465) / 50) * mask((478 - t) / 26)
    palm = mask((x - 809) / 18) * mask((x - 770 + 0.36 * (y - 985)) / 32)
    for j in (-1, 0, 1):
        b = z - 236 + 0.305 * (y - 927) - j * 67
        delta += palm * (
            5 * stroke(y - 944 - j * 18, b, 19, 22) + 5 * stroke(y - 1007, b + j * (y - 927) * 0.18, 64, 10)
        )
    for k in (845, 785):
        delta += 5 * ellipse(x - 847, y - k, z - 260, 16, 13, 102)
    legs = mask((1104 - y) / 70) * mask((451 - x) / 65)
    a = x - 240 + 0.161 * (y - 697)
    rel = z - 116 + 0.32 * (y - 697)
    q = mask((rel - 54) / 49)
    thigh = 16 * stroke(a + 4 - 0.15 * (y - 963), y - 959, 62, 136)
    thigh += 15 * stroke(a + 63 + 0.15 * (y - 828), y - 815, 43, 71)
    thigh += 16 * stroke(a - 90 + 0.09 * (y - 939), y - 952, 53, 107)
    thigh -= 8 * stroke(a + 36 - 0.34 * (y - 805), y - 920, 16, 117)
    thigh -= 6 * stroke(a - 43 - 0.24 * (y - 865), y - 933, 17, 112)
    thigh += 16 * stroke(a, y - 698, 59, 46) + 8 * stroke(a, y - 739, 36, 62)
    thigh -= 5 * stroke(a - 65, y - 707, 15, 48)
    delta += legs * q * thigh
    delta += (
        legs
        * (1 - q)
        * (
            13 * stroke(a - 82 + 0.17 * (y - 937), y - 963, 50, 145)
            + 12 * stroke(a + 20, y - 967, 61, 109)
            - 7 * stroke(a - 34 - 0.17 * (y - 934), y - 933, 14, 112)
        )
    )
    a = x - 240 + 0.116 * (y - 697)
    rel = z - 116 - 0.34 * (y - 697)
    calf = 19 * stroke(a + 41 - 0.32 * (y - 503), y - 505, 56, 89)
    calf += 14 * stroke(a - 49 - 0.16 * (y - 517), y - 528, 53, 82)
    calf -= 9 * stroke(a - 0.09 * (y - 534), y - 551, 18, 68)
    calf += 12 * stroke(a - 7, y - 280, 21, 135) - 5 * stroke(abs(a) - 37, y - 298, 12, 98)
    shin = 9 * stroke(a + 12 - 0.08 * (y - 386), y - 398, 19, 155)
    shin += 10 * stroke(a - 38 - 0.19 * (y - 428), y - 482, 32, 116) - 6 * stroke(
        a - 11 - 0.18 * (y - 429), y - 445, 12, 132
    )
    delta += legs * mask((574 - y) / 98) * (mask((rel - 12) / 64) * shin + mask((12 - rel) / 64) * calf)
    delta += legs * 10 * stroke(abs(a) - 64, y - 184 + a * 0.17, 31, 25)
    for j in (-1, 0, 1):
        delta += (
            legs
            * 7
            * stroke(x - 344 - j * 66 - 0.25 * (z - 129), z - 118, 16, 70)
            * mask((167 - y) / 35)
            * mask((y - 97) / 26)
        )
    delta *= 1 - 0.99 * ellipse(x - 307, y - 1764, z - 27, 62, 73, 124)
    xyz = xyz + normals * delta[:, None]
    mesh.vertices.foreach_set("co", (xyz[:, [0, 2, 1]] * [0.001, -0.001, 0.001]).astype("f").ravel())
    mesh.update()
