from math import atan2, degrees, radians, sin, sqrt, tau

from mathutils import Quaternion as Q, Vector as V

from flights import dash, idle, jump, settle
from steps import X, Y, Z, arc, gait_pose, resting_hand, sides


def sample(rig,take,p):
    role = take.role
    if take.gait:
        return gait_pose(rig,take,p)
    if role=="prepull_idle":
        return idle(rig,p)
    if role in ("jump","jump_stand"):
        return jump(rig,p,role=="jump_stand")
    if role in ("arrive","land"):
        return settle(rig,p,role=="land")
    return dash(rig,p,role=="intercept")


def align(a,b,q):
    return (q @ a).rotation_difference(b) @ q


def bend(origin,target,upper,lower,normal):
    aim = target-origin
    a, b = upper.length, lower.length
    d = max(abs(a-b)+.012,min(aim.length,a+b-.001))
    axis = aim.normalized()
    plane = (normal-axis*axis.dot(normal)).normalized()
    x = .5*(d+(a*a-b*b)/d)
    apex = axis*x + plane*sqrt(max(0,a*a-x*x))
    return apex, axis*d-apex


def twist(elbow,wrist,axis,sign):
    diff = wrist @ elbow.inverted()
    if diff.w<0:
        diff.negate()
    angle = degrees(2*atan2(V((diff.x,diff.y,diff.z)).dot(axis.normalized()),diff.w))
    if angle*sign>90:
        angle -= sign*360
    return max(-175,min(175,angle))


