import bpy
import numpy as np
from math import sin, cos, tau
from surfaces import CACHE

PANEL = 2046
WIDTH = 4 * PANEL
SCALE = 1200
ANGLE = np.arange(WIDTH, dtype='f') * (tau / WIDTH)
SUN = np.cos(ANGLE + .862)
RNG = np.random.default_rng(627)


def noise(h, period, stretch=1):
    w = round(WIDTH / period)
    frequency = max(1, round(h / period * stretch))
    field = RNG.standard_normal((frequency + 1, w), dtype='f')
    x = np.arange(WIDTH, dtype='f') * (w / WIDTH)
    y = np.arange(h, dtype='f') * (frequency / h)
    i, j = x.astype(int), y.astype(int)
    x -= i
    y -= j
    x, y = x*x*(3-2*x), y*y*(3-2*y)
    line = field[:, i]*(1-x) + field[:, (i+1)%w]*x
    return line[j]*(1-y[:,None]) + line[j+1]*y[:,None]


def blend(a, b, f):
    t = f.clip(0, 1)[..., None]
    return np.asarray(a, dtype='f')*(1-t) + np.asarray(b, dtype='f')*t


def sky():
    h = 768
    y = np.arange(-244, 524, dtype='f')[:, None]
    glow = np.maximum(0, SUN)**5
    horizon = blend([219, 218, 203], [255, 210, 155], glow)
    air = blend(horizon, [69, 134, 180], 1-np.exp(-(y+8)/162))
    vapor = sum(.59**i * noise(h, p, 3.6) for i,p in enumerate([200, 98, 49, 24, 12, 6, 3]))
    light = vapor - np.roll(vapor, -7, axis=0)
    cloud = blend([175, 180, 191], [255, 244, 221], .63 - .29*light + .18*glow)
    return blend(air, cloud, (vapor-.24)*.97*np.clip(1-y/720,0,1))


def mountains(image, level, height, shadow, rock, snow):
    depth = 192
    scale = height / 48
    ridge = sum(noise(1,p)[0]*amount for p,amount in [(432,26),(148,17),(71,9),(24,4),(8,1.7),(3,.8)])
    relief = sum(noise(depth,p,.65)*amount for p,amount in [(123,21),(47,9),(18,5),(7,2.5),(3,1)])
    rows = np.arange(depth, dtype='f')[:,None]
    crest = level + scale*(ridge + relief) - rows * 1.75
    slope = np.gradient(crest, axis=1)
    tilt = np.gradient(crest, axis=0)
    facing = (.8*tilt*SUN - slope*np.sin(ANGLE+.862) + 1.65)/np.sqrt(1+slope**2+tilt**2)
    face = blend(shadow, rock, .28+.87*facing)
    if snow:
        cap = blend([172,189,204], [255,237,206], .45+.7*facing)
        face = blend(face, cap, .075*(crest-level) - .16*np.abs(slope) + .14*tilt - 1.1)
    face = blend(face, [220,212,203], (.09+.14*SUN**4) + np.maximum(0,level-crest)*.004)
    x = np.arange(WIDTH)
    for i in range(depth):
        top = np.rint(crest[i]).astype(int) + 244
        base = np.rint(crest[i+1]).astype(int) + 244 if i+1<depth else np.zeros_like(top)
        for j in range(max(1,(top-base).max())):
            y = top-j
            mask = (y>=0) & (y>=base)
            image[y[mask], x[mask]] = face[i, mask]


