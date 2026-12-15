from forge import *

MATERIALS = {
    'iron':('272336',.49,.67),'tin':('95a7a6',.37,.63),'brass':('d5872c',.38,.62),
    'oak':('a16534',.68,0),'endgrain':('95542d',.73,0),'oxblood':('803839',.66,0),'hide':('47231c',.62,0),
    'banner':('782737',.82,0),'linen':('f7d39b',.81,0),'canvas':('f4dcac',.83,0),
    'ivory':('f5ddab',.52,.028),'steel':('214759',.395,.71),'coal':('140e13',.68,.16),
    'fire':('ff6312',.34,.16),'lacquer':('913133',.48,.22)
}


def glowing():
    mat = bpy.data.materials.new('Kiln')
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs[0].default_value = (.89,.24,.014,1)
    shader.inputs['Emission Color'].default_value = (1,.105,.006,1)
    shader.inputs['Emission Strength'].default_value = 3.5
    return mat


def study(shell,obj):
    data = obj.data
    for name,(color,r,m) in MATERIALS.items():
        mat = glowing() if name=='fire' else bpy.data.materials.new(name)
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs[0].default_value = [*(float(b/255)**2.2 for b in bytes.fromhex(color)),1]
        shader.inputs['Roughness'].default_value = r
        shader.inputs['Metallic'].default_value = m
        data.materials.append(mat)
    for patch in shell.patches:
        for i in range(patch['first'],patch['stop']):
            key = patch['mat']
            if key=='canvas':
                j = (i-patch['first'])//128
                if 8<=j<=24 or 40<=j:
                    key = 'banner'
            data.polygons[i].material_index = list(MATERIALS).index(key)

from mathutils.bvhtree import BVHTree
import struct
import zlib
import hashlib

SIZE = 4096
MARGIN = 7


def layout(patches):
    def attempt(scale):
        shelves = []
        end = 0
        for patch in sorted(patches,key=lambda p:-p['size'][1]):
            w,h = [max(12,int(x*scale))+MARGIN*2 for x in patch['size']]
            if w>SIZE:
                return False
            for row in shelves:
                if row[1]+w<=SIZE and h<=row[2]:
                    break
            else:
                if end+h>SIZE:
                    return False
                row = [end,0,h]
                shelves.append(row)
                end += h
            patch['rect'] = row[1],row[0],w,h
            row[1] += w
        return True
    a,b = 1,1200
    while a+1<b:
        t = (a+b)//2
        if attempt(t):
            a = t
        else:
            b = t
    assert attempt(a)
    print('Atlas density',a,flush=True)


def coords(shell,obj):
    data = obj.data
    uv = np.empty((len(data.loops),2),'f')
    for patch in shell.patches:
        x,y,w,h = patch['rect']
        u,v = patch['u'],patch['v']
        n = len(u)-1
        if patch['mat']=='canvas':
            u = patch['u'] = np.linspace(0,1,n+1)
            v = patch['v'] = np.linspace(0,1,len(v))
        grid = np.stack(np.meshgrid(u,v),-1)
        pts = np.stack([grid[:-1,:-1],grid[:-1,1:],grid[1:,1:],grid[1:,:-1]],axis=2).reshape(-1,4,2)
        if patch['flip']:
            pts = pts[:,::-1]
        p = pts.reshape(-1,2)
        if not patch['loop']:
            a = np.arange(n)*tau/n
            cap = np.stack([.5+.33*np.cos(a),.5+.29*np.sin(a)],axis=-1)
            p = np.concatenate([p,cap[::-1],cap])
        start = data.polygons[patch['first']].loop_start
        uv[start:start+len(p)] = ((x+MARGIN+.5,y+MARGIN+.5)+p*(w-2*MARGIN-1,h-2*MARGIN-1))/SIZE
        if patch['mat']=='fire':
            for i in range(patch['first'],patch['stop']):
                data.polygons[i].material_index = 1
    data.uv_layers.new(name='Fired').data.foreach_set('uv',uv.ravel())


