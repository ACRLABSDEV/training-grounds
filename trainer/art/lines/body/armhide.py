import numpy as np


def maps(n,side):
    rng = np.random.default_rng(6289+side)
    uv = (np.arange(n, dtype="f") + .5) / n
    u, v = uv[None, :], uv[:, None]

    def field(scale):
        a = rng.standard_normal((scale, scale), dtype="f")
        t = uv * scale
        i = t.astype("i")
        t -= i
        w = t*t*(3-2*t)
        for _ in range(2):
            a = (a[:, i] + (a[:, (i+1) % scale] - a[:, i]) * w).T
        return a

    def mask(t):
        t = np.clip(t, 0, 1)
        return t*t*(3-2*t)

    cloud, blush, patch, leather, fleck, grain = map(field, (11, 26, 55, 111, 218, 412))
    mottling = 4*cloud + 4*blush + 4*patch + 3*leather + 3*fleck + 3*grain
    pores = mask((-grain - .29*fleck - .81)*1.61)
    freckles = mask((.83*leather + .52*fleck + .31*blush - 1.12)*2)
    spots = mask((.56*patch - .82*fleck + .24*grain - 1.26)*2)
    warm = mask(.52*patch - .43*blush + .28*cloud - .32)

    def stroke(a, b, c, d, radius):
        x, y = u-a, v-b
        dx, dy = c-a, d-b
        t = (x*dx + y*dy) / (dx*dx + dy*dy)
        cross = (x*dy - y*dx) / np.hypot(dx, dy)
        line = np.clip(4*t*(1-t), 0, 1)**.76
        wobble = (.36*patch + .14*leather + .072*fleck + .45*blush)*radius
        width = line * mask(.87 + .19*patch + .16*grain)
        return mask(1.41*width - np.abs((cross + wobble)/radius))

    scars = [
        (.416, .406, .587, .314, .005), (.463, .417, .547, .369, .0027),
        (.638, .412, .752, .368, .004), (.649, .421, .719, .401, .0023),
        (.403, .577, .477, .675, .0038), (.593, .59, .754, .701, .0046),
        (.672, .576, .764, .666, .0027), (.231, .374, .303, .44, .0038)
    ] if side>0 else [
        (.535, .414, .603, .343, .0033), (.513, .399, .582, .338, .0049),
        (.721, .377, .814, .412, .0047), (.481, .643, .632, .564, .0036),
        (.439, .602, .508, .534, .0028), (.359, .344, .308, .406, .005)
    ]
    scar = np.zeros((n, n), "f")
    for path in scars:
        scar = np.maximum(scar, stroke(*path))
    paint = stroke(.308, .583, .409, .784, .006) + stroke(.295, .61, .327, .683, .003)
    shade = mottling - 37*freckles + 34*spots - 20*pores
    x = u+.002*blush+.0008*leather
    y = v+.0019*blush+.0006*fleck
    def ridge(track, width, center, length):
        return np.exp(-((x-track)/width)**2 - ((y-center)/length)**2)
    muscle = ridge(.64-.21*(y-.38),.067,.354,.084)+ridge(.844,.064,.358,.081)
    muscle += ridge(.508+.43*(y-.38),.047,.382,.072)+ridge(.252,.115,.372,.072)
    muscle += ridge(.425+.49*(y-.49),.046,.571,.106)+ridge(.57+.57*(y-.51),.045,.588,.099)
    muscle += ridge(.723+.4*(y-.541),.027,.622,.123)+ridge(.299-.38*(y-.53),.073,.612,.095)
    muscle += .92*ridge(.703-.163*(y-.51),.049,.512,.031)+.59*ridge(.504,.046,.47,.028)
    groove = ridge(.556-.54*(y-.38),.012,.374,.064)+ridge(.724+.56*(y-.36),.014,.358,.074)
    groove += ridge(.501+.64*(y-.499),.014,.593,.073)+ridge(.647+.45*(y-.5),.012,.581,.081)
    groove += ridge(.631-.37*(y-.5),.026,.492,.039)
    crease = .443-.397*np.abs(x-.714)
    groove += np.exp(-((y-crease)/.011)**2 - ((x-.714)/.104)**2)
    groove += np.exp(-((y-.535+.254*(x-.736))/.008)**2 - ((x-.723)/.064)**2)
    groove += np.exp(-((y-.506-.12*(x-.25))/.012)**2 - ((x-.25)/.124)**2)
    form = np.clip(muscle+.2*mask(2.4*muscle-.57)-.86*groove, -.48, 1.1)
    red = 25 + 39*form + .71*shade + 21*warm + 6*blush
    green = 83 + 82*form + shade - 8*warm
    blue = 105 + 57*form + .87*shade - 12*warm - 3*cloud
    color = np.stack((red, green, blue), axis=-1)
    color += scar[..., None] * (np.array([84, 36, 24], "f") - 16*grain[..., None])
    color += mask(1.8*paint)[..., None] * (np.array([247, 182, 83], "f") - color)
    height = .19*patch + .16*leather + .11*fleck + .048*grain - .32*pores
    height += .87*scar - .32*mask(4*scar) + .19*paint + 3.1*muscle - 1.2*groove
    dy, dx = np.gradient(height * (n/1024))
    gain = 127 / np.sqrt(1 + dx*dx + dy*dy)
    normal = np.stack((128 - dx*gain, 128 + dy*gain, 128 + gain), axis=-1)
    rough = 164 + 17*cloud + 15*blush + 19*leather + 13*grain + 39*pores - 49*scar
    orm = np.stack((250 - 50*pores, np.clip(rough, 85, 238), np.zeros_like(rough)), axis=-1)
    return {k: np.clip(a, 0, 255).astype("u1") for k, a in
            (("color", color), ("normal", normal), ("orm", orm))}
