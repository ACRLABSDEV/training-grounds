from math import radians, degrees, sqrt, atan2
from mathutils import Vector as V, Quaternion as Q
from score import curve
from asset import here
import json

reference = json.loads((here / "guard.json").read_text())
guard_pose = reference["gltfLocal"]
guard = {k: Q((x["rotation"][3], *x["rotation"][:3])) for k,x in guard_pose.items()}
hips = V(reference["gltfLocal"]["hips"]["translation"])


def ease(x):
    x = min(1,max(0,x))
    return x*x*(3-2*x)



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
    leg = reference["legIK"]["l" if sign==1 else "r"]
    base = V(leg["ankle"])
    yaw = leg["footYaw"]
    start = base + Y(yaw) @ offset
    x, h, z = start
    side = "l" if sign == 1 else "r"
    if side in take.steps:
        dx, lift, dz, pivot = curve(f, take.steps[side])
        x, h, z = x + dx*.01, h + lift*.01, z + dz*.01
        yaw += pivot
    if take.name == "thunder_clap" and sign == 1:
        ox,lift,oz=curve(f,[(1,0,0,0),(3,.031,.27,-.09),(4,.046,.303,-.044),(6,0,0,0)])
        x,h,z=x+ox,h+lift,z+oz
    if take.spin:
        if sign == 1:
            path = [
                (0, x, h, z, yaw, 0),
                (2, x, h, z, yaw, 0),
                (5, x, h, z, 13, 11),
                (7, x, h, z, 93, 27),
                (8, -0.045, 0.205, -0.065, 138, 27),
                (9, -0.58, h, -0.106, 176, 20),
                (11, -0.58, h, -0.106, 240, 17),
                (12, -0.58, h, -0.106, 276, 28),
                (13, -0.130, 0.195, 0.154, 312, 32),
                (14, 0.197, 0.173, 0.304, 343, 22),
                (15, x, h, z, 360 + yaw, 8),
                (18, x, h, z, 360 + yaw, 0),
                (22, x, h, z, 360 + yaw, 0),
            ]
        else:
            path = [
                (0, x, h, z, yaw, 0),
                (1, x, h, z, yaw, 0),
                (5, x, h, z, 24, 9),
                (6, -0.279, 0.187, 0.171, 69, 27),
                (7, -0.095, h, 0.65, 113, 16),
                (9, -0.095, h, 0.65, 165, 24),
                (10, 0.454, 0.195, 0.217, 209, 37),
                (11, 0.181, 0.19, -0.383, 259, 34),
                (12, -0.259, h, -0.51, 291, 24),
                (13, -0.259, h, -0.51, 325, 20),
                (15, -0.259, h, -0.51, 365, 23),
                (16.5, -0.428, 0.158, -0.316, 370, 21),
                (18, x, h, z, 360 + yaw, 0),
                (22, x, h, z, 360 + yaw, 0),
            ]
        x, h, z, yaw, angle = curve(f, path)
    flat = Y(yaw)
    pitch = Y(11 * sign) @ X(angle) @ Y(-11 * sign)
    q = flat @ pitch
    return V((x, h, z)) - q @ offset, q, flat, yaw, angle


