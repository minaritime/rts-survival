"""
9맵 빙하에서 처음 나오는 것의 3D 모델 (기획.md 4-1·5-1·5-2·6장): 결정 광맥, 결정 채굴기, 고등 연구소, 중장 보행기, 자폭형, 우두머리.
약속은 models.py 와 같다: 바닥 원점 = 칸 한가운데, 유닛 앞쪽은 +X, 건물 앞쪽은 -Y(화면 아래), 1 단위 = 1칸.
"""
import math

import common
from models import _monster_leg, _pad, empty, part


def _box(root, material, loc, scale, bevel=0.03, rot=(0, 0, 0)):
    b = part('cube', material, loc=loc, scale=scale, rot=rot, parent=root)
    common.bevel(b, bevel, 2)
    return b


def _shard(root, x, y, h, r, lean_x, lean_y):
    """보라 결정 기둥 하나 (육각 뿔기둥 + 뾰족한 끝)"""
    col = part('cyl', 'shard', vertices=6, loc=(x, y, h / 2), scale=(r, r, h / 2), rot=(lean_x, lean_y, 0), parent=root)
    common.flat_shading(col)
    tip_z = h + r * 0.9
    tip = part('cone', 'shard', vertices=6, radius1=r, radius2=0.0, depth=r * 1.8,
               loc=(x + math.sin(lean_y) * h * 0.5, y - math.sin(lean_x) * h * 0.5, tip_z), rot=(lean_x, lean_y, 0), parent=root)
    common.flat_shading(tip)


def crystal_vein(root):
    """결정 광맥 (2x2): 얼음 덮인 돌 둔덕에서 비스듬히 솟은 보라 결정 기둥 여럿. 미네랄(작은 파란 결정)보다 크고 빛난다"""
    mound = part('uv', 'rock', segments=12, ring_count=6, loc=(0, 0, 0.0), scale=(0.95, 0.85, 0.28), parent=root)
    common.flat_shading(mound)
    part('uv', 'ice', segments=10, ring_count=6, loc=(0.25, -0.2, 0.08), scale=(0.5, 0.4, 0.16), parent=root)
    spots = [(0.0, 0.1, 0.95, 0.15, 0.1, -0.1), (-0.35, -0.15, 0.65, 0.12, -0.25, -0.3), (0.35, 0.25, 0.7, 0.11, 0.3, 0.25),
             (0.25, -0.35, 0.5, 0.1, -0.35, 0.3), (-0.3, 0.35, 0.55, 0.1, 0.35, -0.25), (0.05, -0.45, 0.35, 0.08, -0.4, 0.0)]
    for x, y, h, r, lx, ly in spots:
        _shard(root, x, y, h, r, lx, ly)


def crystal_extractor(root):
    """결정 채굴기 (2x2): 광맥을 덮는 네 다리 틀 + 가운데로 내려 꽂은 굴착 기둥 + 보라 빛 저장 통 둘"""
    _pad(root, 2.0)
    for x in (-0.7, 0.7):
        for y in (-0.6, 0.7):
            _box(root, 'hull', (x, y, 0.45), (0.08, 0.08, 0.42), 0.02)
    _box(root, 'armor', (0, 0.05, 0.92), (0.82, 0.74, 0.1), 0.03)
    # 굴착 기둥
    part('cyl', 'steel', vertices=12, loc=(0, 0.05, 0.6), scale=(0.18, 0.18, 0.4), parent=root)
    part('cone', 'gun', vertices=10, radius1=0.16, radius2=0.0, depth=0.3, loc=(0, 0.05, 0.12), rot=(math.pi, 0, 0), parent=root)
    for z in (0.4, 0.62, 0.84):
        part('cyl', 'shard', vertices=12, loc=(0, 0.05, z), scale=(0.2, 0.2, 0.02), parent=root)
    # 위 기계실
    _box(root, 'armor_light', (0, 0.15, 1.15), (0.42, 0.36, 0.16), 0.03)
    part('cube', 'visor', loc=(0, -0.215, 1.15), scale=(0.22, 0.008, 0.04), parent=root)
    # 결정 저장 통 (앞쪽 양옆)
    for x in (-0.5, 0.5):
        tank = part('cyl', 'steel_light', vertices=12, loc=(x, -0.55, 0.36), scale=(0.17, 0.17, 0.26), parent=root)
        common.bevel(tank, 0.02, 1)
        part('cyl', 'shard', vertices=12, loc=(x, -0.55, 0.44), scale=(0.175, 0.175, 0.06), parent=root)
    part('cube', 'hazard_light', loc=(0, -0.8, 0.16), scale=(0.3, 0.02, 0.05), parent=root)


