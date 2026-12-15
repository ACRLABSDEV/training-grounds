from dataclasses import dataclass, replace
from math import cos, pi, radians, sin, sqrt, tau

from mathutils import Quaternion as Q, Vector as V

from library import fps


scale = 2.32 / 4.5
metres_per_yard = .9144
gravity = 18.75 * metres_per_yard
sides = ((1, "_l"), (-1, "_r"))


def X(a):
    return Q((1,0,0), radians(a))


def Y(a):
    return Q((0,1,0), radians(a))


def Z(a):
    return Q((0,0,1), radians(a))


def clamp(x):
    return max(0., min(1., x))


def smooth(x):
    t = clamp(x)
    return t*t*(3-2*t)


def ramp(t,a,b):
    return smooth((t-a)/(b-a))


def quintic(t):
    return t**3*(10+t*(-15+6*t))


def arc(t, keys):
    if t <= keys[0][0]:
        return keys[0][1:]
    if t >= keys[-1][0]:
        return keys[-1][1:]
    i = next(j for j, row in enumerate(keys) if row[0] > t)-1
    a, b = keys[i:i+2]
    d = b[0]-a[0]
    s = (t-a[0])/d
    def slope(n, k):
        if n in [0, len(keys)-1]:
            return 0.
        p, q, r = keys[n-1:n+2]
        x = (q[k]-p[k])/(q[0]-p[0])
        y = (r[k]-q[k])/(r[0]-q[0])
        return 2*x*y/(x+y) if x*y>0 else 0.
    return tuple(a[k]+(b[k]-a[k])*smooth(s)+d*s*(1-s)*((1-s)*slope(i,k)-s*slope(i+1,k)) for k in range(1,len(a)))


@dataclass
class Foot:
    ball: V
    foot: Q
    toes: Q
    yaw: float
    roll: float


@dataclass
class Pose:
    body: tuple
    head: tuple
    hands: list
    feet: list
    strength: float = 1.
    fabric: float = 0.
    breath: float = 0.


@dataclass
class Take:
    role: str
    frames: int
    loop: bool = False
    dx: float = 0.
    dz: float = 0.
    speed: float = 0.
    turn: float = 0.
    stance: float = 0.
    turnover: float = 0.

    @property
    def duration(self):
        return self.frames/fps

    @property
    def gait(self):
        return bool(self.speed or self.turn)

    def metadata(self):
        t = self.duration
        marks = {"foot_l":[], "foot_r":[]}
        windows = {"foot_l":[], "foot_r":[]}
        role = self.role
        meta = dict(role=role, length=t, duration=t, fps=fps, loop=self.loop,
                    rootMotion=[0,0,0], layer="full", markers=marks, plantWindows=windows,
                    metersPerSecond=self.speed, radiansPerSecond=abs(self.turn))
        if self.gait:
            meta.update(direction=[self.dx,0,self.dz], strideMeters=self.speed*t,
                        yawPerSecond=self.turn, stanceFraction=self.stance)
            for sign, side in sides:
                phase = 0 if sign == 1 else .5
                k = "foot"+side
                marks[k] = [phase*t]
                windows[k].append([phase*t, min(1,phase+self.stance)*t])
                if phase+self.stance>1:
                    windows[k].insert(0, [0,(phase+self.stance-1)*t])
        elif role == "prepull_idle":
            windows.update(foot_l=[[0,t]], foot_r=[[0,t]])
        elif role in ("charge","intercept"):
            marks.update(launch=0.,travel=.1,arrive=.35,end=t,foot_r=[0.],foot_l=[28/fps])
            windows.update(foot_r=[[0,2/fps]], foot_l=[[28/fps,t]])
            meta.update(stretchWindow=[.1,.35], metersPerSecond=21*scale, direction=[0,0,1])
        elif role in ("jump","jump_stand"):
            marks.update(launch=0.,apex=t/2,land=t,end=t)
        else:
            marks.update(foot_l=[0.],foot_r=[6/fps],end=t)
            windows.update(foot_l=[[0,t]], foot_r=[[6/fps,t]])
        return meta


def library(rig):
    factor = sqrt(rig.leg / 1.42369)
    def frames(n):
        return round(n*.5*factor)*2
    yield Take("prepull_idle",384,True)
    for x, z, fast, slow in [
        (0,1,"run","walk"), (1,1,"run_l","walk_l"), (-1,1,"run_r","walk_r"),
        (1,0,"strafe_l","walk_strafe_l"), (-1,0,"strafe_r","walk_strafe_r"),
        (0,-1,"backpedal","walk_back"), (1,-1,"backpedal_l","walk_back_l"), (-1,-1,"backpedal_r","walk_back_r"),
    ]:
        length = sqrt(x*x+z*z)
        count = 48 if z>0 and not x else 42 if z>0 else 34 if z==0 else 40
        speed = 4.5 if z<0 else 7
        duty = .31 if z>0 else .34 if z==0 else .418
        yield Take(fast,frames(count),True,x/length,z/length,speed*scale,0,duty)
        yield Take(slow,frames(58 if z>0 else 52),True,x/length,z/length,2.5*scale,0,.59)
    for sign, side in sides:
        yield Take("turn"+side,frames(34),True,turn=pi*sign,stance=.54)
    for name, n in [("jump",48),("jump_stand",48),("land",14),("arrive",16),("charge",30),("intercept",30)]:
        yield Take(name,n)


