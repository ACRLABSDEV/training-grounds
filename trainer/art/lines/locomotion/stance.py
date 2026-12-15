import numpy as np


def unit(q):
    return q / np.linalg.norm(q,axis=-1,keepdims=True)


def rotate(q,x):
    v = q[...,:3]
    return x+2*np.cross(v, np.cross(v,x)+q[...,3:]*x)


def pin(rig,meta,keys):
    if meta["role"] in ("jump","prepull_idle"):
        return
    fps = meta["fps"]
    offsets = {node["name"]:np.asarray(node.get("translation",[0,0,0])) for node in rig.source.nodes[:74]}
    u = np.arange(1,10)/10
    blend = np.stack([1-3*u*u+2*u**3, u*(1-u)**2, 3*u*u-2*u**3, u*u*(u-1)],axis=1)
    dt = u[None,:,None]/fps
    shift = dt*np.asarray(meta.get("direction",[0,0,0]))*meta["metersPerSecond"]
    angle = meta.get("yawPerSecond",0)*dt[...,0]*.5
    yaw = np.stack((angle*0,np.sin(angle),angle*0,np.cos(angle)),axis=-1)
    for side in ["_l","_r"]:
        frames = np.arange(len(keys["hips"])-1)
        mask = np.zeros(len(frames),dtype=bool)
        for start,end in meta["plantWindows"]["foot"+side]:
            mask |= (frames>=start*fps-.0001)&(frames+1<=end*fps+.0001)
        frames = frames[mask]
        size = len(frames)
        if not size:
            continue

        def endpoints(key):
            raw = keys[key]
            return np.stack([raw[frames,1],raw[frames,2]/fps,raw[frames+1,1],raw[frames+1,0]/fps],axis=1)

        chain = [key+side for key in ["thigh","shin","foot"]]
        angles = np.stack([endpoints(key) for key in chain],axis=1)
        center = blend @ endpoints("translation")
        hips = unit(blend @ endpoints("hips"))
        ball = offsets["toes"+side]
        for key in reversed(chain):
            ball = offsets[key]+rotate(keys[key][frames,1],ball)
        origin = keys["translation"][frames,1]+rotate(keys["hips"][frames,1],ball)

        def residual(correction):
            adjusted = angles.copy()
            adjusted[:,:,[1,3]] += correction.reshape((size,3,2,4))
            q = unit(blend @ adjusted)
            end = offsets["toes"+side]
            for i in (2,1,0):
                end = offsets[chain[i]]+rotate(q[:,i],end)
            world = rotate(yaw,center+rotate(hips,end))+shift
            return (world-origin[:,None,:]).reshape(size,-1)

        change = np.zeros((size,24))
        for _ in range(3 if meta["role"] in ("charge","intercept") else 1):
            error = residual(change)
            delta = 1e-5
            jac = np.stack([(residual(change+delta*e)-error)/delta for e in np.eye(24)],axis=-1)
            adj = jac.transpose(0,2,1)
            solution = np.linalg.solve(adj@jac+np.eye(24)*3e-7,adj@(jac@change[:,:,None]-error[:,:,None]))[:,:,0]
            gain = np.linalg.norm(residual(solution),axis=1)<np.linalg.norm(error,axis=1)
            change[gain]=solution[gain]
        correction = fps*change.reshape((size,3,2,4))
        for i,key in enumerate(chain):
            keys[key][frames,2] += correction[:,i,0]
            keys[key][frames+1,0] += correction[:,i,1]