def advanced_lab(root):
    """고등 연구소 (2x2): 층진 각진 몸 + 꼭대기 보라 결정이 든 유리 돔 + 옆 안테나 둘. 다른 연구소(파란 돔)와 색으로 나눈다"""
    _pad(root, 2.0)
    _box(root, 'hull', (0, 0.1, 0.3), (0.82, 0.72, 0.24), 0.04)
    _box(root, 'armor', (0, 0.15, 0.68), (0.6, 0.52, 0.16), 0.04)
    part('cube', 'shard', loc=(0, -0.38, 0.68), scale=(0.5, 0.01, 0.03), parent=root)
    part('cyl', 'steel', vertices=16, loc=(0, 0.2, 0.92), scale=(0.36, 0.36, 0.08), parent=root)
    dome = part('uv', 'visor', segments=16, ring_count=8, loc=(0, 0.2, 1.0), scale=(0.32, 0.32, 0.26), parent=root)
    common.flat_shading(dome)
    _shard(root, 0.0, 0.2, 0.26, 0.07, 0.0, 0.0)
    for x in (-0.62, 0.62):
        part('cyl', 'gun', vertices=8, loc=(x, 0.5, 0.9), scale=(0.025, 0.025, 0.36), parent=root)
        part('uv', 'shard', segments=8, ring_count=5, loc=(x, 0.5, 1.28), scale=(0.05, 0.05, 0.05), parent=root)
    # 앞 문과 계단
    _box(root, 'steel_light', (0, -0.66, 0.24), (0.22, 0.06, 0.18), 0.02)
    part('cube', 'visor', loc=(0, -0.725, 0.34), scale=(0.12, 0.006, 0.03), parent=root)


def walker(root):
    """
    중장 보행기: 두 다리로 걷는 큰 병기. 넓은 몸통 + 양옆 쌍열 포 + 등의 보라 결정 동력통 + 앞 바이저. 앞은 +X.
    다리는 엉덩이 빈 객체에 매달아 pose_stride 가 앞뒤로 흔든다
    """
    hips = []
    for side in (1, -1):
        hip = empty(f'hip{side}', loc=(0, 0.2 * side, 0.62), parent=root)
        part('cyl', 'hull', vertices=8, loc=(0, 0, -0.16), scale=(0.07, 0.07, 0.18), parent=hip)
        _box(hip, 'armor', (0.02, 0, -0.34), (0.1, 0.07, 0.08), 0.02)
        part('cyl', 'steel', vertices=8, loc=(0, 0, -0.46), scale=(0.055, 0.055, 0.14), parent=hip)
        _box(hip, 'hull', (0.06, 0, -0.6), (0.16, 0.09, 0.03), 0.015)
        hips.append((hip, 0 if side > 0 else 1))
    # 몸통
    _box(root, 'hull', (0, 0, 0.72), (0.3, 0.26, 0.1), 0.03)
    _box(root, 'armor', (0.02, 0, 0.9), (0.28, 0.24, 0.12), 0.04)
    _box(root, 'armor_light', (0.24, 0, 0.92), (0.06, 0.18, 0.08), 0.02)
    part('cube', 'visor', loc=(0.305, 0, 0.94), scale=(0.006, 0.13, 0.025), parent=root)
    # 양옆 쌍열 포
    for side in (1, -1):
        _box(root, 'steel', (0.04, 0.32 * side, 0.9), (0.12, 0.07, 0.07), 0.02)
        for dz in (0.03, -0.03):
            part('cyl', 'gun', vertices=8, loc=(0.28, 0.32 * side, 0.9 + dz), scale=(0.022, 0.022, 0.2),
                 rot=(0, math.pi / 2, 0), parent=root)
    # 등의 결정 동력통
    part('cyl', 'steel_light', vertices=10, loc=(-0.24, 0, 1.0), scale=(0.1, 0.1, 0.14), parent=root)
    part('cyl', 'shard', vertices=10, loc=(-0.24, 0, 1.08), scale=(0.105, 0.105, 0.04), parent=root)
    part('cyl', 'gun', vertices=6, loc=(-0.3, 0.12, 1.12), scale=(0.015, 0.015, 0.12), parent=root)
    return {'hips': hips}


