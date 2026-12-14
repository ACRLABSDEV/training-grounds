from math import radians, degrees, sqrt, atan2
from mathutils import Vector as V, Quaternion as Q
from score import curve


def X(a):
    return Q((1, 0, 0), radians(a))


def Y(a):
    return Q((0, 1, 0), radians(a))


def Z(a):
    return Q((0, 0, 1), radians(a))


def vcm(x, y, z):
    return V((x * 0.01, y * 0.01, z * 0.01))


def bound(x, lo, hi):
    return max(lo, min(hi, x))


def align(vector, goal):
    return vector.rotation_difference(goal)


def wrist_roll(aim, wrist, axis):
    delta = wrist @ aim.inverted()
    if delta.w < 0:
        delta.negate()
    return degrees(2 * atan2(V((delta.x, delta.y, delta.z)).dot(axis.normalized()), delta.w))


def foot(take, f, sign, angle, offset):
    base = V((0.405 * sign, 0.148, 0.184 if sign == 1 else -0.344))
    yaw = -3 if sign == 1 else -12
    start = base + Y(yaw) @ offset
    x, h, z = start
    if take.spin:
        if sign == 1:
            path = [
                (0, x, h, z, yaw, 0),
                (2, x, h, z, yaw, 0),
                (5, x, h, z, 28, 24),
                (6.7, 0.475, 0.173, 0.099, 83, 33),
                (8, 0.208, 0.167, -0.428, 132, 27),
                (9, -0.254, h, -0.51, 160, 20),
                (11, -0.254, h, -0.51, 202, 12),
                (13, -0.254, h, -0.51, 295, 28),
                (14, -0.07, 0.168, -0.29, 317, 35),
                (15, 0.28, 0.205, 0.08, 342, 27),
                (17, x, h, z, 360 + yaw, 0),
                (22, x, h, z, 360 + yaw, 0),
            ]
        else:
            path = [
                (0, x, h, z, yaw, 0),
                (1, x, h, z, yaw, 0),
                (3, -0.475, 0.182, 0.153, 17, 27),
                (5, 0.026, h, 0.504, 65, 16),
                (6, 0.026, h, 0.504, 78, 11),
                (9, 0.026, h, 0.504, 165, 24),
                (10, 0.331, 0.158, 0.284, 205, 37),
                (11, 0.411, 0.189, -0.11, 252, 36),
                (12, 0.061, 0.152, -0.401, 288, 29),
                (13, x, h, z, 324, 21),
                (16, x, h, z, 360 + yaw, 0),
                (22, x, h, z, 360 + yaw, 0),
            ]
        x, h, z, yaw, angle = curve(f, path)
    flat = Y(yaw)
    pitch = Y(11 * sign) @ X(angle) @ Y(-11 * sign)
    q = flat @ pitch
    return V((x, h, z)) - q @ offset, q, flat, yaw, angle


