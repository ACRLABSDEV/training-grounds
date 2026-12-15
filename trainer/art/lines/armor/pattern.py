from forge import V, blender, clamp


def ease(a,b,x):
    t=clamp((x-a)/(b-a))
    return t*t*(3-2*t)


class Pattern:
    def __init__(self,spec):
        self.bones={b["name"]:b for b in spec["bones"]}
        self.p=spec["proportions"]
        self.starts={name:V(b["head"]) for name,b in self.bones.items()}
        self.ends={name:V(b["tail"]) for name,b in self.bones.items()}
        self.leg_scale=self.p["legLengthScaleFromR3"]
        self.leg_axes={n:(self.ends[n]-self.starts[n]).normalized() for n in ("shin_l","shin_r","thigh_l","thigh_r")}

    def torso(self,v):
        x,y,z=v
        width=self.p["pelvisWidthScaleFromR3"]-.007*ease(1.24,1.455,y)+.045*ease(1.46,1.82,y)
        center=-.065+.105*ease(1.25,1.98,y)
        depth=self.p["trunkDepthScaleFromR3"]
        height=self.p["spineScaleFromR3"]
        return self.starts["hips"]+V((x*width,(y-1.245)*height,(z-center)*depth+(center+.065)*height))

    def leg(self,v):
        suffix="_l" if v.x>=0 else "_r"
        ankle="foot"+suffix
        a=self.starts[ankle]
        foot=a+v-V((.304 if v.x>=0 else -.304,.148,-.071))
        def along(name,k):
            axis=self.leg_axes[name]
            offset=foot-a+(a-self.starts[name])/self.leg_scale
            return self.starts[name]+offset*k+axis*((self.leg_scale-k)*axis.dot(offset))
        shin=along("shin"+suffix,.92)
        thigh=along("thigh"+suffix,.90)
        leg=shin.lerp(thigh,ease(.59,.80,v.y))
        return foot.lerp(leg,ease(.179,.31,v.y)).lerp(self.torso(v),ease(1.016,1.255,v.y))

    def transfer(self,g,slot,start):
        if slot in ("legs","feet"):
            move=self.leg
        elif slot in ("waist","chest","neck","trinket1","trinket2"):
            move=self.torso
        else:return
        for i in range(start,len(g.xyz)):
            p=g.xyz[i]
            g.xyz[i]=blender(move(V((p.x,p.z,-p.y))))
