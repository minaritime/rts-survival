"""
지도 한 장 전체(바닥 + 절벽 + 괴물 입구)를 찍는다.
  blender -b -P render_terrain.py -- <지도 .ts 파일> <출력.png> [샘플 수] [테마]
테마: rock(기본, 바위 절벽) / forest(2맵 숲: # 칸이 빽빽한 침엽수, 바닥은 이끼 낀 흙) / lake(4맵 호숫가: 숲 + ~ 깊은 물 + , 얕은 여울)
     / snow(5맵 설원: 푸르스름한 눈밭 + # 칸은 눈 덮인 얼음 바위)
     / highland(6맵 고원: 메마른 황토 들판 + # 칸은 붉은 사암 절벽)
     / desert(7맵 사막: 누런 모래 + # 칸은 옅은 황갈색 바위)
     / mountain(8맵 산악: 잿빛 돌밭 + # 칸은 기본 바위 산)

칸 (c, r) 은 Blender 늘리기 전 좌표로 x ∈ [c, c+1], y ∈ [-(r+1), -r] (r 이 클수록 남쪽).
장면은 남북으로 늘려 찍으므로(common.STRETCH_Y) 바닥 칸이 그림에서 정확히 TILE_PX 정사각형이 된다.
절벽 바위는 윗면이 그 칸에 맞도록 남쪽으로 h·cos45 만큼 밀어 놓는다. 그러면 앞면이 남쪽 칸으로 조금 내려온다.
"""
import math
import os
import random
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import common  # noqa: E402

def read_rows(ts_path):
    text = open(ts_path, encoding='utf-8').read()
    rows = re.findall(r"^\s*'([^']*)',\s*$", text, flags=re.MULTILINE)
    if not rows or any(len(r) != len(rows[0]) for r in rows):
        raise ValueError(f'지도 줄을 못 읽음: {ts_path}')
    return rows


def link(nt, out_socket, in_socket):
    nt.links.new(out_socket, in_socket)


def socket(sockets, name, kind):
    return next(s for s in sockets if s.name == name and s.type == kind)


# 테마마다 바닥 색: (바탕 어두운 색, 바탕 밝은 색, 얼룩 색)
GROUND_COLORS = {
    'rock': ((0.008, 0.01, 0.016, 1), (0.035, 0.038, 0.048, 1), (0.07, 0.055, 0.042, 1)),
    # 숲: 검푸른 흙 + 이끼 얼룩 (밤 숲이라 어둡게, 유닛이 묻히지 않을 만큼)
    'forest': ((0.008, 0.012, 0.01, 1), (0.03, 0.042, 0.03, 1), (0.03, 0.06, 0.03, 1)),
    # 호숫가: 숲보다 조금 밝고 축축한 모래 얼룩
    'lake': ((0.01, 0.013, 0.012, 1), (0.034, 0.042, 0.036, 1), (0.06, 0.055, 0.04, 1)),
    # 설원: 푸르스름한 눈 + 바람에 쓸려 드러난 얼음 얼룩 (흰 유닛이 묻히지 않게 아주 밝게는 안 함)
    'snow': ((0.16, 0.18, 0.22, 1), (0.38, 0.41, 0.47, 1), (0.2, 0.25, 0.32, 1)),
    # 고원: 메마른 황토 + 바람에 쓸린 모래 얼룩 (유닛이 묻히지 않게 어둡게)
    'highland': ((0.04, 0.025, 0.012, 1), (0.13, 0.08, 0.038, 1), (0.15, 0.1, 0.05, 1)),
    # 사막: 고원보다 누렇고 밝은 모래 + 바람 자국 (그래도 유닛이 묻히지 않게)
    'desert': ((0.085, 0.052, 0.014, 1), (0.25, 0.165, 0.05, 1), (0.31, 0.21, 0.07, 1)),
    # 산악: 잿빛 돌밭 + 이끼 낀 얼룩 (밤이 있는 판이라 너무 어둡지 않게)
    'mountain': ((0.025, 0.026, 0.028, 1), (0.085, 0.086, 0.088, 1), (0.075, 0.08, 0.06, 1)),
    # 빙하: 설원보다 푸르고 매끈한 얼음 + 군데군데 쌓인 눈 얼룩, 얼음 금이 보이게 (밤이 있는 판이라 아주 밝게는 안 함)
    'glacier': ((0.08, 0.13, 0.2, 1), (0.22, 0.3, 0.4, 1), (0.36, 0.4, 0.46, 1)),
    # 늪: 검푸른 진흙 + 이끼 얼룩 (물웅덩이가 많아 땅은 어둡게, 유닛이 묻히지 않게 너무 검게는 안 함)
    'swamp': ((0.018, 0.026, 0.014, 1), (0.06, 0.075, 0.035, 1), (0.05, 0.09, 0.03, 1)),
    # 화산: 검은 화산재 + 붉게 그을린 얼룩 (용암이 밝으니 땅은 어둡게)
    'volcano': ((0.014, 0.012, 0.011, 1), (0.05, 0.042, 0.038, 1), (0.09, 0.035, 0.018, 1)),
    # 폐광: 다져진 흙바닥 + 녹슨 광석 가루 얼룩 (밤이 있는 굴이라 너무 검게는 안 함)
    'mine': ((0.03, 0.022, 0.016, 1), (0.1, 0.075, 0.055, 1), (0.13, 0.06, 0.03, 1)),
    # 폐허: 금 간 잿빛 포석 + 먼지·이끼 얼룩 (밤이 있는 판이라 너무 어둡게는 안 함)
    'ruins': ((0.05, 0.048, 0.045, 1), (0.14, 0.13, 0.12, 1), (0.07, 0.085, 0.05, 1)),
    # 침략(14맵): 해 질 녘 메마른 풀밭 + 붉은 흙 얼룩 (괴물 무리가 사냥하는 들판)
    'steppe': ((0.03, 0.028, 0.012, 1), (0.1, 0.092, 0.04, 1), (0.1, 0.045, 0.025, 1)),
}