def pose_stride(rig, phase):
    """두 다리 걷기: 엉덩이를 Y 축(좌우)으로 번갈아 앞뒤. phase 0 이면 서 있기"""
    swing = math.sin(phase * math.tau) * math.radians(22)
    for hip, group in rig['hips']:
        hip.rotation_euler = (0, swing if group == 0 else -swing, 0)


def exploder(root):
    """자폭형: 짧은 다리 넷 위에 주황빛으로 부푼 주머니를 진 작은 벌레. 금이 간 껍질 사이로 빛이 샌다. 앞은 +X"""
    sac = part('uv', 'blast', segments=12, ring_count=8, loc=(-0.05, 0, 0.3), scale=(0.2, 0.17, 0.16), parent=root)
    common.flat_shading(sac)
    for x in (0.04, -0.12):
        part('cyl', 'carapace', vertices=10, loc=(x, 0, 0.3), scale=(0.025, 0.175, 0.165), rot=(0, math.pi / 2, 0), parent=root)
    head = part('uv', 'carapace_light', segments=8, ring_count=5, loc=(0.2, 0, 0.2), scale=(0.08, 0.08, 0.06), parent=root)
    common.flat_shading(head)
    for side in (1, -1):
        part('uv', 'monster_eye', segments=6, ring_count=4, loc=(0.26, 0.04 * side, 0.23), scale=(0.02, 0.02, 0.02), parent=root)
    legs = []
    for i, x in enumerate((0.1, -0.12)):
        for side in (1, -1):
            hip = _monster_leg(root, f'leg{i}{side}', x, side, 0.16, 0.02, 'carapace', 0.18)
            legs.append((hip, (i + (0 if side > 0 else 1)) % 2))
    return {'legs': legs}


def boss(root):
    """
    우두머리: 큰 몸 + 등의 거대한 뼈 가시 줄 + 앞으로 내민 두 내려찍는 팔(낫) + 빛나는 금. 돌진형보다 훨씬 크고 높다. 앞은 +X
    """
    body = part('uv', 'carapace', segments=14, ring_count=8, loc=(0, 0, 0.62), scale=(0.62, 0.42, 0.34), parent=root)
    common.flat_shading(body)
    rear = part('uv', 'carapace', segments=12, ring_count=8, loc=(-0.55, 0, 0.55), scale=(0.4, 0.34, 0.28), parent=root)
    common.flat_shading(rear)
    for i, x in enumerate((0.3, 0.05, -0.2, -0.45)):
        part('cone', 'bone', vertices=6, radius1=0.08, radius2=0.0, depth=0.42 - i * 0.05, loc=(x, 0, 1.0 - i * 0.05),
             rot=(0, -0.35, 0), parent=root)
        part('uv', 'monster_glow', segments=6, ring_count=4, loc=(x, 0, 0.86 - i * 0.04), scale=(0.05, 0.3, 0.05), parent=root)
    head = part('uv', 'carapace_light', segments=10, ring_count=6, loc=(0.66, 0, 0.6), scale=(0.24, 0.26, 0.2), parent=root)
    common.flat_shading(head)
    for side in (1, -1):
        part('uv', 'monster_eye', segments=6, ring_count=4, loc=(0.82, 0.12 * side, 0.68), scale=(0.04, 0.04, 0.04), parent=root)
        # 내려찍는 팔: 어깨에서 앞으로, 끝이 낫
        part('cyl', 'carapace_light', vertices=6, loc=(0.6, 0.38 * side, 0.7), scale=(0.06, 0.06, 0.3),
             rot=(0, math.pi / 2 - 0.5, 0.3 * side), parent=root)
        part('cone', 'bone', vertices=6, radius1=0.07, radius2=0.0, depth=0.45, loc=(0.92, 0.44 * side, 0.45),
             rot=(0, math.pi / 2 + 0.9, 0.2 * side), parent=root)
    legs = []
    for i, x in enumerate((0.3, -0.05, -0.45)):
        for side in (1, -1):
            hip = _monster_leg(root, f'leg{i}{side}', x, side, 0.32, 0.07, 'carapace', 0.52)
            legs.append((hip, (i + (0 if side > 0 else 1)) % 2))
    return {'legs': legs}