chin = {
    "rend": [(6,0,0,0),(9,-9,-9,1),(12,0,0,0)],
    "heroic_strike": [(8,0,0,0),(11,15,-11,-5),(13,25,-15,-7),(14,12,-8,-3),(16,-9,-3,-1),(18,-9,0,0),(20,-4,0,0),(22,0,0,0)],
    "attack_mh_3": [(10,0,0,0),(13,16,-13,-7),(14,15,-10,-4),(16,3,-8,0),(18,0,0,0)],
    "bloodthirst": [(4,0,0,0),(7,21,-16,-5),(10,24,-15,-5),(12,19,-10,-5),(15,0,0,0)],
    "attack_oh_3": [(10,0,0,0),(13,-19,-16,5),(15,-20,-16,5),(16,-15,-12,3),(18,0,0,0)],
    "attack_mh": [(12,0,0,0),(15,13,-14,0),(18,10,-11,0),(22,0,0,0)],
    "attack_oh": [(11,0,0,0),(14,-9,-6,0),(17,-9,-6,0),(21,0,0,0)],
    "attack_oh_2": [(13,0,0,0),(16,-14,-11,0),(17,-13,-12,0),(20,0,0,0)],
    "attack_mh_2": [(12,0,0,0),(15,14,-14,0),(17,12,-9,0),(20,0,0,0)],
    "cleave": [(15,0,0,0),(18,3,0,0),(21,0,0,0)],
    "execute": [
        (5,0,0,0),(8,6,-8,0),(9,6.5,-2,0),(10,7,-9,0),(12,10,-13,0),
        (13,14,-15,-3),(14,14,-15,-3),(16,12,-13,0),(20,0,0,0)
    ],
    "mocking_blow": [(4,0,0,0),(7,5,-6,0),(9,5,-6,0),(12,0,0,0)],
}
hair = {
    "heroic_strike": [(11,0,0),(14,6,5),(17,0,0)],
    "bloodthirst": [(4,0,0),(7,9,-11),(9,10,-10),(12,0,0)],
    "attack_oh_2": [(14,0,0),(18,5,5),(21,0,0)],
    "execute": [(6,0,0),(8,4,0),(9,5,0),(12,0,0)],
    "potion": [(5,0,0),(9,11,0),(15,11,0),(19,0,0)],
    "dynamite": [(2,0,0),(5,7,0),(7,10,0),(10,0,0)],
    "retaliation": [(2,0,0),(4,10,0),(6,11,0),(10,0,0)],
    "piercing_howl": [(2,0,0),(4,6,6),(6,6,6),(10,0,0)],
}