# 테마마다 사암 절벽 색 (없으면 기본 바위)
SAND_ROCK = {
    'highland': (0.16, 0.085, 0.045),
    'desert': (0.26, 0.15, 0.06),
    # 화산: 검은 현무암
    'volcano': (0.035, 0.03, 0.03),
    # 폐광: 갈색 도는 굴 벽 바위
    'mine': (0.06, 0.045, 0.035),
    # 폐허: 무너진 잿빛 돌벽
    'ruins': (0.1, 0.095, 0.09),
    # 침략: 붉은 갈색 고원 절벽
    'steppe': (0.11, 0.065, 0.045),
}


def ground_material(theme='rock'):
    dark, light, dust_color = GROUND_COLORS[theme]
    m = bpy.data.materials.new('ground')
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    nt = m.node_tree
    nodes = nt.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.95

    coord = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.18
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.62
    link(nt, coord.outputs['Object'], noise.inputs['Vector'])

    # 1층: 어두운 현무암 바탕 (작은 무늬로 얼룩덜룩)
    noise.inputs['Scale'].default_value = 0.6
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = dark
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = light
    link(nt, noise.outputs['Fac'], ramp.inputs['Fac'])

    # 2층: 먼지 낀 갈색 얼룩 (경계가 또렷한 덩어리)
    dust_noise = nodes.new('ShaderNodeTexNoise')
    dust_noise.inputs['Scale'].default_value = 0.22
    dust_noise.inputs['Detail'].default_value = 3.0
    link(nt, coord.outputs['Object'], dust_noise.inputs['Vector'])
    dust_mask = nodes.new('ShaderNodeValToRGB')
    dust_mask.color_ramp.elements[0].position = 0.55
    dust_mask.color_ramp.elements[1].position = 0.62
    link(nt, dust_noise.outputs['Fac'], dust_mask.inputs['Fac'])
    dust = nodes.new('ShaderNodeMix')
    dust.data_type = 'RGBA'
    link(nt, dust_mask.outputs['Color'], socket(dust.inputs, 'Factor', 'VALUE'))
    link(nt, ramp.outputs['Color'], socket(dust.inputs, 'A', 'RGBA'))
    socket(dust.inputs, 'B', 'RGBA').default_value = dust_color

    # 3층: 균열 (어둡게 곱하기)
    cracks = nodes.new('ShaderNodeTexVoronoi')
    cracks.feature = 'DISTANCE_TO_EDGE'
    cracks.inputs['Scale'].default_value = 0.8
    cracks.inputs['Randomness'].default_value = 1.0
    link(nt, coord.outputs['Object'], cracks.inputs['Vector'])
    crack_ramp = nodes.new('ShaderNodeValToRGB')
    crack_ramp.color_ramp.elements[0].position = 0.0
    # 옅게 (진하면 큰 판처럼 보임). 눈밭은 더 옅게 (타일 바닥처럼 보이지 않게)
    faint = {'snow': 0.9, 'glacier': 0.75}.get(theme, 0.62)
    crack_ramp.color_ramp.elements[0].color = (faint, faint, faint, 1)
    crack_ramp.color_ramp.elements[1].position = 0.012
    crack_ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    link(nt, cracks.outputs['Distance'], crack_ramp.inputs['Fac'])

    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    socket(mix.inputs, 'Factor', 'VALUE').default_value = 1.0
    link(nt, socket(dust.outputs, 'Result', 'RGBA'), socket(mix.inputs, 'A', 'RGBA'))
    link(nt, crack_ramp.outputs['Color'], socket(mix.inputs, 'B', 'RGBA'))
    link(nt, socket(mix.outputs, 'Result', 'RGBA'), bsdf.inputs['Base Color'])

    # 요철: 잔무늬 + 균열이 파인 것
    fine = nodes.new('ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = 7.0
    fine.inputs['Detail'].default_value = 6.0
    link(nt, coord.outputs['Object'], fine.inputs['Vector'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.5
    link(nt, fine.outputs['Fac'], bump.inputs['Height'])
    crack_bump = nodes.new('ShaderNodeBump')
    crack_bump.inputs['Strength'].default_value = 0.6
    link(nt, crack_ramp.outputs['Color'], crack_bump.inputs['Height'])
    link(nt, bump.outputs['Normal'], crack_bump.inputs['Normal'])
    link(nt, crack_bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def rock_material():
    m = common.material('cliff', (0.05, 0.05, 0.06), roughness=0.85)
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.4
    link(nt, coord.outputs['Object'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.015, 0.015, 0.02, 1)
    ramp.color_ramp.elements[1].color = (0.075, 0.068, 0.072, 1)
    link(nt, noise.outputs['Fac'], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def add_mesh_object(name, bm, material, parent):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(material)
    for poly in mesh.polygons:
        poly.use_smooth = False
    return obj


def rough_boulder(bm, center, radius_xy, height, rng, jitter=0.06):
    """각진 바위 하나: 정이십면체를 납작하게 하고 꼭짓점을 흔든다"""
    mat = Matrix.Translation(center) @ Matrix.Diagonal((radius_xy, radius_xy * rng.uniform(0.85, 1.1), height, 1))
    made = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=mat)
    for v in made['verts']:
        v.co += Vector((rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter)))


CLIFF_HEIGHT = 0.7


def rock_slab(bm, cx, cy, h, rng):
    """칸 하나를 꽉 채우는 바위 판. 이웃 칸 판과 살짝 겹쳐 끊김 없는 벽이 된다. 윗면만 울퉁불퉁"""
    mat = Matrix.Translation((cx, cy, h / 2)) @ Matrix.Diagonal((0.56, 0.56, h / 2, 1))
    made = bmesh.ops.create_cube(bm, size=2.0, matrix=mat)
    for v in made['verts']:
        if v.co.z > h * 0.5:
            v.co += Vector((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.1)))


def build_cliffs(rows, root, rng, snow=False, sand=None):
    """# 칸 바위 절벽. snow 면 푸른 얼음 바위 + 꼭대기마다 눈 더미, sand(색)이면 그 색 사암"""
    bm = bmesh.new()
    caps = bmesh.new()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch != '#':
                continue
            h = CLIFF_HEIGHT * rng.uniform(0.9, 1.1)
            slab_h = h * 0.55
            # 받침 판 윗면을 그 칸에 맞추려고 남쪽으로 미는 양 (그 위 바위는 칸보다 살짝 솟아도 됨).
            # 전체 높이 h 로 계산하면 벽이 1.6칸 두께로 보이고 앞면이 남쪽 칸 한가운데를 넘는다
            shift = slab_h * common.HEIGHT_TO_SCREEN
            cx = c + 0.5
            cy = -(r + 0.5) - shift
            rock_slab(bm, cx, cy, slab_h, rng)
            # 받침 위에 크기가 제각각인 뾰족한 바위를 겹겹이 (평평한 돌바닥처럼 보이지 않게)
            rough_boulder(bm, Vector((cx, cy, h * 0.45)), rng.uniform(0.45, 0.6), h * rng.uniform(0.45, 0.7), rng, 0.12)
            for _ in range(rng.randint(3, 5)):
                rough_boulder(bm, Vector((cx + rng.uniform(-0.45, 0.45), cy + rng.uniform(-0.45, 0.45), h * 0.5)),
                              rng.uniform(0.18, 0.38), h * rng.uniform(0.25, 0.6), rng, 0.08)
            if snow:
                # 칸을 거의 덮는 낮은 눈 더미 둘: 옆 칸과 이어져 능선 전체에 눈이 쌓인 것처럼, 바위 끝이 군데군데 뚫고 나옴
                for _ in range(2):
                    rough_boulder(caps, Vector((cx + rng.uniform(-0.25, 0.25), cy + rng.uniform(-0.25, 0.25), h * 0.62)),
                                  rng.uniform(0.45, 0.62), h * rng.uniform(0.12, 0.2), rng, 0.1)
    if snow:
        add_mesh_object('snow_caps', caps, common.material('snow_cap', (0.62, 0.66, 0.74), roughness=0.8), root)
        return add_mesh_object('cliffs', bm, common.material('ice_rock', (0.06, 0.09, 0.14), metallic=0.1, roughness=0.35), root)
    if sand:
        return add_mesh_object('cliffs', bm, common.material('sandstone', sand, roughness=0.85), root)
    return add_mesh_object('cliffs', bm, rock_material(), root)


TREE_HEIGHT = 1.5


def build_forest(rows, root, rng):
    """
    숲 테마의 # 칸: 어두운 흙 받침 + 칸마다 침엽수 2~3그루 (줄기 + 겹친 원뿔 셋).
    절벽처럼 나무 아래쪽을 남쪽으로 밀어 윗부분(잎)이 그 칸 위에 오게 한다. 가장자리 바닥에는 빛나는 버섯을 조금
    """
    soil, trunks, leaves, glow = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch != '#':
                continue
            cx, cy = c + 0.5, -(r + 0.5)
            bmesh.ops.create_cube(soil, size=2.0, matrix=Matrix.Translation((cx, cy, 0.005))
                                  @ Matrix.Diagonal((0.52, 0.52, 0.005, 1)))
            # 뒤(북)에서 앞(남)으로: 앞 나무가 뒤 나무를 덮어 빽빽해 보이게
            for oy in (0.3, -0.05, -0.35):
                for _ in range(rng.randint(1, 2)):
                    h = TREE_HEIGHT * rng.uniform(0.75, 1.15)
                    # 나무 그림의 가운데(잎 절반 높이)가 그 칸에 오도록 밑동을 남쪽으로 민다
                    shift = h * 0.4 * common.HEIGHT_TO_SCREEN
                    tx = cx + rng.uniform(-0.38, 0.38)
                    ty = cy + oy + rng.uniform(-0.1, 0.1) - shift
                    tree(trunks, leaves, tx, ty, h, rng)
            # 숲 가장자리(아래가 빈 땅)에만 빛나는 버섯 (어두운 SF 숲의 분위기)
            below = rows[r + 1][c] if r + 1 < len(rows) else '#'
            if below != '#' and rng.random() < 0.25:
                for _ in range(rng.randint(1, 3)):
                    s = rng.uniform(0.03, 0.05)
                    rough_boulder(glow, Vector((cx + rng.uniform(-0.4, 0.4), cy - 0.45, s * 0.5)), s, s * 0.6, rng, 0.01)
    add_mesh_object('forest_soil', soil, common.material('soil', (0.01, 0.014, 0.01), roughness=0.95), root)
    add_mesh_object('trunks', trunks, common.material('trunk', (0.035, 0.022, 0.015), roughness=0.9), root)
    add_mesh_object('leaves', leaves, leaf_material(), root)
    add_mesh_object('fungus', glow, common.material('fungus', (0.0, 0.2, 0.18), roughness=0.4, emission=(0.1, 1.0, 0.8),
                                                    emission_strength=2.5), root)


def tree(trunks, leaves, tx, ty, h, rng):
    """침엽수 하나: 줄기 + 아래가 넓은 원뿔 셋"""
    bmesh.ops.create_cone(trunks, cap_ends=True, segments=6, radius1=0.06, radius2=0.04, depth=h * 0.3,
                          matrix=Matrix.Translation((tx, ty, h * 0.15)))
    width = rng.uniform(0.32, 0.42)
    for z0, frac in ((0.18, 1.0), (0.42, 0.75), (0.64, 0.48)):
        depth = h * 0.4
        made = bmesh.ops.create_cone(leaves, cap_ends=True, segments=7, radius1=width * frac, radius2=0.0, depth=depth,
                                     matrix=Matrix.Translation((tx, ty, h * z0 + depth / 2))
                                     @ Matrix.Rotation(rng.uniform(0, math.tau), 4, 'Z'))
        for v in made['verts']:
            v.co += Vector((rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), rng.uniform(-0.02, 0.02)))


def leaf_material():
    """잎: 검푸른 초록에 얼룩 (나무마다 같은 색이면 한 덩어리 판처럼 보임)"""
    m = common.material('leaves', (0.02, 0.05, 0.03), roughness=0.8)
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.9
    link(nt, coord.outputs['Object'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.008, 0.025, 0.018, 1)
    ramp.color_ramp.elements[1].color = (0.04, 0.085, 0.045, 1)
    link(nt, noise.outputs['Fac'], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def water_material(name, dark, light, roughness, ripple):
    """수면: 큰 얼룩(두 빛깔) + 잔물결 요철. ripple = 요철 세기"""
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    nt = m.node_tree
    nodes = nt.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = roughness
    coord = nodes.new('ShaderNodeTexCoord')
    patches = nodes.new('ShaderNodeTexNoise')
    patches.inputs['Scale'].default_value = 0.35
    patches.inputs['Detail'].default_value = 4.0
    link(nt, coord.outputs['Object'], patches.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*light, 1)
    link(nt, patches.outputs['Fac'], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], bsdf.inputs['Base Color'])
    # 잔물결: 한쪽으로 늘린 무늬 (바람 방향)
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1.0, 3.5, 1.0)
    link(nt, coord.outputs['Object'], mapping.inputs['Vector'])
    waves = nodes.new('ShaderNodeTexNoise')
    waves.inputs['Scale'].default_value = 2.2
    waves.inputs['Detail'].default_value = 5.0
    link(nt, mapping.outputs['Vector'], waves.inputs['Vector'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = ripple
    link(nt, waves.outputs['Fac'], bump.inputs['Height'])
    link(nt, bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def lava_material():
    """용암: 검게 굳은 껍질 사이로 밝은 주황이 빛나는 얼룩 (스스로 빛남)"""
    m = bpy.data.materials.new('lava')
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    nt = m.node_tree
    nodes = nt.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.6
    coord = nodes.new('ShaderNodeTexCoord')
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.9
    noise.inputs['Detail'].default_value = 6.0
    link(nt, coord.outputs['Object'], noise.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.4
    ramp.color_ramp.elements[0].color = (0.06, 0.012, 0.004, 1)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (1.0, 0.32, 0.04, 1)
    link(nt, noise.outputs['Fac'], ramp.inputs['Fac'])
    link(nt, ramp.outputs['Color'], bsdf.inputs['Base Color'])
    link(nt, ramp.outputs['Color'], socket(bsdf.inputs, 'Emission Color', 'RGBA'))
    socket(bsdf.inputs, 'Emission Strength', 'VALUE').default_value = 2.2
    return m


def build_water(rows, root, rng, theme='lake'):
    """
    ~ 칸 = 깊은 물 (검푸르고 매끈한 수면), , 칸 = 마른 여울 (젖은 모래 + 얕은 물웅덩이 + 징검돌).
    물이 차오른 모습은 게임 화면이 여울 위에 물빛을 덮어 그린다 (view/floodDraw.ts)
    """
    deep, shallow, stones, glow = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            cx, cy = c + 0.5, -(r + 0.5)
            if ch == '~':
                bmesh.ops.create_cube(deep, size=2.0, matrix=Matrix.Translation((cx, cy, 0.012))
                                      @ Matrix.Diagonal((0.5, 0.5, 0.004, 1)))
                # 물가(옆이 뭍) 칸에는 빛나는 물풀을 조금
                near_land = any(rows[r + dr][c + dc] not in '~,' for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1))
                                if 0 <= r + dr < len(rows) and 0 <= c + dc < len(row))
                if near_land and theme != 'volcano' and rng.random() < 0.3:
                    s = rng.uniform(0.03, 0.05)
                    rough_boulder(glow, Vector((cx + rng.uniform(-0.4, 0.4), cy + rng.uniform(-0.4, 0.4), 0.02)), s, s * 0.4, rng, 0.01)
            elif ch == ',':
                bmesh.ops.create_cube(shallow, size=2.0, matrix=Matrix.Translation((cx, cy, 0.008))
                                      @ Matrix.Diagonal((0.5, 0.5, 0.003, 1)))
                for _ in range(rng.randint(2, 4)):
                    s = rng.uniform(0.06, 0.13)
                    rough_boulder(stones, Vector((cx + rng.uniform(-0.38, 0.38), cy + rng.uniform(-0.38, 0.38), s * 0.25)),
                                  s, s * 0.5, rng)
    # 늪은 탁한 이끼 물 (맑은 호수처럼 파랗게 뜨지 않게)
    dark, light = ((0.006, 0.012, 0.006), (0.02, 0.035, 0.015)) if theme == 'swamp' else ((0.003, 0.012, 0.035), (0.01, 0.04, 0.08))
    deep_mat = lava_material() if theme == 'volcano' else water_material('deep_water', dark, light, 0.08, 0.35)
    add_mesh_object('deep_water', deep, deep_mat, root)
    # 여울: 젖은 모래와 얕은 물이 섞인 빛 (깊은 물보다 훨씬 밝아 건널 수 있는 길로 읽히게)
    # 늪 = 진흙, 화산 = 식어 굳은 용암 (검은 판), 그 밖 = 젖은 모래
    ford_dark, ford_light = {
        'swamp': ((0.025, 0.024, 0.014), (0.04, 0.05, 0.028)),
        'volcano': ((0.02, 0.016, 0.014), (0.07, 0.035, 0.02)),
    }.get(theme, ((0.05, 0.05, 0.04), (0.07, 0.11, 0.12)))
    add_mesh_object('ford', shallow, water_material('ford', ford_dark, ford_light, 0.3, 0.2), root)
    add_mesh_object('ford_stones', stones, rock_material(), root)
    add_mesh_object('water_glow', glow, common.material('water_glow', (0.0, 0.15, 0.2), roughness=0.4, emission=(0.1, 0.8, 1.0),
                                                        emission_strength=2.0), root)


def build_pebbles(rows, root, rng, density=0.35):
    """빈 땅에 작은 돌을 흩어 놓아 바닥이 밋밋하지 않게"""
    bm = bmesh.new()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch != '.' or rng.random() > density:
                continue
            for _ in range(rng.randint(1, 3)):
                s = rng.uniform(0.03, 0.09)
                center = Vector((c + rng.uniform(0.1, 0.9), -(r + rng.uniform(0.1, 0.9)), s * 0.3))
                rough_boulder(bm, center, s, s * 0.6, rng)
    return add_mesh_object('pebbles', bm, rock_material(), root)


def build_entrances(rows, root):
    """괴물 입구: 어두운 금속 판 위에 붉게 빛나는 줄 3개"""
    plate = common.material('hazard_plate', (0.05, 0.03, 0.03), metallic=0.6, roughness=0.5)
    glow = common.material('hazard', (0.3, 0.0, 0.0), roughness=0.4, emission=(1.0, 0.05, 0.02), emission_strength=1.4)
    plates, strips = bmesh.new(), bmesh.new()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch not in 'NEW':
                continue
            cx, cy = c + 0.5, -(r + 0.5)
            bmesh.ops.create_cube(plates, size=2.0,
                                  matrix=Matrix.Translation((cx, cy, 0.015)) @ Matrix.Diagonal((0.48, 0.48, 0.015, 1)))
            for i in (-1, 0, 1):  # 입구 방향과 나란한 줄
                along_x = ch == 'N'
                off = i * 0.27
                pos = (cx + off, cy, 0.035) if along_x else (cx, cy + off, 0.035)
                size = (0.05, 0.4, 0.01) if along_x else (0.4, 0.05, 0.01)
                bmesh.ops.create_cube(strips, size=2.0, matrix=Matrix.Translation(pos) @ Matrix.Diagonal((*size, 1)))
    add_mesh_object('entrance_plates', plates, plate, root)
    return add_mesh_object('entrances', strips, glow, root)


def main():
    args = common.script_args()
    ts_path, out = args[0], args[1]
    samples = int(args[2]) if len(args) > 2 else 24
    theme = args[3] if len(args) > 3 else 'rock'
    rows = read_rows(ts_path)
    width, height = len(rows[0]), len(rows)
    rng = random.Random(42)

    common.reset_scene(samples=samples)
    bpy.context.scene.render.film_transparent = False
    common.add_lights()
    root = common.stretch_root(stretch=True)

    bpy.ops.mesh.primitive_plane_add(size=1, location=(width / 2, -height / 2, 0))
    ground = bpy.context.active_object
    ground.scale = (width + 2, height + 2, 1)
    # 무늬는 물체 자기 좌표로 계산하므로, 키운 크기를 굳혀야 1 단위 = 1칸 이 된다
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ground.parent = root
    ground.data.materials.append(ground_material(theme))

    if theme in ('forest', 'lake', 'swamp'):
        build_forest(rows, root, rng)
    else:
        build_cliffs(rows, root, rng, snow=theme in ('snow', 'glacier'), sand=SAND_ROCK.get(theme))
    if any(ch in '~,' for row in rows for ch in row):
        build_water(rows, root, rng, theme)
    build_pebbles(rows, root, rng, 0.1 if theme in ('snow', 'glacier') else 0.35)
    build_entrances(rows, root)

    common.add_camera(width / 2, -height / 2, width, height, stretch=True)
    # ART_CROP="x0,y0,x1,y1" (0~1, 왼쪽 아래 기준): 고치는 동안 일부만 빨리 찍기
    crop = os.environ.get('ART_CROP')
    if crop:
        # 잘린 그림이 게임용 지형(public/...)을 덮어쓰지 않게 이름을 바꾼다
        stem, ext = os.path.splitext(out)
        out = f'{stem}.crop{ext}'
        x0, y0, x1, y1 = (float(v) for v in crop.split(','))
        render = bpy.context.scene.render
        render.use_border = True
        render.use_crop_to_border = True
        render.border_min_x, render.border_min_y, render.border_max_x, render.border_max_y = x0, y0, x1, y1
    if out.lower().endswith('.jpg'):
        # 지형은 투명한 곳이 없으니 JPEG 로 (PNG 는 약 9MB, JPEG 는 약 1MB)
        settings = bpy.context.scene.render.image_settings
        settings.file_format = 'JPEG'
        settings.color_mode = 'RGB'
        settings.quality = 90
    common.render_to(out)


main()