def cadence(role):
    if role=="run":
        return 40,11,.067
    if role.startswith("run"):
        return 40,10,.065
    if role.startswith("strafe"):
        return 36,9,.064
    if role.startswith("backpedal"):
        return 36,13,.076
    if role.startswith("walk_strafe"):
        return 38,20,.045
    if role.startswith("walk_back"):
        return 48,26,.045
    if role.startswith("walk"):
        return 50,27,.050
    raise KeyError(role)


def full_stride(take):
    if not take.speed:
        return take
    frames,plant,turnover = cadence(take.role)
    return replace(take, frames=frames, stance=plant/frames, turnover=turnover,
                   speed=take.speed*metres_per_yard/scale)


def stride_offset(phase,stance,turnover):
    if phase<=stance:
        return .5*stance-phase
    departure = phase-stance
    approach = 1-phase
    u = min(departure,approach)/turnover
    if u<1:
        edge = .5*stance + turnover*(u-u**3+.5*u**4)
        return -edge if departure<approach else edge
    transfer = (departure-turnover)/(1-stance-2*turnover)
    return (stance+turnover)*(quintic(transfer)-.5)


def hip_height(take,phase):
    elapsed = (phase%.5)*take.duration
    planted = .5*take.stance*take.duration
    airborne = .25*take.duration-planted
    slope = gravity*planted*airborne
    curvature = -gravity*planted*planted
    compression = (5*slope-curvature)/8
    peak = gravity*airborne**2/2
    middle = (peak+compression)/2
    if elapsed>2*planted:
        dt = elapsed-2*planted-airborne
        return middle-gravity*dt*dt/2
    q = elapsed/planted-1
    return q*q*((3*slope-curvature)/4+q*q*(curvature-slope)/8)-middle


def dash_timing(meta,frames):
    ratio = scale/metres_per_yard
    def clock(f):
        distance = min(f,30-f)
        mapped = distance*ratio if distance<2 else distance-2*(1-ratio)*(1-quintic(clamp((distance-2)/6)))
        return (mapped if f<=15 else 30-mapped)/fps
    times = [clock(f*fps/meta["fps"]) for f in range(frames+1)]
    contact = clock(28)
    playback = dict(meta, metersPerSecond=21*metres_per_yard,
                    markers=dict(meta["markers"],foot_l=[contact]),
                    plantWindows=dict(foot_l=[[contact,meta["length"]]],foot_r=[[0,clock(2)]]))
    return times,playback


def foot(rig, sign, side, ankle, yaw, roll, toe_roll):
    pivot = rig.origin["toes"+side] - rig.origin["foot"+side]
    flat = Y(yaw)
    axis = Y(sign*11.4)
    q = flat @ axis @ X(roll) @ axis.inverted()
    toes = flat @ axis @ X(toe_roll) @ axis.inverted()
    return Foot(ankle + flat @ pivot, q, toes, yaw, roll)


def gait_foot(rig,take,phase,sign,side):
    L = rig.leg
    p = (phase + (0 if sign>0 else .5)) % 1.
    run = take.dz>0
    back = take.dz<0
    walk = take.role.startswith("walk")
    turn = bool(take.turn)
    slide = not (run or back or turn)
    d = take.stance
    u = clamp((p-d)/(1-d))
    travel = .50*d - p + quintic(u)
    offset = travel*take.duration
    sweep = sin(pi*u)**2
    if turn:
        yaw = take.turn*offset*180/pi
        pivot = Y(yaw) @ V((sign*(.23+.062*sweep)*L, .148+.153*L*sweep, -.114+sign*.071*L+.092*sweep))
        roll = 19*ramp(p,.3,d)*(1-ramp(u,.18,.85))
        return foot(rig,sign,side,pivot,yaw-2*sign,roll,11*sweep)
    lean = take.dx * (58 if slide else -42 if back else 53)
    stagger = -.02 if run else -.09 if back else -.048
    split = .19 if slide else .123 if run else .195
    lateral = .039 if slide else .032 if run else .057
    pos = Y(lean) @ V((sign*(L*split+.035+lateral*L*sweep),0,0))
    pos += V((take.dx*take.speed*offset, .148, take.dz*take.speed*offset+stagger-.110))
    yaw = lean + sign*(-8.5+6*sweep)
    loading = (1-ramp(p,0,.11)) if back else ramp(p,d*.39,d)
    if walk:
        lift = .089
        loading *= 20
        angles = [(0,0,0),(.2,9,7),(.65,-2,2),(1,0,0)]
    elif run:
        lift = .286 if not take.dx else .252
        loading *= 32
        angles = [(0,0,0),(.17,30,32),(.31,37,46),(.58,16,21),(.82,-9,-7),(1,0,0)]
    elif back:
        lift = .205
        loading *= 21
        angles = [(0,0,0),(.20,-12,-9),(.56,12,15),(.79,19,16),(1,0,0)]
    else:
        lift = .21
        loading *= 21
        angles = [(0,0,0),(.24,19,23),(.51,14,20),(.79,-5,-3),(1,0,0)]
    roll, toe = arc(u, angles)
    lift_curve = arc(u,[(0,0),(.18,.39),(.41,1),(.69,.83),(.90,.21),(1,0)])[0]
    pos.y += L*lift*lift_curve
    roll += loading + (0 if not back else (20 if walk else 21)*ramp(u,.6,1))
    if not back:
        roll -= loading*ramp(u,.23,.73)
    result = foot(rig, sign, side, pos, yaw, roll, toe)
    if take.turnover:
        axis = V((take.dx,0,take.dz))*take.speed*take.duration
        result.ball += axis*(stride_offset(p,d,take.turnover)-travel)
        if back and not walk:
            f = (p-d)*take.frames
            result.ball.y += .035*ramp(f,0,2)*ramp(f,7,2)
        elif not walk:
            f = (1-p)*take.frames
            amount = .044 if slide else .024 if take.dx else .073
            result.ball.y += amount*ramp(f,0,3)*ramp(f,9,3)
    return result