class Actor:
    def __init__(self,rig):
        self.rig = rig
        self.max_sink = 0
        self.lowest = float("inf")
        self.narrowest = 8.
        self.closest = 8.

    def delta(self,child):
        return self.rig.origin[child]-self.rig.origin[self.rig.parent[child]]

    def start(self,name):
        parent = self.rig.parent[name]
        return self.position[parent]+self.deform[parent] @ self.delta(name)

    def put(self,name,rotation,point=None):
        rig = self.rig
        parent = rig.parent[name]
        self.position[name] = self.start(name) if point is None else point
        self.deform[name] = rotation.normalized()
        local = self.deform[name] @ rig.base[name]
        if parent:
            local = (self.deform[parent] @ rig.base[parent]).inverted() @ local
        self.keys[name] = local.normalized()

    def move(self,name,delta):
        rig = self.rig
        self.put(name,self.deform[rig.parent[name]] @ delta @ rig.relative[name])

    def aim(self,name,target):
        self.put(name,self.rig.deform[name].slerp(target,self.strength))

    def leg(self,sign,side,foot,pos):
        rig = self.rig
        thigh,shin,ankle,toes = [n+side for n in ("thigh","shin","foot","toes")]
        u,v = self.delta(shin),self.delta(ankle)
        reference = (rig.point[shin]-rig.point[thigh]).normalized()
        axis = (rig.point[ankle]-rig.point[thigh]).normalized()
        reference = (reference-axis*axis.dot(reference)).normalized()
        roll = foot.roll
        yaw = foot.yaw*.57 + self.yaw*.43
        plane = Y(yaw) @ V((sign*.28,0,1))
        knee,lower = bend(self.start(thigh),pos,u,v,reference.lerp(plane,self.strength))
        for joint,vec,target,ratio in [(thigh,u,knee,.32),(shin,v,lower,.73)]:
            q = Y(self.yaw*(1-ratio)+foot.yaw*ratio)
            hint = rig.deform[joint].slerp(q,self.strength)
            self.put(joint,align(vec,target,hint))
        self.put(ankle,foot.foot)
        self.put(toes,foot.toes)
        self.move("thigh_twist"+side,Q(u,radians(self.strength*(.17*(foot.yaw-self.yaw)+sign*roll*.092))))
        self.move("shin_twist"+side,Q(v,radians(self.strength*(.21*(foot.yaw-self.yaw)-sign*roll*.11))))
        assert (self.position[toes]-foot.ball).length<.00003,(self.take.role,side,self.position[toes],foot.ball)
        for k in range(1,4):
            self.move(f"toe_0{k}"+side,X((k-2)*roll*.05) @ Y(sign*.048*roll))

    def arm(self,sign,side,pose):
        rig = self.rig
        reach,drop,advance,angle,pitch,cant = (
            base+(target-base)*self.strength for base,target in zip(resting_hand(sign),pose)
        )
        if sign>0:
            angle -= 35
            cant += 25
            reach += .046
        clav,upper,lower,hand,weapon = [k+side for k in ("clavicle","upper_arm","forearm","hand","weapon")]
        lift = 2+21*(drop+.76)
        self.put(clav,self.deform["spine_04"] @ Z(sign*lift) @ Y(-sign*(3+16*advance)))
        self.put("pauldron"+side,self.deform[clav] @ Z(sign*lift*.56) @ X(-12*advance))
        shoulder = self.start(upper)
        target = shoulder+rig.arm*V((0,drop,advance))
        target.x = .72*self.position["hips"].x+.28*shoulder.x+sign*reach*rig.arm
        pole = V((sign*.28,-.42,-1.18))
        u,v = self.delta(lower),self.delta(hand)
        a,b = bend(shoulder,target,u,v,pole)
        hint = Y(sign*29)
        shoulder_q = align(u,a,hint)
        elbow_q = align(v,b,hint)
        palm = Y(sign*angle) @ X(-pitch) @ Z(sign*cant) @ X(16.260205)
        direction = palm @ self.delta(weapon)
        bend_angle = degrees(direction.angle(b))
        if bend_angle>30:
            palm = Q().slerp(direction.rotation_difference(b),1-30/bend_angle) @ palm
        wind = twist(elbow_q,palm,b,sign)
        self.put(upper,Q(a,radians(wind*.14)) @ shoulder_q)
        self.put("upper_arm_twist"+side,Q(a,radians(wind*.30)) @ shoulder_q)
        self.put(lower,Q(b,radians(wind*.48)) @ elbow_q)
        self.put("forearm_twist"+side,Q(b,radians(wind*.78)) @ elbow_q)
        self.put(hand,palm)
        self.move(weapon,Q())
        self.lowest = min(self.lowest,(self.position[weapon]+self.deform[weapon] @ V((0,.28,.96))*.871).y)
        for finger in ("index","middle","ring","thumb"):
            for i in range(1,4):
                self.move(f"{finger}_0{i}"+side,Z(-sign*self.pressure*(3 if finger=="thumb" else 9)))

    def frame(self,take,t):
        rig = self.rig
        pose = sample(rig,take,t)
        self.take = take
        self.position,self.deform,self.keys = {},{},{}
        k = self.strength = pose.strength
        if not k:
            return rig.point["hips"], rig.local
        self.pressure = pose.breath*k
        x,h,z,self.yaw,self.chest,pitch,bank = pose.body
        hinge = .36 if take.gait else .21
        self.put("root",Q(),V())
        hip_q = rig.deform["hips"].slerp(Y(self.yaw) @ X(hinge*pitch) @ Z(.24*bank),k)
        hips = rig.point["hips"].lerp(V((x*rig.leg,.148+h*rig.leg,z*rig.leg)),k)
        requested = hips.y
        feet = []
        for (sign,side),foot in zip(sides,pose.feet):
            ankle = foot.ball - foot.foot @ self.delta("toes"+side)
            feet.append(ankle)
            hip = hip_q @ self.delta("thigh"+side)
            distance = ankle-hips-hip
            clearance = (rig.leg-.015)**2-distance.x**2-distance.z**2
            assert clearance>0,(take.role,t,distance)
            max_y = ankle.y-hip.y+sqrt(clearance)
            ease = .046
            slack = max_y-hips.y
            if slack < ease:
                hips.y -= max(0.,-slack)+max(0.,ease-abs(slack))**2/(4*ease)
        self.max_sink = max(self.max_sink,requested-hips.y)
        self.put("hips",hip_q,hips)
        for index,part in enumerate((.25,.50,.79,1),1):
            self.aim("spine_0"+str(index),Y(self.yaw+part*(self.chest-self.yaw)) @ X(pitch*(hinge+(1-hinge)*part)) @ Z(bank*(.24+.76*part)))
        look,nod,tilt = pose.head
        head = Y(look) @ X(nod) @ Z(tilt)
        self.aim("neck",(Y(self.chest) @ X(pitch) @ Z(bank)).slerp(head,.56))
        self.aim("head",head)
        self.move("jaw",X(k*(.75+13*pose.breath)))
        for i in range(1,5):
            lag = i*.027/take.duration
            phase = (t-lag)%1 if take.loop else max(0,t-lag)
            if take.role=="land" and t<lag:
                old = jump(rig,1+(t-lag)*take.duration/.8).body
            else:
                old = sample(rig,take,phase).body
            drag = max(-18,min(18,(old[4]-self.chest)*.24))
            snap = max(-11,min(11,(old[1]-h)*57+.18*(pitch-old[5])))
            wave = sin(tau*phase-.62)*pose.fabric if take.gait else 0
            self.move(f"braid_0{i}",X(k*(pose.fabric*(6-i)+snap*.48)) @ Z(k*(drag*.74+bank*.18+4*wave)) @ Y(.35*k*drag))
            if i<=3:
                if take.role in ("jump","jump_stand","land"):
                    f = (48 if take.role == "land" else 0) + 60*t*take.duration - (i-1)*2.3
                    flare, curl = arc(f,[
                        (0,2,1),(7,-8,6),(15,-4,10),(22,9,-1),(31,32,-15),
                        (39,49,-11),(45,44,2),(49,33,10),(53,4,5),(59,-5,-4),(62,0,0)])
                    edge = k * (.43,.37,.32)[i-1]
                    cloth = X(flare*edge) @ Z((curl-drag)*edge) @ Y(1.2*drag*edge)
                elif take.gait:
                    beat = tau*(t-i*.056/take.duration)
                    flow = .77 if take.dz or take.turn else 1
                    billow = -1+5*pose.fabric+6*sin(2*beat-.75)
                    sweep = 15*sin(beat-.88)+3*sin(2*beat)
                    cloth = X(k*(billow-.55*snap)) @ Z(k*(flow*sweep-.65*drag-.33*bank)) @ Y(k*6*sin(beat+.7))
                else:
                    cloth = X(k*(-4-.6*snap+6*pose.fabric)) @ Z(k*(-.65*drag-.33*bank))
                self.move(f"tabard_0{i}",cloth)
        for (sign,side),foot,target,arm in zip(sides,pose.feet,feet,pose.hands):
            self.leg(sign,side,foot,target)
            self.arm(sign,side,arm)
        self.narrowest = min(self.narrowest,(feet[0]-feet[1]).length)
        self.closest = min(self.closest,(self.position["shin_l"]-self.position["shin_r"]).length)
        assert set(self.keys)==set(rig.names)
        return self.position["hips"], self.keys