def forest():
    h = 256
    result = np.zeros((h,WIDTH,4), dtype='f')
    for line in range(3):
        ground = 70 - line*22 + 13*noise(1,224)[0] + 6*noise(1,60)[0] + 2*noise(1,14)[0]
        canopy = np.clip(1+.33*noise(1,136)[0],.45,1.26)
        shade = blend([58,86,87], [146,167,170], np.full(WIDTH,(2-line)*.38))
        result[:,:,:3] = np.where((np.arange(h)[:,None]<ground)[...,None], shade, result[:,:,:3])
        result[:,:,3] = np.maximum(result[:,:,3], (np.arange(h)[:,None]<ground)*255)
        for x in RNG.integers(0,WIDTH,1300-360*line):
            length = int(RNG.uniform(26,75)*(1+line*.25)*canopy[x])
            y = np.arange(length)[:,None]
            half = int(length*RNG.uniform(.11,.22))
            branch = np.arange(-half,half+1)
            spread = (1-y/length)**.64 * half
            bough = RNG.uniform(.59,1.1,(length,1)) + .12*np.sin(y*.65)
            mask = (np.abs(branch)<spread*bough*RNG.uniform(.64,1.28,(length,len(branch)))) | (branch==0)
            v,u = np.nonzero(mask)
            cols = (x+branch[u])%WIDTH
            rows = (int(ground[x])-5+v).clip(0,h-1)
            light = RNG.uniform(-.22,.32) + .54*(v/length) - .46*np.sin(ANGLE[x]+.862)*branch[u]/half
            light += RNG.normal(0,.095,len(u))
            needles = blend([19,47,54], [92,120,85], light)
            lit = [217,164,82] if RNG.random()<.08 else [169,157,98]
            needles = blend(needles, lit, (light-.69)*1.6)
            result[rows,cols,:3] = blend(needles,[174,187,193],np.full(len(u),.17+.18*(2-line)))
            result[rows,cols,3] = 255
    return result


def panel(index, atlas):
    name = 'Highlands'+str(index)
    pixels = atlas[:,np.arange(index*PANEL-1,(index+1)*PANEL+1)%WIDTH]
    image = bpy.data.images.new(name,2048,1024,alpha=True)
    image.colorspace_settings.name='Non-Color'
    image.pixels.foreach_set((pixels/255).astype('f').ravel())
    image.filepath_raw = str(CACHE/(name+'.png'))
    image.file_format='PNG'
    image.save()
    path = image.filepath_raw
    bpy.data.images.remove(image)
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    node = tree.nodes.new
    texture = node('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(path)
    mask = node('ShaderNodeMath')
    mask.operation = 'GREATER_THAN'
    mask.inputs[1].default_value = .45
    mix = node('ShaderNodeMixShader')
    wire = tree.links.new
    wire(texture.outputs['Alpha'],mask.inputs[0])
    wire(mask.outputs[0],mix.inputs[0])
    wire(node('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
    wire(texture.outputs['Color'],mix.inputs[2])
    wire(mix.outputs[0],tree.nodes.get("Material Output").inputs[0])
    points, faces, uv = [], [], []
    for r,low,high,t,b in [(86,-240,520,764,4),(29,-180,68,1020,772)]:
        for i in range(49):
            angle = (index+i/48)*tau/4
            points.extend([(r*sin(angle),r*cos(angle),3.2+r*y/SCALE) for y in (low, high)])
            if i:
                n = len(points)-4
                faces.append((n,n+2,n+3,n+1))
                left,right = [(1+PANEL*j/48)/2048 for j in (i-1,i)]
                uv.extend([(left,b/1024),(right,b/1024),(right,t/1024),(left,t/1024)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.uv_layers.new().data.foreach_set('uv',[q for pair in uv for q in pair])
    mesh.materials.append(mat)
    bpy.context.collection.objects.link(bpy.data.objects.new(name,mesh))


def build():
    atlas = np.full((1024,WIDTH,4),255,dtype='f')
    skybox = atlas[:768,:,:3]
    skybox[:] = sky()
    mountains(skybox, -14, 43, [101,130,162], [225,190,154], True)
    mountains(skybox, -53, 29, [75,105,130], [167,153,128], False)
    mountains(skybox, -88, 22, [52,84,98], [126,128,99], False)
    atlas[768:] = forest()
    for i in range(4):
        panel(i,atlas)
