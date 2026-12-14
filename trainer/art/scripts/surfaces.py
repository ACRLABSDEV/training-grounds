import bpy
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "preview" / ".bakes"


def cycles():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    return scene


def image(name, size, color):
    im = bpy.data.images.new(name, size, size, alpha=False)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im


def bake(name, data):
    n = data.shape[0]
    source = image("Field", n, False)
    rgba = np.ones((n, n, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(data, 0, 1)
    source.pixels.foreach_set(rgba.ravel())
    source.update()
    target = image(name, n, name.endswith("color"))
    mat = bpy.data.materials.new(name)
    bpy.context.object.data.materials.clear()
    bpy.context.object.data.materials.append(mat)
    tree = mat.node_tree
    node = tree.nodes.new
    wire = tree.links.new
    field = node('ShaderNodeTexImage')
    field.image = source
    field.interpolation = 'Closest'
    emit = node('ShaderNodeEmission')
    wire(field.outputs[0], emit.inputs[0])
    wire(emit.outputs[0], tree.nodes.get("Material Output").inputs[0])
    dest = node('ShaderNodeTexImage')
    dest.image = target
    tree.nodes.active = dest
    bpy.ops.object.bake(type='EMIT', margin=0)
    target.filepath_raw = str(CACHE / (name + ".png"))
    target.file_format = "PNG"
    target.save()
    bpy.data.images.remove(source)
    bpy.data.images.remove(target)


def fields(n, kind):
    rng = np.random.default_rng(181 + kind)
    y, x = np.mgrid[:n, :n] / n
    def noise(fx, fy=None):
        fy = fy or fx
        a = rng.normal(size=(fy, fx))
        u, v = x * fx, y * fy
        i, j = u.astype(int), v.astype(int)
        t, s = u-i, v-j
        t, s = t*t*(3-2*t), s*s*(3-2*s)
        return (1-s)*((1-t)*a[j,i]+t*a[j,(i+1)%fx])+s*((1-t)*a[(j+1)%fy,i]+t*a[(j+1)%fy,(i+1)%fx])
    dust = noise(n)
    mid = noise(35)
    cloud = noise(6) + .55*noise(14) + .26*mid
    grit = noise(n//3)
    metal = 0.
    rough = .74
    tone = .68 + .054*cloud + .04*mid + .035*dust
    h = .28*mid + .19*grit + .12*dust
    if kind == 0:
        grain = noise(95, 6) + .4*noise(162, 18)
        ring = np.sin(x*251+cloud*2+noise(9,3)*5)
        checks = np.maximum(0, grain-1.12)
        h += .48*grain + .28*ring - .7*checks
        tone += .10*grain + .065*ring - .26*checks
    if kind in (1, 2):
        metal = .84 if kind == 1 else .9
        rough = .335 if kind == 1 else .29
        hammer = .72*noise(21,26) + .48*mid + .25*noise(53)
        burnish = np.tanh(.72*cloud + .94*hammer)
        tone = .64 + .19*burnish + .062*mid + .041*dust
        h = .91*hammer + .12*grit + .083*dust
        rough -= .064*burnish
        pits = np.maximum(0, -grit-.95)
        grooves = np.maximum(0, noise(8,n//2)-1.36)
        cuts = np.zeros_like(x)
        for j in range(130):
            a,b = rng.uniform(0,1,2)
            length = rng.uniform(.009,.104)
            slope = rng.normal()*.6
            line = np.abs((y-b)-slope*(x-a))
            cuts += np.maximum(0,1-line/.002-np.abs(x-a)/length)
        tone += .47*cuts
        h -= .67*cuts
        h += .31*mid - .17*grooves - .45*pits
        tone += .13*grooves - .18*pits
    if kind == 3:
        h += .32*noise(79) + .16*noise(12,64)
        rough = .58
        tone += .061*grit + .065*mid + .043*cloud
    if kind == 4:
        weave = np.cos(2*np.pi*x*111)*np.sin(2*np.pi*y*111)
        h = .4*weave + .12*dust + .45*noise(24,3)
        tone += .095*weave + .05*noise(24,3)
    if kind == 5:
        h *= .32
        rough = .53
        tone = .81+.029*cloud+.025*dust
    if kind == 6:
        h += .61*cloud+.64*noise(70)
        tone += .084*grit
    if kind == 7:
        h *= .24
        tone = .92+.025*cloud
        rough = .39
    if kind == 8:
        h += .37*noise(97, 4)
        tone += .13*noise(97,4)
        rough = .46
    if kind == 9:
        flecks = np.maximum(0,grit-1.22)
        cracks = np.maximum(0,.096-np.abs(mid+.18*cloud))*6
        h = .425*grit+.29*dust+.52*mid+.75*cloud+.43*flecks-.45*cracks
        tone = .636+.054*cloud+.067*mid+.052*grit+.057*dust+.19*flecks-.18*cracks
        rough = .856-.032*mid
    dy, dx = [(np.roll(h,1,a)-np.roll(h,-1,a))*.55 for a in (0,1)]
    normal = np.stack([dx,dy,np.ones_like(h)],axis=2)
    normal = .5+.5*normal/np.linalg.norm(normal,axis=2,keepdims=True)
    color = np.stack([tone,tone,tone],axis=2)
    orm = np.stack([np.ones_like(h),rough-.056*cloud+.035*dust+.035*grit, np.full_like(h, metal)],axis=2)
    return np.concatenate([color,orm,normal],axis=2).astype('f')


def make_maps():
    CACHE.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cycles()
    bpy.ops.mesh.primitive_plane_add()
    tiles = [fields(384,k) for k in range(9)]
    atlas = np.vstack([np.hstack(tiles[i:i+3]) for i in (0,3,6)])
    for prefix, data in [('forge',atlas),('clay',fields(1024,9))]:
        for j, role in enumerate(('color','orm','normal')):
            bake(prefix+'_'+role, data[:,:,j*3:j*3+3])


def surface(name):
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    shader = tree.nodes.get('Principled BSDF')
    if name == 'embers':
        shader.inputs['Base Color'].default_value = (.26,.029,.005,1)
        shader.inputs['Emission Color'].default_value = (1,.067,.004,1)
        shader.inputs['Emission Strength'].default_value = 2.15
        return mat
    def tex(role):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = bpy.data.images.load(str(CACHE / (name+'_'+role+'.png')),check_existing=True)
        if role != 'color':
            node.image.colorspace_settings.name = 'Non-Color'
        return node.outputs[0]
    wire = tree.links.new
    wire(tex("color"),shader.inputs['Base Color'])
    split = tree.nodes.new('ShaderNodeSeparateColor')
    wire(tex("orm"),split.inputs[0])
    wire(split.outputs[1],shader.inputs['Roughness'])
    wire(split.outputs[2],shader.inputs['Metallic'])
    bump = tree.nodes.new('ShaderNodeNormalMap')
    wire(tex("normal"),bump.inputs[1])
    wire(bump.outputs[0],shader.inputs['Normal'])
    return mat
