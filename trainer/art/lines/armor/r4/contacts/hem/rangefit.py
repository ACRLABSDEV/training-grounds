from solve import *
def report(bones,weights,bias=.47):
    xi=np.arange(-.4,.401,.05)
    yi=np.arange(.35,1.201,.05)
    x,y=np.meshgrid(xi,yi)
    points=np.stack((x.ravel(),y.ravel(),0*x.ravel()),axis=1)
    frames=np.unique(np.r_[np.arange(16),crit[::2],np.where(np.char.startswith(labels,"whirlwind"))[0],np.where(np.char.startswith(labels,"attack_mh"))[0]])
    h=np.clip((1.245-points[:,1])/.8225,0,1)
    t=h*(1-bias)+smooth(h)*bias
    B=sum(w*rig(b)[frames] for w,b in zip(weights,bones))+(1-sum(weights))*rig("hips")[frames]
    base=points+t[None,:,None]*(points@B[:,:,:3].transpose(0,2,1)+B[:,None,:,3]-points)
    slope=(1-t)[None,:,None]*np.array([0,0,1])+B[:,None,:,2]*t[None,:,None]
    front=np.full(len(points),-.98)
    for dz in [.2,.1,.05,.025,.0125,.00625]:
        q=base+(front+dz)[None,:,None]*slope
        inside=np.any(gap(q,frames)<.024,axis=0)
        front[~inside]+=dz
        if dz==.2:
            for k in range(3):
                q=base+(front+dz)[None,:,None]*slope
                inside=np.any(gap(q,frames)<.024,axis=0)
                front[~inside]+=dz
    print(bones,weights,bias)
    print("    ",np.rint(xi*100).astype(int))
    for y,row in zip(yi,front.reshape(len(yi),len(xi))):print(f"{y:.2f}",np.rint(-row*100).astype(int))

if __name__=="__main__":
    report(["spine_02","foot_r","tabard_02"],[.36,.3,.055],.79)
    report(["spine_02","shin_r","tabard_02"],[.4,.3,.055],.6)
    report(["shin_r","shin_l","tabard_02"],[.43,.21,.055],.54)
    report(["spine_02","thigh_twist_r","tabard_02"],[.64,.24,.055],.64)

