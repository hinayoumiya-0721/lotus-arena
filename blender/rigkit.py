"""共用工具：網格、材質、骨架、姿勢/IK、動畫烘焙、算圖、匯出 GLB。

座標慣例（Blender）：角色面向 -Y，角色左側為 +X，Z 向上。
匯出成 glTF 後角色面向 +Z。
"""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

FPS = 30


# ---------------------------------------------------------------- 場景
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def srgb(r, g, b):
    """0-255 sRGB -> 線性 RGBA"""
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


def material(name, color=(1, 1, 1, 1), rough=0.75, metal=0.0, vcol=False, image=None,
             emission=None, alpha=1.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Base Color'].default_value = color
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if emission:
        bsdf.inputs['Emission Color'].default_value = emission
        bsdf.inputs['Emission Strength'].default_value = 1.0
    col = tex = None
    if vcol:
        col = nt.nodes.new('ShaderNodeVertexColor')
        col.layer_name = 'Col'
    if image:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tex.extension = 'EXTEND'
    if col and tex:
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(tex.outputs['Color'], mix.inputs[6])
        nt.links.new(col.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    elif col:
        nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    elif tex:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def mesh_object(name, verts, faces, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    return ob


def activate(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_modifier(ob, mod):
    activate(ob)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    obs[0].name = name
    obs[0].data.name = name
    return obs[0]


def co_array(ob):
    a = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def no_array(ob):
    a = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('normal', a)
    return a.reshape(-1, 3)


def set_colors(ob, colors):
    """colors: (n,4) 線性色，或單一顏色"""
    n = len(ob.data.vertices)
    c = np.asarray(colors, dtype=float)
    if c.ndim == 1:
        c = np.tile(c, (n, 1))
    at = ob.data.color_attributes.get('Col') or ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', c.ravel())
    ob.data.color_attributes.active_color = at
    ob.data.color_attributes.render_color_index = 0


def set_weights(ob, weights):
    """weights: {bone: (n,) array}"""
    names = list(weights)
    w = np.stack([np.clip(weights[k], 0, None) for k in names], 1)
    # glTF 每頂點最多 4 根骨頭
    if w.shape[1] > 4:
        cut = np.sort(w, 1)[:, -4][:, None]
        w = np.where(w >= cut, w, 0)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    for i, k in enumerate(names):
        g = ob.vertex_groups.get(k) or ob.vertex_groups.new(name=k)
        for v in np.nonzero(w[:, i] > 1e-3)[0]:
            g.add([int(v)], float(w[v, i]), 'REPLACE')


def rigid(ob, bone):
    set_weights(ob, {bone: np.ones(len(ob.data.vertices))})


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 骨架
class Rig:
    def __init__(self, name, bones):
        """bones: [(name, head, tail, parent)]，父骨須排在前面"""
        arm = bpy.data.armatures.new(name)
        self.ob = bpy.data.objects.new(name, arm)
        bpy.context.collection.objects.link(self.ob)
        activate(self.ob)
        bpy.ops.object.mode_set(mode='EDIT')
        self.parent = {}
        self.head = {}
        self.order = []
        for n, h, t, p in bones:
            b = arm.edit_bones.new(n)
            b.head, b.tail = Vector(h), Vector(t)
            if p:
                b.parent = arm.edit_bones[p]
            self.parent[n] = p
            self.head[n] = Vector(h)
            self.order.append(n)
        bpy.ops.object.mode_set(mode='OBJECT')
        self.rest = {b.name: b.matrix_local.copy() for b in arm.bones}
        for pb in self.ob.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        self.ob.animation_data_create()

    def bind(self, *obs):
        for o in obs:
            o.parent = self.ob
            m = o.modifiers.new('Armature', 'ARMATURE')
            m.object = self.ob

    def pose(self):
        return Pose(self)

    def apply(self, pose):
        for n in self.order:
            pb = self.ob.pose.bones[n]
            L = pose.local.get(n)
            if L is None:
                pb.matrix_basis = Matrix.Identity(4)
                continue
            r = self.rest[n]
            pb.matrix_basis = r.inverted() @ L @ r

    def clip(self, name, seconds, fn, step=1, loop=False):
        """fn(t) -> Pose，t 由 0 到 1。loop 時最後一格等於第一格。"""
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        self.ob.animation_data.action = act
        n = max(1, round(seconds * FPS))
        prev = {}
        frames = list(range(0, n + 1, step))
        if frames[-1] != n:
            frames.append(n)
        for f in frames:
            t = f / n
            self.apply(fn(0.0 if (loop and f == n) else t))
            for b in self.order:
                pb = self.ob.pose.bones[b]
                q = pb.rotation_quaternion.copy()
                if b in prev and prev[b].dot(q) < 0:
                    q.negate()
                    pb.rotation_quaternion = q
                prev[b] = q
                pb.keyframe_insert('rotation_quaternion', frame=f)
                pb.keyframe_insert('location', frame=f)
                if b in SCALED:
                    pb.keyframe_insert('scale', frame=f)
        act.frame_range  # 觸發計算
        return act

    def show(self, action_name, frame):
        self.ob.animation_data.action = bpy.data.actions[action_name]
        bpy.context.scene.frame_set(int(frame))


SCALED = set()


def R(x=0, y=0, z=0):
    """依序繞 X、Y、Z（度，角色座標軸）"""
    return (Matrix.Rotation(math.radians(z), 4, 'Z')
            @ Matrix.Rotation(math.radians(y), 4, 'Y')
            @ Matrix.Rotation(math.radians(x), 4, 'X'))


def frame_from(a, b):
    """由主方向 a 與參考方向 b 建立正交座標系"""
    x = a.normalized()
    z = x.cross(b).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed()


class Pose:
    """每根骨頭存『相對父骨、在 rest 座標軸下』的變形矩陣 L。
    世界變形 D[b] = D[parent] @ L[b]。"""

    def __init__(self, rig):
        self.rig = rig
        self.local = {}

    def D(self, b):
        if b is None:
            return Matrix.Identity(4)
        return self.D(self.rig.parent[b]) @ self.local.get(b, Matrix.Identity(4))

    def rot(self, b, x=0, y=0, z=0, m=None, move=None, scale=None):
        h = self.rig.head[b]
        r = m.to_4x4() if m is not None else R(x, y, z)
        L = Matrix.Translation(h) @ r
        if scale is not None:
            L = L @ Matrix.Diagonal((*scale, 1))
        L = L @ Matrix.Translation(-h)
        if move is not None:
            L = Matrix.Translation(Vector(move)) @ L
        self.local[b] = L
        return self

    def pos(self, b, point=None):
        """骨頭 b（或其上 rest 點）目前的位置"""
        p = Vector(point) if point is not None else self.rig.head[b]
        return self.D(b) @ p

    def set_global_rot(self, b, G):
        """讓骨頭 b 的整體旋轉等於 G（3x3）"""
        Dp = self.D(self.rig.parent[b]).to_3x3().normalized()
        self.rot(b, m=(Dp.inverted() @ G))

    def ik(self, a, b, c, target, pole, rest_pole, end_rot=None):
        """兩節 IK：a-b-c，讓 c 的骨頭根部到 target，膝/肘朝 pole。"""
        rig = self.rig
        ha, hb, hc = rig.head[a], rig.head[b], rig.head[c]
        u, v = hb - ha, hc - hb
        H = self.D(rig.parent[a]) @ ha
        T = Vector(target)
        d = T - H
        l1, l2 = u.length, v.length
        dist = min(max(d.length, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995)
        dn = d.normalized()
        pole = Vector(pole)
        pv = (pole - dn * pole.dot(dn)).normalized()
        ca = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
        ca = max(-1, min(1, ca))
        K = H + dn * (l1 * ca) + pv * (l1 * math.sqrt(max(0, 1 - ca * ca)))
        E = H + dn * dist
        rp = Vector(rest_pole)
        # 用 pole 與肢體平面的法線定向，避免扭轉
        Ga = frame_from(K - H, pole) @ frame_from(u, rp).transposed()
        Gb = frame_from(E - K, pole) @ frame_from(v, rp).transposed()
        self.set_global_rot(a, Ga)
        self.set_global_rot(b, Gb)
        if end_rot is not None:
            self.set_global_rot(c, end_rot.to_3x3())
        return self


def lerp(a, b, t):
    return a + (b - a) * t


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def keys(t, *ks):
    """keys(t, (t0,v0), (t1,v1), ...) 平滑內插；v 可為數字或 tuple"""
    if t <= ks[0][0]:
        return ks[0][1]
    for (t0, v0), (t1, v1) in zip(ks, ks[1:]):
        if t <= t1:
            k = ease((t - t0) / (t1 - t0))
            if isinstance(v0, (tuple, list, Vector)):
                return tuple(lerp(a, b, k) for a, b in zip(v0, v1))
            return lerp(v0, v1, k)
    return ks[-1][1]


# ---------------------------------------------------------------- 算圖
def studio(bg=(0.93, 0.93, 0.92), res=(900, 700), floor=True):
    sc = bpy.context.scene
    ids = [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in ids else 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('W')
    sc.world = w
    w.use_nodes = True
    bgn = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bgn.inputs[0].default_value = (*bg, 1)
    bgn.inputs[1].default_value = 0.75
    made = []
    for rot, e in (((50, 0, -35), 2.4), ((60, 0, 140), 0.8)):
        l = bpy.data.lights.new('Sun', 'SUN')
        l.energy = e
        l.angle = 0.2
        o = bpy.data.objects.new('_Sun', l)
        o.rotation_euler = [math.radians(a) for a in rot]
        bpy.context.collection.objects.link(o)
        made.append(o)
    if floor:
        f = mesh_object('_Floor', [(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [(0, 1, 2, 3)],
                        material('_Floor', (0.85, 0.85, 0.84, 1), 1.0))
        made.append(f)
    cam = bpy.data.cameras.new('_Cam')
    co = bpy.data.objects.new('_Cam', cam)
    bpy.context.collection.objects.link(co)
    sc.camera = co
    made.append(co)
    return co, made


def shoot(cam, path, yaw=0, pitch=5, dist=8, target=(0, 0, 1), ortho=None, lens=50):
    """yaw=0 正面，90 看角色左側，180 背面"""
    t = Vector(target)
    a, p = math.radians(yaw), math.radians(pitch)
    d = Vector((math.sin(a) * math.cos(p), -math.cos(a) * math.cos(p), math.sin(p)))
    cam.location = t + d * dist
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = ortho
    else:
        cam.data.type = 'PERSP'
        cam.data.lens = lens
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def contact_sheet(paths, out, cols):
    """把多張 PNG 拼成一張"""
    ims = []
    for p in paths:
        im = bpy.data.images.load(p)
        w, h = im.size
        ims.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1])
        bpy.data.images.remove(im)
        os.remove(p)
    h, w, _ = ims[0].shape
    rows = (len(ims) + cols - 1) // cols
    sheet = np.ones((h * rows, w * cols, 4), dtype=np.float32)
    for i, im in enumerate(ims):
        r, c = divmod(i, cols)
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = im
    o = bpy.data.images.new('_sheet', w * cols, h * rows)
    o.pixels.foreach_set(sheet[::-1].ravel())
    o.filepath_raw = out
    o.file_format = 'PNG'
    o.save()
    bpy.data.images.remove(o)


# ---------------------------------------------------------------- 匯出
def export_glb(path, objects, anims=True):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
              export_apply=False, export_texcoords=True, export_normals=True,
              export_vertex_color='ACTIVE', export_all_vertex_colors=False,
              export_cameras=False, export_lights=False, export_extras=True)
    if anims:
        kw.update(export_animations=True, export_animation_mode='ACTIONS',
                  export_force_sampling=True, export_optimize_animation_size=True,
                  export_skins=True, export_def_bones=False, export_anim_slide_to_zero=True)
    else:
        kw.update(export_animations=False, export_skins=False)
    ok = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in ok})
    print('EXPORTED', path, os.path.getsize(path) // 1024, 'KB')


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)