class Performer:
    sip_lower = 25
    sip_retract = 18
    sip_pole = (-1.51, -1.9, -0.33)

    def __init__(self, spec, rest):
        self.parents = {b["name"]: b["parent"] for b in spec["bones"]}
        self.origins = {b["name"]: V(b["head"]) for b in spec["bones"]}
        self.dirs = {b["name"]: V(b["tail"]) - V(b["head"]) for b in spec["bones"]}
        self.bind = rest
        self.reach = {}

    def frame(self, take, f):
        p, limbs, face, heels, grip, spin = take.sample(f)
        x, h, z, yaw, ribs, pitch, bank = p
        idle = take.name == "idle_combat"
        rise = 8 if take.layer == "base" else 6 if take.layer == "swing" else 3.1 if take.spin else min(take.beat-1,4)
        recover = 8 if idle else 10 if take.layer == "base" else 6
        motion = ease(min(f/rise,(take.end-f)/recover))
        energy = motion
        sway = 1-energy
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
        offset = vcm(x + 3*sway, h + 24 + (100*hips.y - 135)*sway, z + (100*hips.z + 9)*sway)
        pelvis = swivel @ Y(yaw + 23*sway) @ X(7*sway) @ Z((bank + 4*sway) * 0.17)
        put("hips", pelvis, offset)
        for i, amount in enumerate([0.21, 0.46, 0.76, 1], 1):
            put(
                "spine_0" + str(i),
                swivel @ Y(yaw + (ribs - yaw) * amount) @ X(pitch * amount) @ Z(bank * (0.17 + 0.83 * amount)),
            )
        look, nod, tilt, mouth = face
        head = swivel @ Y(look) @ X(nod + 2 + 0.12 * (pitch - 15)) @ Z(tilt)
        if take.name in chin:
            swivel_chin, dip, tilt_chin = curve(f, chin[take.name])
            head = Y(swivel_chin) @ head @ X(dip) @ Z(tilt_chin)
        if take.spin:
            head = head.slerp(self.deform["spine_04"], ease((f-9)/4) * ease((19-f)/3) * .46)
        if take.arc and take.hands:
            follow = ease((pitch - 32) / 19) * 0.38
            if take.name in ("attack_mh_3","attack_oh_3"):
                follow = 0
            elif take.name == "heroic_strike":
                follow *= ease((f - take.beat) / 2)
            head = head.slerp(self.deform["spine_04"], follow)
        put("neck", self.deform["spine_04"].slerp(head, 0.48))
        put("head", head)
        turn("jaw", X(mouth + 1))
        fade = min(1, f / 3, (take.end - f) / 5)
        for i in range(1, 5):
            back = take.sample(f - i * 1.25)
            drag = bound((back[0][4] + back[5] - ribs - spin) * 0.145, -17, 17) * fade
            wave = bound((pitch - back[0][5]) * 0.24 + (h - back[0][1]) * 0.14, -7, 8) * fade
            braid = Z([-8, -7, -4, 3][i - 1] + drag * 0.68) @ X([16, 6, -5, -3][i - 1] + wave) @ Y(drag * 0.44)
            if i == 1 and take.name in hair:
                lift, sweep = curve(f, hair[take.name])
                braid = Z(sweep) @ X(lift) @ braid
            turn("braid_0" + str(i), braid)
            if i <= 3:
                lag = take.sample(f - (0.8 + i * 1.37))
                px, py, pz, pelvis_lag, chest_lag, fold, roll = lag[0]
                twist = (pelvis_lag - yaw)*0.57 + (chest_lag - ribs)*0.26 + (lag[5] - spin)*0.46
                drag = bound(twist, -42, 42)*fade
                drift = bound((px - x)*0.58 + (roll - bank)*0.27, -23, 23)*fade
                lift = (py - h)*0.38 + (z - pz)*0.29 + (pitch - fold)*0.18
                flare = bound(lift + abs(drag)*0.42, -6, 32)*fade
                edge = (0.47, 0.35, 0.24)[i - 1]
                sweep = drift + roll*0.25
                if take.hands and not take.spin:
                    direction = 1 if take.sample(take.beat + 2)[0][4] > 0 else -1
                    beat = f - take.beat - (i-2)*.48
                    throw, float_up = curve(beat, [
                        (-8,0,0),(-4.5,.5,3),(-2,-.32,4),(-.15,-1,5),
                        (1.1,-.31,10),(3.35,1,4),(5.8,-.69,3),(8.7,0,0)])
                    edge = (.6,.26,.14)[i-1]
                    sweep = 48*direction*throw + .23*drift
                    drag = .2*drag - 33*direction*throw
                    flare = .38*flare + float_up
                    if take.name == "execute":
                        flare += curve(beat, [(-2,0),(.1,9),(2.4,4),(5.6,35),(8.6,27),(11,12),(14,0)])[0]
                    elif direction > 0:
                        flare += curve(beat, [(-2,0),(.1,9),(2.4,3),(5.1,24),(7.2,13),(9.5,0)])[0]
                    elif take.name == "attack_oh_2":
                        flare += curve(beat, [(1,0),(3.2,4),(5,0)])[0]
                turn("tabard_0" + str(i), Y(drag*edge) @ Z(sweep*edge) @ X((5 + flare)*edge))
        for j, (sg, side) in enumerate([(1, "_l"), (-1, "_r")]):
            thigh, shin, ankle, toes = [k + side for k in ["thigh", "shin", "foot", "toes"]]
            plant, foot_q, flat, fy, roll = foot(take, f, sg, heels[j], self.dirs[ankle])
            pole = Y(spin + (0.66 * yaw + 0.34 * (fy-spin)) * energy) @ V((sg * (0.15 + 0.24*energy), 0, 1))
            u, v, a, b = solve(thigh, shin, plant, pole, False)

            def leg(vec, goal, ratio):
                y = Y(spin + (yaw * (1 - ratio) + (fy-spin) * ratio)*energy)
                return align(y @ vec, goal) @ y

            thigh_q = leg(u, a, 0.32)
            shin_q = leg(v, b, 0.65)
            put(thigh, thigh_q)
            put(shin, shin_q)
            turn("thigh_twist" + side, Q(u, radians(((fy - spin - yaw) * 0.16 + sg * roll * 0.12)*energy)))
            turn("shin_twist" + side, Q(v, radians(((fy - spin - yaw) * 0.23 - sg * roll * 0.16)*energy)))
            put(ankle, foot_q)
            put(toes, flat)
            for k in range(1, 4):
                turn("toe_0" + str(k) + side, Y((k - 2) * roll * 0.07) @ X(roll * 0.04 * (k - 2)))

            wx, wy, wz, az, el, cant = limbs[j]
            brace = take.name.startswith("attack_") or take.name in ("bloodthirst","heroic_strike","execute")
            tucked = brace and side[1] not in take.hands
            if tucked:
                wx = sg*(61 + abs(ribs)*.13) + x*.48 + wx*.09
                wy = h + 36 + (wy-104)*.37
                wz = z + 33 - sg*ribs*.64 + wz*.22
                az = 55*sg + ribs*.36
                el = 26 + (el+12)*.32
                cant = 24*sg + cant*.12
                if take.name == "bloodthirst":
                    clear = curve(f-take.beat,[(-1,0),(1,0.8),(3,1),(5,0.75),(7,0)])[0]
                    wy -= clear*27
                    wx += clear*11
                    el -= clear*27
                    az += clear*17
                if take.name in ("attack_oh","attack_oh_2"):
                    avoid = curve(f-take.beat,[(-3,0),(0,.6),(2,1),(5,1),(9,0)])[0]
                    el -= avoid*31
                    az -= avoid*41
                    wy -= avoid*13
                    wx -= avoid*12
            load = grip[j]
            lift = bound(6 + (wy - 154) * 0.16, 1, 23)
            reach = bound((wz - 44) * 0.19, 0, 18)
            sip = (
                curve(f, [(0, 0), (4, 0), (7, 1), (14, 1), (19, 0), (28, 0)])[0]
                if take.name == "potion" and sg == -1
                else 0
            )
            lift -= self.sip_lower*sip
            reach -= self.sip_retract*sip
            clav = "clavicle" + side
            turn(clav, Z(lift * sg) @ Y(-sg * (4 + reach)))
            turn("pauldron" + side, Z(sg * (lift * 0.45 + reach * 0.2)) @ X((wy - 140) * -0.085))
            upper, lower, hand = [k + side for k in ["upper_arm", "forearm", "hand"]]
            pole = swivel @ Y(ribs * 0.5) @ V((sg * 0.91, -0.78, -1.13))
            if tucked:
                pole = Y(ribs * .21) @ V((sg*.35,-.55,-1.2))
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
            if sip:
                lips = self.point["head"] + head @ (V((0, 2.460, 0.40319)) - self.origins["head"])
                pole = pole.lerp(V(self.sip_pole), sip)
            wrist = swivel @ vcm(wx*1.07, wy+25, wz)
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
            delay = Q()
            if side[1] in take.hands:
                previous = take.sample(f-1.2)
                heading, elevation = previous[1][j][3:5]
                drag = ease(abs(f-take.beat)) * motion
                pitch_lag = bound((el - elevation)*0.29, -6, 6)
                yaw_lag = bound((heading - az + previous[5] - spin)*0.24, -7, 7)
                delay = Y(yaw_lag*drag) @ X(pitch_lag*drag)
            turn("weapon" + side, delay @ X(-load * 3) @ Y(load * 6 * sg))
            for k, digit in enumerate(["index", "middle", "ring"]):
                pressure = 0.85 + load * (1 + 0.14 * (k - 1))
                for i, angle in enumerate([69, 71, 45], 1):
                    turn(f"{digit}_0{i}" + side, Q((0, 0.28, 0.96), radians(-sg * angle * pressure)))
            for i, angle in enumerate([-19, 4, 8], 1):
                pressure = 0.85 + load * 0.78
                turn("thumb_0" + str(i) + side, Z(-sg * pressure * [17, 1, -12][i - 1]) @ X(angle * pressure))
        assert set(self.tracks) == set(self.parents)
        if f <= 0 or f >= take.end:
            return hips.copy(), {k:v.copy() for k,v in guard.items()}
        if energy<1:
            for name,q in self.tracks.items():
                if not name.startswith(("thigh","shin","toe","foot","hips")):
                    self.tracks[name] = guard[name].slerp(q,energy)
        return self.point["hips"], self.tracks
