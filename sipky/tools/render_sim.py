"""Fotorealistický simulátor soft terče (Blender/Cycles) pro měření přesnosti kamery.

Pro každou scénu vyrenderuje prázdný terč a pak šipku po šipce. Vedle obrázků uloží
JSON s přesnou pravdou: homografie terč[mm] -> obraz[px], poloměry prstenců a hroty.

Použití:  python render_sim.py VYSTUP OD DO [--size 960] [--samples 12]
          přidáním --multi 6 --shots 3 vznikne trénovací sada (víc šipek v jednom snímku)
Vyžaduje: pip install bpy pillow numpy
"""
import json, math, os, random, sys
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image, ImageDraw, ImageFont

ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
OUT, A, B = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
arg = lambda n, d: int(sys.argv[sys.argv.index(n) + 1]) if n in sys.argv else d
SIZE, SPP = arg('--size', 960), arg('--samples', 12)
MULTI, SHOTS = arg('--multi', 0), arg('--shots', 3)
SETS = arg('--sets', 1)  # kolik trojic šipek hodit na tentýž terč (trénink sítě, která hledá šipku v celém obraze)
FALL = arg('--fall', 0)  # kolik odražených šipek natočit jako video (30 snímků za vteřinu, rozmazané pohybem)
MISS = arg('--miss', 0)  # kolik procent šipek skončí mimo bodované pole (okraj terče, rám, zeď)
REAL = arg('--real', 0)  # 1 = tvrdší světlo, starší šipky se při dopadu nové pohnou, terč v hranatém rámu
os.makedirs(OUT, exist_ok=True)

SCHEMES = [  # (tmavé pole, světlé pole, násobky u tmavých, násobky u světlých)
    ((18, 18, 20), (232, 230, 222), (190, 25, 30), (20, 70, 170)),
    ((16, 16, 18), (238, 236, 230), (200, 30, 35), (15, 120, 60)),
    ((22, 22, 25), (225, 215, 190), (185, 25, 30), (20, 125, 60)),
    ((20, 20, 24), (30, 80, 185), (200, 30, 35), (235, 235, 235)),
    ((15, 15, 17), (205, 205, 210), (30, 90, 200), (205, 30, 40)),
]