def resting_hand(sign):
    return (.412,-.698+.021*sign,.057+.054*sign,165-3*sign,-42-4*sign,-11)


def gait_pose(rig,take,phase):
    run = take.dz>0
    back = take.dz<0
    turn = bool(take.turn)
    walk = take.role.startswith("walk")
    slide = not (run or back or turn)
    theta = tau*phase
    stride = cos(theta+.26)
    strike = cos(theta*2-tau*take.stance)
    weight = cos(theta - (1.64 if walk else .87))
    side = take.dx
    yaw = 57*side if slide else -37*side if back else 49*side
    hip_turn = 11 if run else -12 if back else 9
    twist = -19 if back else 9 if walk else 21 if run else 11
    center = .877 if walk else .862 if run else .849 if back else .837
    bank = -(6 if back else 4)*weight - side*(10 if not walk else 5.5)
    pitch = 26 if walk else 37 if run else 19 if back else 29
    heading = yaw*.42 + stride*twist
    x = (.056 if walk or back else .034)*weight - .018*side
    z = (-.116 if back else -.056) + .016*sin(theta*2-.5)
    if turn:
        yaw = 14*take.turn/pi
        heading = yaw*1.81+stride*15
        bank = -6*weight-yaw*.33
        pitch = 27
        x = .10*weight
        z -= .06
        center = .866
    height = center + hip_height(take,phase)/rig.leg if take.turnover and not walk else center - .026*strike
    body = (x, height, z, yaw-hip_turn*stride, heading,
            pitch+(6.5 if run and not walk else 4 if back else 2)*sin(theta*2-.23),bank)
    head = (yaw*(.16 if not turn else 2.9)+3.4*stride, 1+2.7*strike, bank*.24)
    if run and not walk:
        head = (yaw*.16+6*stride, 2+5*sin(theta*2-.76), bank*.48)
    hands,feet = [],[]
    for sign, suffix in sides:
        feet.append(gait_foot(rig,take,phase,sign,suffix))
        drive = -sign*cos(theta-.06)*(-1 if back else 1)
        delay = -sign*cos(theta-.52)*(-1 if back else 1)
        leading = sign*side
        if turn:
            lead = sign*take.turn/pi
            hands.append((.542+.019*drive-.05*lead,-.645+.069*drive+.066*lead,
                          .024+.166*drive+.159*lead,155-5*lead,-42-6*delay-4*lead,-11))
        elif slide:
            hands.append((.522+.014*drive-.078*leading,-.584+.062*drive+.053*leading,
                          .12+.104*drive+.469*leading,155-5*leading,-46-4*delay-8*leading,-12))
        elif walk:
            hands.append((.508+.018*drive+.133*abs(side),-.69+.049*drive+.065*abs(side),-.018+.166*drive+.33*leading*(-1 if back else 1),
                          155-4*drive,-40-7*delay,-10))
        elif back:
            hands.append((.51+.025*drive+.113*abs(side)-.065*leading, -.643+.106*drive+.029*strike+.133*abs(side),
                          .101+.237*drive-.50*leading,154-7*drive+17*leading,-41-6*delay+7*leading,-9))
        else:
            pump = 1-abs(side)
            outside = (.045 if sign>0 else .031)*ramp(drive,0,.53)
            drop = -.668+.114*drive+.026*strike+.198*abs(side)+.036*leading
            drop += pump*(.105*drive**2+.067*drive)
            hands.append((.46+.032*drive+outside+.176*abs(side)+.042*leading,drop,
                          -.102+(.114+.382*pump)*drive+.52*leading,164-11*drive-25*max(0,leading),-39-10*delay+2*sign-6*leading,-11))
    wind = .41 if walk else 1 if run else -.37 if back else .64
    return Pose(body,head,hands,feet,1.,wind,.095*strike)