class Performer:
    def __init__(self, spec, rest):
        self.parents = {b["name"]: b["parent"] for b in spec["bones"]}
        self.origins = {b["name"]: V(b["head"]) for b in spec["bones"]}
        self.dirs = {b["name"]: V(b["tail"]) - V(b["head"]) for b in spec["bones"]}
        self.bind = rest
        self.reach = {}

    def frame(self, take, f):
        p, limbs, face, heels, grip, spin = take.sample(f)
        x, h, z, yaw, ribs, pitch, bank = p
        swivel = Y(spin)
        self.point = {}
        self.deform = {}
        self.tracks = {}

        def start(name):
            par = self.parents[name]
            if par is None:
                return V()
            return self.point[par] + self.deform[par] @ (self.origins[name] - self.origins[par])

        def put(name, q, loc=None):
            par = self.parents[name]
            self.point[name] = loc if loc is not None else start(name)
            self.deform[name] = q
            world = q @ self.bind[name]
            dq = (self.deform[par] @ self.bind[par]).inverted() @ world if par else world
            self.tracks[name] = dq.normalized()

        def turn(name, q):
            put(name, self.deform[self.parents[name]] @ q)

        def solve(upper, lower, target, pole, is_arm):
            origin = start(upper)
            u, v = self.dirs[upper], self.dirs[lower]
            a, b = u.length, v.length
            axis = target - origin
            length = axis.length
            if not is_arm:
                self.reach[(take.name, f, upper)] = length - a - b
            d = bound(length, abs(a - b) + 0.03, a + b - (0.036 if is_arm else 0.0004))
            axis.normalize()
            side = (pole - axis * axis.dot(pole)).normalized()
            along = (a * a - b * b + d * d) / (2 * d)
            bend = axis * along + side * sqrt(max(0, a * a - along * along))
            return u, v, bend, axis * d - bend

        put("root", Q())
        put("hips", swivel @ Y(yaw) @ Z(bank * 0.17), vcm(x, h, z))
        for i, amount in enumerate([0.21, 0.46, 0.76, 1], 1):
            put(
                "spine_0" + str(i),
                swivel @ Y(yaw + (ribs - yaw) * amount) @ X(pitch * amount) @ Z(bank * (0.17 + 0.83 * amount)),
            )
        look, nod, tilt, mouth = face
        head = swivel @ Y(look) @ X(nod + 2 + 0.12 * (pitch - 15)) @ Z(tilt)
        put("neck", self.deform["spine_04"].slerp(head, 0.48))
        put("head", head)
        turn("jaw", X(mouth + 1))
        fade = min(1, f / 3, (take.end - f) / 5)
        for i in range(1, 5):
            back = take.sample(f - i * 1.25)
            drag = bound((back[0][4] + back[5] - ribs - spin) * 0.145, -17, 17) * fade
            wave = bound((pitch - back[0][5]) * 0.24 + (h - back[0][1]) * 0.14, -7, 8) * fade
            turn(
                "braid_0" + str(i),
                Z([-8, -7, -4, 3][i - 1] + drag * 0.68) @ X([8, 6, 2, 0][i - 1] + wave) @ Y(drag * 0.44),
            )
            if i <= 3:
                turn(
                    "tabard_0" + str(i),
                    Z(-drag * 0.64 - bank * 0.18) @ X(-6 - wave * 0.73 - abs(drag) * 0.42) @ Y(drag * 0.58),
                )
        for j, (sg, side) in enumerate([(1, "_l"), (-1, "_r")]):
            thigh, shin, ankle, toes = [k + side for k in ["thigh", "shin", "foot", "toes"]]
            plant, foot_q, flat, fy, roll = foot(take, f, sg, heels[j], self.dirs[ankle])
            pole = Y(0.66 * (spin + yaw) + 0.34 * fy) @ V((sg * 0.46, 0, 1))
            u, v, a, b = solve(thigh, shin, plant, pole, False)

            def leg(vec, goal, ratio):
                y = Y((spin + yaw) * (1 - ratio) + fy * ratio)
                return align(y @ vec, goal) @ y

            thigh_q = leg(u, a, 0.32)
            shin_q = leg(v, b, 0.65)
            put(thigh, thigh_q)
            put(shin, shin_q)
            turn("thigh_twist" + side, Q(u, radians((fy - spin - yaw) * 0.16 + sg * roll * 0.12)))
            turn("shin_twist" + side, Q(v, radians((fy - spin - yaw) * 0.23 - sg * roll * 0.16)))
            put(ankle, foot_q)
            put(toes, flat)
            for k in range(1, 4):
                turn("toe_0" + str(k) + side, Y((k - 2) * roll * 0.07) @ X(roll * 0.04 * (k - 2)))

            wx, wy, wz, az, el, cant = limbs[j]
            load = grip[j]
            lift = bound(6 + (wy - 154) * 0.16, 1, 23)
            reach = bound((wz - 44) * 0.19, 0, 18)
            clav = "clavicle" + side
            turn(clav, Z(lift * sg) @ Y(-sg * (4 + reach)))
            turn("pauldron" + side, Z(sg * (lift * 0.45 + reach * 0.2)) @ X((wy - 140) * -0.085))
            upper, lower, hand = [k + side for k in ["upper_arm", "forearm", "hand"]]
            pole = swivel @ Y(ribs * 0.5) @ V((sg * 0.91, -0.78, -1.13))
            power = 0
            if (take.arc and side[1] in take.hands) or (take.name == 'dynamite' and sg==-1):
                power = min(1, f / min(5, take.beat-1), (take.end-f) / 6)
                power = power * power * (3 - 2 * power)
                pole_weight = power
                if take.name=='dynamite':
                    pole_weight*=.63
                if take.name=="attack_mh":
                    pole_weight *= curve(f-take.beat,[(-5,1),(-2,.65),(0,.65),(2,1)])[0]
                pole = pole.lerp(Y(ribs * 0.85) @ V((sg * 0.73, -1.06, -0.32)), pole_weight)
            sip = (
                curve(f, [(0, 0), (4, 0), (7, 1), (14, 1), (19, 0), (28, 0)])[0]
                if take.name == "potion" and sg == -1
                else 0
            )
            if sip:
                lips = self.point["head"] + head @ (V((0, 2.124, 0.431)) - self.origins["head"])
                pole = pole.lerp(V((-1.51, -0.31, -0.33)), sip)
            wrist = swivel @ vcm(wx, wy, wz)
            goal = wrist.copy()
            base = self.origins["weapon" + side] - self.origins[hand]
            weapon = swivel @ Y(az) @ X(-el) @ Z(cant)
            for _ in range(7 if sip else 1):
                u, v, a, b = solve(upper, lower, wrist, pole, True)
                palm = weapon @ X(16.260205)
                direction = palm @ base
                bend = degrees(direction.angle(b))
                impact = max(0, 1 - abs(f - take.beat) / 3) if side[1] in take.hands else 0
                limit = 37 + impact * (16 if take.spin else 9)
                if bend > limit:
                    amount = (1 - limit / bend) ** 1.24
                    palm = Q().slerp(align(direction, b), amount) @ palm
                if sip:
                    wrist = goal.lerp(lips - palm @ (base - V((0, 0.28, 0.96)) * 0.185), sip)
            hint = swivel @ Y(ribs * 0.55)
            if power:
                lift_plane = power
                if take.name == "attack_mh":
                    lift_plane *= curve(f-take.beat,[(-5,.55),(-2,.05),(0,0),(4,.87),(8,.5)])[0]
                elif take.name in ("attack_mh_2","attack_oh_2","attack_oh"):
                    lift_plane *= curve(f-take.beat,[(-5,.68),(-2,.63),(0,.4),(3,.88),(6,.83)])[0]
                hint = Y(ribs * (0.55+0.35*lift_plane)) @ X(-lift_plane * bound(64+(wy-170)*.32,40,90))
            shoulder = align(hint @ u, a) @ hint
            elbow = align(hint @ v, b) @ hint
            if take.name == 'attack_mh' and side == '_r' and power:
                coil = power * curve(f-take.beat,[(-5,0),(-2,.48),(0,1),(1,.86),(5,0)])[0]
                shoulder = Q(a, radians(-25*coil)) @ shoulder
                elbow = Q(b, radians(-18*coil)) @ elbow
            twist = bound(wrist_roll(elbow, palm, b), -95, 95)
            put(upper, shoulder)
            turn("upper_arm_twist" + side, Q(u, radians(twist * 0.24)))
            put(lower, Q(b, radians(twist * 0.33)) @ elbow)
            turn("forearm_twist" + side, Q(v, radians(twist * 0.55)))
            put(hand, palm)
            turn("weapon" + side, X(-load * 3) @ Y(load * 6 * sg))
            for k, digit in enumerate(["index", "middle", "ring"]):
                pressure = 0.85 + load * (1 + 0.14 * (k - 1))
                for i, angle in enumerate([69, 71, 45], 1):
                    turn(f"{digit}_0{i}" + side, Q((0, 0.28, 0.96), radians(-sg * angle * pressure)))
            for i, angle in enumerate([-19, 4, 8], 1):
                pressure = 0.85 + load * 0.78
                turn("thumb_0" + str(i) + side, Z(-sg * pressure * [17, 1, -12][i - 1]) @ X(angle * pressure))
        assert set(self.tracks) == set(self.parents)
        return self.point["hips"], self.tracks