def occlusion(shell,obj):
    tree = BVHTree.FromPolygons(shell.verts,shell.faces)
    samples = 24
    rays = [(sqrt((i+.5)/samples)*cos(i*2.4),sqrt((i+.5)/samples)*sin(i*2.4),
             sqrt(1-(i+.5)/samples)) for i in range(samples)]
    result = []
    for i,v in enumerate(obj.data.vertices):
        x,y,n = basis(v.normal)
        p = v.co+n*.0027
        hits = 0
        for a,b,c in rays:
            d = tree.ray_cast(p,a*x+b*y+c*n,.35)[3]
            if d is not None:
                hits += 1-d/.35
        result.append(max(.1,1-hits/samples))
    return np.array(result,dtype='f')


def field(patch,ao,rng):
    _,_,w,h = patch['rect']
    x,y = [np.clip((np.arange(n,dtype='f')-MARGIN)/(n-1-2*MARGIN),0,1) for n in (w,h)]
    def interp(u,v,g):
        a,b = np.interp(x,u,np.arange(len(u))),np.interp(y,v,np.arange(len(v)))
        i,j = np.minimum(a.astype(int),len(u)-2),np.minimum(b.astype(int),len(v)-2)
        f,s = (a-i).astype('f'),(b-j).astype('f')[:,None]
        row = g[:,i]*(1-f)+g[:,i+1]*f
        return row[j]*(1-s)+row[j+1]*s
    def noise(scale,sy=0):
        n,m = max(3,int(w/scale)),max(3,int(h/(sy or scale)))
        g = rng.standard_normal((m,n),dtype='f')
        g[:,-1] = g[:,0]
        return interp(np.linspace(0,1,n),np.linspace(0,1,m),g)
    u,v = patch['u'],patch['v']
    n = len(u)-1
    m = len(v)-int(patch['loop'])
    i = patch['start']
    samples = ao[i:i+m*n].reshape(m,n)
    if patch['loop']:
        samples = np.vstack([samples,samples[0]])
    shade = interp(u,v,np.column_stack([samples,samples[:,0]]))
    a,b = np.meshgrid(x,y)
    lo = noise(88)+.48*noise(45)+.32*noise(21)
    mid,grain,dust = noise(11),noise(3),noise(1.3)
    mat = patch['mat']
    color,r,metal = MATERIALS[mat]
    rgb = np.array(list(bytes.fromhex(color)),dtype='f')
    def sat(x):
        return np.clip(x,0,1)
    def blend(base,tint,f):
        return base+f[:,:,None]*(np.array(tint,dtype='f')-base)
    border = np.minimum(b,1-b)*h
    exposure = sat((shade-.28)*1.38)
    tone = .96+.069*lo+.036*mid+.029*grain+.018*dust
    height = .31*mid+.13*grain+.105*dust
    rough = r-.053*lo-.025*grain+.017*dust
    if mat in ('steel','iron','tin','brass','lacquer'):
        hammer = noise(29)+.66*mid+.37*grain
        pits = sat(-1.56-grain+.35*dust-.21*lo)
        edge = sat(1.1-border/9+.24*grain+.12*mid)
        etch = sat(1-abs(border-13)*.74) if h>85 else edge*.1
        patina = sat(.36-.39*lo-.24*mid-.13*dust-.69*exposure)
        worn = sat(edge*.87+sat(hammer+.4*grain-1.74)*.5+.16*exposure)
        rgb = blend(rgb,[48,82,73] if mat=='brass' else [108,57,29],patina)
        rgb = blend(rgb,[255,216,125] if mat in ('brass','lacquer') else [178,197,206],worn*.58)
        height *= .42
        height += .222*hammer-.81*pits-.44*etch+.25*edge
        rough += .28*patina-.15*worn
        tone += .061*hammer-.38*pits-.23*etch
        if mat=='lacquer':
            half = u[(n-2)//4]
            side = sat(abs(a-half)/half)
            brow = b-(.264+.29*side+.061*side**2)
            gold = sat((.055-abs(brow))*94+.18*grain)
            groove = sat((.085-abs(brow))*93)-gold
            rgb = blend(rgb,[44,21,32],.72*sat(-19*brow))
            rgb = blend(rgb,[224,155,61],gold)
            tone += .127*b-.41*groove-.17*side
            height += 1.15*gold-.64*groove
            rough -= .11*gold
        if mat=='steel' and w>550:
            trace = abs(b-(.745+.064*np.cos(8*tau*a)))
            flute = sat(1-trace*h*.27)
            height -= 1.3*flute
            tone += .113*np.cos(8*tau*a)-.33*flute-.18*(1-b)
        scratches = np.zeros_like(a)
        for j in range(int(w*h/1450)):
            cx,cy = rng.integers(0,w),rng.integers(0,h)
            r0 = rng.integers(5,48)
            dx,dy = np.ogrid[-r0:r0,-r0:r0]
            angle = rng.normal()*.54-.49
            line = sat(1-abs(dx*cos(angle)+dy*sin(angle))*.8-(dx*dx+dy*dy)/r0**2)
            x0,x1,y0,y1 = max(0,cx-r0),min(w,cx+r0),max(0,cy-r0),min(h,cy+r0)
            scratches[y0:y1,x0:x1] += line[y0-cy+r0:y1-cy+r0,x0-cx+r0:x1-cx+r0]
        height -= .85*scratches
        tone += .52*scratches
    if mat=='ivory':
        ridge = np.sin((b*24+.14*lo+.08*mid)*tau)
        lines = noise(2,77)+.38*noise(5,41)
        rgb = blend(rgb,[74,34,22],sat(.91-1.44*b+.12*lines+.085*lo))
        height += .34*ridge+.24*lines
        tone += .055*ridge+.06*lines
    if mat=='oak':
        rings = np.sin(tau*a*w/16+2.2*lo+.75*mid)
        checks = noise(4,96)+.48*noise(3,41)
        tone += .112*rings+.124*checks-.35*sat(checks-1)
        height += .42*checks+.32*rings
    if mat=='endgrain':
        radius = .304+.841*(1-b)
        wave = radius+.072*np.cos(tau*a)+.037*np.sin(3*tau*a)+.012*lo+.004*grain
        grainline = np.sin(wave*86+.56*mid)
        growth = sat(2.2*(grainline-.43))
        split = sat(1.11-21*abs(np.sin(8*tau*a+radius*.55+.07*mid)))*sat(5*radius-3.1+.56*lo)
        tone += .16*np.sin(wave*36)-.16*growth-.56*split-.34*sat((radius-.87)*9)
        height -= .54*growth+1.74*split
    if mat in ('hide','oxblood'):
        pores = sat(1-abs(grain+.52*mid)*3)
        tone += .065*grain-.13*pores
        height += .28*mid-.41*pores
        if mat=='oxblood':
            dart = (a*12+.5)%1-.5
            stitch = sat(1-abs(dart-.083)*38)*sat(2*np.sin(b*64*tau))
            rgb = blend(rgb,[191,110,60],stitch)
            tone -= .39*sat(1-abs(dart)*9)
            height += stitch
    if mat in ('canvas','linen','banner'):
        warp = np.cos(a*tau*round(w/4))
        weft = np.cos(b*tau*round(h/4))
        weave = warp*weft+.46*(warp+weft)
        tone += .10*weave
        height += .41*weave
        if mat=='banner':
            tone -= .21*(1-b)+.29*sat((b-.81)*5+.23*mid)
            tone += .067*noise(4,52)
            rim = abs(b-.817+.002*mid)
            thread = sat((.025-rim)*251)
            stitch = sat(1-abs(rim-.041)*248)*sat(.43+2*np.cos(36*tau*a))
            rgb = blend(rgb,[218,170,95],thread*.92+stitch*.84)
            tone -= .34*sat(1-abs(rim-.029)*212)
            height += .76*thread+.53*stitch
        if mat=='canvas':
            radius = (1-b)*58/57
            u0,v0 = radius*np.cos(a*tau),radius*np.sin(a*tau)
            d = radius+.005*lo+.004*mid+.004*grain
            chip = sat(1.48+.36*lo+.42*dust+.47*grain)
            red = sat((.318-d)*170)+sat((d-.585)*164)*sat((.864-d)*170)
            rgb = blend(rgb,[151,42,43],red*chip)
            ink = sat(1-abs(d-.405)*70)+sat(1-abs(d-.942)*58)
            rgb = blend(rgb,[57,21,14],ink*chip)
            tone += .12*sat(1-radius*3)-.245*sat((d-.82)*5)-.135*sat(-grain-.9)
            for j in range(27):
                cx,cy = rng.normal(0,.355,2)
                angle = rng.choice((.91,2.27))+rng.normal(0,.148)
                x0,y0 = u0-cx,v0-cy
                length = rng.uniform(.05,.29)
                width = rng.uniform(.006,.026)
                dx = (x0*cos(angle)+y0*sin(angle))/length
                dy = (y0*cos(angle)-x0*sin(angle)+.003*grain)/width
                cut = sat(1.28-abs(dy)-dx*dx)
                fray = sat(1.42-abs(dy-1.05)-dx*dx)
                tone += .29*fray-.58*cut
                height += .76*fray-1.36*cut
                rough += .21*cut
    rgb = rgb*(tone*(.52+.54*shade))[:,:,None]
    dy,dx = np.gradient(height)
    normal = np.stack([-dx,-dy,np.ones_like(dx)],axis=-1)
    normal = normal/np.linalg.norm(normal,axis=2)[:,:,None]
    orm = np.stack([shade,sat(rough),np.full_like(a,metal)],-1)
    return rgb,127.5*(1+normal),255*orm


def png(path,raw):
    def chunk(k,d):
        return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
    data = np.concatenate([np.ones((SIZE,1),dtype='B'),np.diff(raw,axis=1,prepend=np.zeros((SIZE,1,3),'B')).reshape(SIZE,-1)],1)
    path.write_bytes(bytes.fromhex('89504e470d0a1a0a')+chunk(b'IHDR',struct.pack('>IIBBBBB',SIZE,SIZE,8,2,0,0,0))
                     +chunk(b'IDAT',zlib.compress(data.tobytes(),4))+chunk(b'IEND',b''))


def atlas(shell,obj,here,work):
    mat = bpy.data.materials.new('Patinated brass and salt canvas')
    obj.data.materials.append(mat)
    obj.data.materials.append(glowing())
    layout(shell.patches)
    coords(shell,obj)
    base = work/'.bakes'
    base.mkdir(exist_ok=True)
    paths = [base/('bell_'+role+'.png') for role in ('color','normal','orm')]
    key = hashlib.sha256(b''.join(p.read_bytes() for p in sorted(here.glob('*.py')) if p.stem in ('finish','carving','forge'))).hexdigest()
    stamp = base/'source'
    if not all(p.exists() for p in paths+[stamp]) or stamp.read_text()!=key:
        ao = occlusion(shell,obj)
        print('Visibility',ao.mean(),flush=True)
        maps = [np.zeros((SIZE,SIZE,3),dtype='B') for i in range(3)]
        rng = np.random.default_rng(4876)
        for patch in shell.patches:
            x,y,w,h = patch['rect']
            for target,pixels in zip(maps,field(patch,ao,rng)):
                target[y:y+h,x:x+w] = np.clip(pixels,0,255).astype('B')
        for path,target in zip(paths,maps):
            png(path,target[::-1])
        stamp.write_text(key)
    tree = mat.node_tree
    new = tree.nodes.new
    link = tree.links.new
    shader = tree.nodes.get('Principled BSDF')
    def texture(i):
        t = new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(str(paths[i]))
        if i:
            t.image.colorspace_settings.name = 'Non-Color'
        return t.outputs[0]
    link(texture(0),shader.inputs['Base Color'])
    normal = new('ShaderNodeNormalMap')
    link(texture(1),normal.inputs['Color'])
    link(normal.outputs[0],shader.inputs['Normal'])
    orm = new('ShaderNodeSeparateColor')
    link(texture(2),orm.inputs[0])
    link(orm.outputs[1],shader.inputs['Roughness'])
    link(orm.outputs[2],shader.inputs['Metallic'])
    group = bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
    group.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
    node = new('ShaderNodeGroup')
    node.node_tree = group
    link(orm.outputs[0],node.inputs[0])