def seg(r, a, rad):
    """r v mm, a ve stupních po směru hodin od svislice."""
    n = ORDER[int(((a + 9) % 360) // 18)]
    if r <= rad['bi']: return 'DB'
    if r <= rad['bo']: return 'SB'
    if r <= rad['ti']: return f'S{n}'
    if r <= rad['to']: return f'T{n}'
    if r <= rad['di']: return f'S{n}'
    if r <= rad['do']: return f'D{n}'
    return 'MISS'


def board_texture(rng, rad, path_c, path_h):
    N = 3072 if SIZE > 600 else 1792
    half = rad['do'] * 1.32
    px = N / (2 * half)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    x = (xx + .5) / px - half
    y = half - (yy + .5) / px
    r = np.hypot(x, y)
    a = (np.degrees(np.arctan2(x, y)) + 369) % 360
    k = (a // 18).astype(int)
    even = k % 2 == 0
    dark, light, md, ml = rng.choice(SCHEMES)
    jit = lambda c: np.array([min(255, max(0, v + rng.randint(-8, 8))) for v in c], np.float32)
    dark, light, md, ml = map(jit, (dark, light, md, ml))
    img = np.zeros((N, N, 3), np.float32)
    single = np.where(even[..., None], dark, light)
    mult = np.where(even[..., None], md, ml)
    img[:] = single
    m = ((r > rad['ti']) & (r <= rad['to'])) | ((r > rad['di']) & (r <= rad['do']))
    img[m] = mult[m]
    img[(r <= rad['bo'])] = ml
    img[(r <= rad['bi'])] = md
    out = r > rad['do']
    img[out] = jit((14, 14, 16))
    h = np.full((N, N), 0.55, np.float32)
    # dírky v segmentech
    pitch, hole = rng.uniform(3.6, 4.4), rng.uniform(1.0, 1.35)
    gx = np.round(y / (pitch * .866))
    ox = (gx % 2) * pitch / 2
    dx = (x - ox + pitch / 2) % pitch - pitch / 2
    dy = y - gx * pitch * .866
    d = np.hypot(dx, dy)
    holes = (d < hole) & (r < rad['do'] - 1)
    img[holes] *= .16
    h[holes] = 0
    # žebra (pavouk)
    w = rng.uniform(.7, 1.2)
    sp = np.zeros((N, N), bool)
    ea = np.abs((a % 18) - 0)
    ea = np.minimum(ea, 18 - ea)
    sp |= (np.radians(ea) * r < w) & (r > rad['bo']) & (r < rad['do'])
    for q in rad.values():
        sp |= np.abs(r - q) < w
    img[sp] = jit(rng.choice([(24, 24, 26), (60, 60, 64), (150, 150, 155)]))
    h[sp] = 1
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(im)
    f = ImageFont.load_default(int(rad['do'] * .13 * px))
    for i, n in enumerate(ORDER):
        t = math.radians(i * 18)
        c = (half + math.sin(t) * rad['do'] * 1.14) * px, (half - math.cos(t) * rad['do'] * 1.14) * px
        dr.text(c, str(n), font=f, fill=(225, 225, 225), anchor='mm')
    im.save(path_c)
    Image.fromarray((h * 255).astype(np.uint8)).save(path_h)
    return half


def mat(name, color, rough=.45, metal=0., spec=.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[(c / 255) ** 2.2 for c in color], 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def lathe(name, prof, material, seg_n=24):
    """Rotační těleso kolem osy z; prof = [(z, poloměr)]"""
    v, f = [], []
    for z, r in prof:
        for i in range(seg_n):
            t = 2 * math.pi * i / seg_n
            v.append((r * math.cos(t), r * math.sin(t), z))
    for j in range(len(prof) - 1):
        for i in range(seg_n):
            a, b = j * seg_n + i, j * seg_n + (i + 1) % seg_n
            f.append((a, b, b + seg_n, a + seg_n))
    f.append(tuple(range(seg_n))[::-1]); f.append(tuple(range((len(prof) - 1) * seg_n, len(prof) * seg_n)))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
    for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    o = bpy.data.objects.new(name, me); me.materials.append(material)
    bpy.context.collection.objects.link(o)
    return o


def make_dart(rng, style):
    """Šipka podél +z, hrot v počátku (bod průniku s terčem je z = 0, hrot zasahuje do z < 0)."""
    s, objs = style, []
    objs.append(lathe('tip', [(-6, .5), (0, 1.15), (3, 1.3), (s['tip'] - 5, 1.6), (s['tip'], 2.9)], s['m_tip']))
    z0, bl = s['tip'], s['barrel']
    prof = [(z0, 2.9), (z0 + 4, s['br'])]
    n = 14
    for i in range(n):  # rýhy
        z = z0 + 6 + (bl - 14) * i / n
        prof += [(z, s['br']), (z + .8, s['br'] - .45), (z + 1.6, s['br'])]
    prof += [(z0 + bl - 3, s['br']), (z0 + bl, 2.8)]
    objs.append(lathe('barrel', prof, s['m_barrel']))
    z1 = z0 + bl
    objs.append(lathe('shaft', [(z1, 2.7), (z1 + 6, 2.4), (z1 + s['shaft'], 2.1), (z1 + s['shaft'] + 14, 1.6)], s['m_shaft']))
    z2, w, L = z1 + s['shaft'] - 4, s['fw'], s['fl']
    v, f = [], []
    for q in range(4):
        t = q * math.pi / 2; c, sn = math.cos(t), math.sin(t)
        pts = [(0, z2), (w * .45, z2 + 5), (w, z2 + L * .45), (w, z2 + L * .85), (w * .55, z2 + L), (0, z2 + L)]
        b = len(v)
        for r, z in pts: v.append((r * c, r * sn, z))
        f.append(tuple(range(b, b + 6)))
    me = bpy.data.meshes.new('fl'); me.from_pydata(v, [], f); me.update()
    for i, p in enumerate(me.polygons): p.material_index = i % 2
    me.materials.append(s['m_f1']); me.materials.append(s['m_f2'])
    o = bpy.data.objects.new('flight', me); bpy.context.collection.objects.link(o); objs.append(o)
    e = bpy.data.objects.new('dart', None); bpy.context.collection.objects.link(e)
    for o in objs: o.parent = e
    return e, objs


def scene(i):
    rng = random.Random(1000 + i)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    big = rng.random() < .75
    R = 197 if big else 168
    rad = dict(bi=R * rng.uniform(.038, .052), bo=R * rng.uniform(.095, .118), di=R * rng.uniform(.93, .952), do=R)
    rad['to'] = R * rng.uniform(.60, .645); rad['ti'] = rad['to'] - (R - rad['di']) * rng.uniform(.9, 1.1)
    tc, th = f'{OUT}/_t{i}c.png', f'{OUT}/_t{i}h.png'
    half = board_texture(rng, rad, tc, th)
    # terč
    bpy.ops.mesh.primitive_plane_add(size=2 * half, location=(0, 0, 0)); pl = bpy.context.object
    m = bpy.data.materials.new('board'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(tc)
    hi = nt.nodes.new('ShaderNodeTexImage'); hi.image = bpy.data.images.load(th); hi.image.colorspace_settings.name = 'Non-Color'
    bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Distance'].default_value = 1.0; bu.inputs['Strength'].default_value = .6
    nt.links.new(ti.outputs[0], b.inputs['Base Color']); nt.links.new(hi.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rng.uniform(.3, .6)
    # kruhový výřez terče: průhlednost mimo kruh
    pl.data.materials.append(m)
    bpy.ops.mesh.primitive_circle_add(vertices=128, radius=half * .985, fill_type='NGON', location=(0, 0, .01)); disc = bpy.context.object
    uv = disc.data.uv_layers.new() if not disc.data.uv_layers else disc.data.uv_layers[0]
    for lp in disc.data.loops:
        co = disc.data.vertices[lp.vertex_index].co
        uv.data[lp.index].uv = (co.x / (2 * half) + .5, co.y / (2 * half) + .5)
    disc.data.materials.append(m); bpy.data.objects.remove(pl)
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=half * .985, depth=34, location=(0, 0, -17.1)); bpy.context.object.data.materials.append(mat('body', (15, 15, 17)))
    wall = rng.choice([(214, 208, 196), (150, 152, 158), (90, 100, 115), (170, 130, 95), (45, 45, 50)])
    bpy.ops.mesh.primitive_plane_add(size=5000, location=(0, 0, -36)); bpy.context.object.data.materials.append(mat('wall', wall, .9))
    # světla
    def area(loc, size, power, col):
        l = bpy.data.lights.new('a', 'AREA'); l.size = size; l.energy = power; l.color = col
        o = bpy.data.objects.new('a', l); o.location = loc; sc.collection.objects.link(o)
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    warm = lambda: rng.choice([(1, .82, .62), (1, .93, .85), (.9, .95, 1)])
    P = 1e6 * rng.uniform(9, 16)
    area((rng.uniform(-900, 900), rng.uniform(700, 1500), rng.uniform(700, 1800)), rng.choice([25, 40, 80, 250] if REAL else [60, 200, 500]), P, warm())
    if REAL and rng.random() < .5:  # hranatý rám domácího terče
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -R * .12, -20)); bpy.context.object.scale = (2 * R * 1.34, 2 * R * 1.5, 34); bpy.context.object.data.materials.append(mat('ram', rng.choice([(18, 18, 20), (40, 40, 44), (70, 20, 20)]), .4))
    if rng.random() < .6: area((rng.uniform(-1500, 1500), rng.uniform(-200, 1200), rng.uniform(800, 2000)), rng.choice([100, 600]), P * rng.uniform(.2, .8), warm())
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = rng.uniform(.12, .5)
    # kamera
    th_, ph = math.radians(rng.uniform(12, 52)), rng.choice([rng.uniform(-35, 35), rng.uniform(145, 215), rng.uniform(-90, -45), rng.uniform(45, 90)])
    ph = math.radians(ph)
    D = rng.uniform(720, 1050) * R / 197
    pos = Vector((D * math.sin(th_) * math.cos(ph), D * math.sin(th_) * math.sin(ph), D * math.cos(th_)))
    tgt = Vector((rng.uniform(-15, 15), rng.uniform(-15, 15), 20))
    q = (tgt - pos).to_track_quat('-Z', 'Y')
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    zax = (pos - tgt).normalized(); up = Vector((0, 1, 0)); xax = up.cross(zax).normalized(); yax = zax.cross(xax)
    M = Matrix((xax, yax, zax)).transposed() @ Matrix.Rotation(math.radians(rng.uniform(-5, 5)), 3, 'Z')
    co.matrix_world = Matrix.Translation(pos) @ M.to_4x4()
    # ohnisko: terč (kruh čísel) zabere ~88-97 % výřezu
    f = D / (2 * R * 1.27) * rng.uniform(.88, .97) * (.68 if FALL else 1)
    cam.sensor_width = 36; cam.lens = 36 * f; cam.clip_end = 20000; cam.clip_start = 1
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.engine = 'CYCLES'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'; sc.render.use_persistent_data = True
    if arg('--threads', 0): sc.render.threads_mode = 'FIXED'; sc.render.threads = arg('--threads', 0)
    sc.cycles.max_bounces = 4; sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    K = np.array([[f * SIZE, 0, SIZE / 2], [0, f * SIZE, SIZE / 2], [0, 0, 1]])
    bpy.context.view_layer.update()
    V = np.array(co.matrix_world.inverted()); V = np.diag([1, -1, -1, 1]) @ V
    Pm = K @ V[:3]
    H = Pm[:, [0, 1, 3]]; H = H / H[2, 2]
    # šipky
    import colorsys
    rnd = lambda: tuple(int(255 * c) for c in colorsys.hsv_to_rgb(rng.random(), rng.random(), rng.uniform(.1, 1))) if MULTI else (128, 128, 128)
    def style():
        st = dict(tip=rng.uniform(20, 25), barrel=rng.uniform(38, 48), br=rng.uniform(3.1, 3.8), shaft=rng.uniform(26, 40), fw=rng.uniform(15, 20), fl=rng.uniform(34, 44))
        st['m_tip'] = mat('tip', rng.choice([(20, 20, 20), (20, 20, 20), (240, 240, 240), (235, 60, 40), (90, 230, 60), (30, 90, 220), (250, 210, 40), rnd()]), .35)
        st['m_barrel'] = mat('bar', rng.choice([(170, 170, 175), (120, 120, 125), (45, 45, 48), (200, 165, 80)]), rng.uniform(.25, .45), .95)
        st['m_shaft'] = mat('sh', rng.choice([(20, 20, 20), (230, 230, 230), (200, 30, 30), (30, 60, 190), rnd()]), .35)
        c1 = rng.choice([(230, 30, 40), (30, 70, 210), (245, 245, 245), (25, 25, 28), (250, 200, 30), (40, 190, 90), (240, 110, 30), rnd()])
        st['m_f1'] = mat('f1', c1, .5); st['m_f2'] = mat('f2', rng.choice([c1, c1, (245, 245, 245), (25, 25, 28)]), .5)
        return st
    st = style()
    group = rng.random() < .6
    aims = lambda: rng.choice([(0, (rad['ti'] + rad['to']) / 2), (0, 0), (-math.sin(math.radians(18)) * (rad['ti'] + rad['to']) / 2, -math.cos(math.radians(18)) * (rad['ti'] + rad['to']) / 2), ((rad['ti'] + rad['to']) / 2 * math.sin(math.radians(90)), 0)])
    aim = aims()
    truth = dict(id=i, size=SIZE, H=H.tolist(), rad=rad, cam=dict(theta=math.degrees(th_), phi=math.degrees(ph), D=D, f=f * SIZE), darts=[])
    sc.render.filepath = f'{OUT}/s{i:03d}_0.png'; bpy.ops.render.render(write_still=True)
    lean = ((rng.gauss(0, 3), 4), (rng.gauss(3, 4), 5)) if REAL else ((0, 6), (2, 7))  # každý hráč má svůj obvyklý sklon šipky
    def place(x, y, st, shot, z=0):
        e, objs = make_dart(rng, st)
        yaw, pitch = math.radians(rng.gauss(*lean[0])), math.radians(rng.gauss(*lean[1]))
        ax = Vector((math.tan(yaw), math.tan(pitch), 1)).normalized()
        e.rotation_mode = 'QUATERNION'
        e.rotation_quaternion = ax.to_track_quat('Z', 'Y') @ Quaternion((0, 0, 1), rng.uniform(0, math.pi / 2))
        e.location = (x, y, z)
        a = math.degrees(math.atan2(x, y)) % 360
        L = st['tip'] + st['barrel'] + st['shaft'] + st['fl'] - 4
        p = Pm @ np.array([x, y, z, 1]); pe = Pm @ np.array([x + ax.x * L, y + ax.y * L, z + ax.z * L, 1])
        truth['darts'].append(dict(x=x, y=y, seg=seg(math.hypot(x, y), a, rad), px=[p[0] / p[2], p[1] / p[2]], end=[pe[0] / pe[2], pe[1] / pe[2]], shot=shot))
        return e, objs
    if FALL:
        for k in range(rng.randint(0, 2)): place(*[rng.uniform(-.65, .65) * R for _ in 'xy'], st, 0)
        sc.render.fps = 30; sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = rng.uniform(.25, .5)
        truth['falls'] = []
        for q in range(FALL):
            n0 = len(truth['darts']); rr, tt = R * rng.uniform(.1, 1.5), rng.uniform(0, 2 * math.pi); x, y = rr * math.cos(tt), rr * math.sin(tt)
            e, objs = place(x, y, st, 0); del truth['darts'][n0:]
            base = e.rotation_quaternion.copy(); vin = Vector((rng.uniform(-600, 600), rng.uniform(-2500, -800), -rng.uniform(11000, 16000)))
            v = Vector((rng.gauss(0, 350), rng.gauss(0, 350), rng.uniform(250, 1500))); spin = Vector((rng.gauss(0, 7), rng.gauss(0, 7), rng.gauss(0, 7)))
            off = rng.random() / 30; seqn = []; fr = 0
            for fr in range(-3, 24):
                for sub in (0, .5):
                    t = (fr + sub) / 30 + off
                    if t < 0: e.location = Vector((x, y, 3)) + vin * t; e.rotation_quaternion = base
                    else:
                        e.location = Vector((x, y, 3)) + v * t + Vector((0, -4905 * t * t, 0)); a = spin.length * t; e.rotation_quaternion = Quaternion(spin.normalized(), a) @ base
                    e.keyframe_insert('location', frame=fr + 10 + sub); e.keyframe_insert('rotation_quaternion', frame=fr + 10 + sub)
            for fr in range(-3, 24):
                sc.frame_set(fr + 10); name = f's{i:03d}_f{q}_{fr + 3:02d}.png'; sc.render.filepath = f'{OUT}/{name}'; bpy.ops.render.render(write_still=True); seqn.append([name, fr / 30])
                if e.location.y < -2.3 * R: break
            truth['falls'].append(dict(x=x, y=y, frames=seqn))
            for o in [*objs, e]: bpy.data.objects.remove(o)
        json.dump(truth, open(f'{OUT}/s{i:03d}.json', 'w')); os.remove(tc); os.remove(th)
        return
    if MULTI:
        for shot in range(1, SHOTS + 1):
            alive, spots = [], []
            for _ in range(MULTI):
                for _try in range(40):
                    rr, tt = R * 1.05 * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi); x, y = rr * math.cos(tt), rr * math.sin(tt)
                    if all(math.hypot(x - a, y - b) > 48 for a, b in spots): break
                spots.append((x, y)); alive.append(place(x, y, style(), shot))
            sc.render.filepath = f'{OUT}/s{i:03d}_{shot}.png'; bpy.ops.render.render(write_still=True)
            for e, objs in alive:
                for o in [*objs, e]: bpy.data.objects.remove(o)
        json.dump(truth, open(f'{OUT}/s{i:03d}.json', 'w')); os.remove(tc); os.remove(th)
        return
    stuck = []
    for k in range(3 * SETS):
        if k and k % 3 == 0:  # další trojice: šipky ven, jiné šipky, jiný cíl
            for e, objs in stuck:
                for o in [*objs, e]: bpy.data.objects.remove(o)
            stuck, st, group, aim = [], style(), rng.random() < .6, aims()
        if group: x, y = rng.gauss(aim[0], 19), rng.gauss(aim[1], 19)
        else:
            rr, tt = R * 1.05 * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi); x, y = rr * math.cos(tt), rr * math.sin(tt)
        z = 0
        if MISS and rng.random() * 100 < MISS:
            tt = rng.uniform(0, 2 * math.pi); rr = R * (rng.uniform(1.015, 1.28) if rng.random() < .75 else rng.uniform(1.36, 1.62)); x, y = rr * math.cos(tt), rr * math.sin(tt); z = 0 if rr < 1.3 * R else -36
        if REAL:
            for e, _ in stuck: e.rotation_quaternion = Quaternion((rng.gauss(0, 1), rng.gauss(0, 1), 0), math.radians(rng.gauss(0, 1.3))) @ e.rotation_quaternion
        stuck.append(place(x, y, st, k + 1, z))
        sc.render.filepath = f'{OUT}/s{i:03d}_{k + 1}.png'; bpy.ops.render.render(write_still=True)
    json.dump(truth, open(f'{OUT}/s{i:03d}.json', 'w'))
    os.remove(tc); os.remove(th)


for i in range(A, B):
    if not os.path.exists(f'{OUT}/s{i:03d}.json'): scene(i)
