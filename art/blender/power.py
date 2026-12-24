"""
5맵 설원에서 처음 나오는 것의 3D 모델 (기획.md 4-1·5-2·6장): 발전기, 대공포, 비행형 괴물.
약속은 models.py 와 같다: 바닥 원점 = 칸 한가운데, 유닛 앞쪽은 +X, 건물 앞쪽은 -Y(화면 아래), 1 단위 = 1칸.
"""
import math

import common
from models import _pad, empty, part


def _box(root, material, loc, scale, bevel=0.03, rot=(0, 0, 0)):
    b = part('cube', material, loc=loc, scale=scale, rot=rot, parent=root)
    common.bevel(b, bevel, 2)
    return b


def generator(root):
    """발전기 (2x2): 굵은 원통 몸 + 빛나는 전기 코일 세 겹 + 사방 냉각판 + 앞 축전기 통 둘. 정제소(탱크)와 달리 둥글고 노랗게 빛난다"""
    _pad(root, 2.0)
    base = part('cyl', 'hull', vertices=16, loc=(0, 0.12, 0.2), scale=(0.62, 0.62, 0.14), parent=root)
    common.bevel(base, 0.03, 2)
    core = part('cyl', 'steel', vertices=16, loc=(0, 0.12, 0.62), scale=(0.42, 0.42, 0.32), parent=root)
    common.bevel(core, 0.03, 2)
    for z in (0.44, 0.62, 0.8):
        part('cyl', 'volt', vertices=20, loc=(0, 0.12, z), scale=(0.45, 0.45, 0.025), parent=root)
    part('cyl', 'armor_light', vertices=16, loc=(0, 0.12, 0.98), scale=(0.36, 0.36, 0.05), parent=root)
    # 꼭대기 방전 막대
    part('cyl', 'gun', vertices=8, loc=(0, 0.12, 1.12), scale=(0.05, 0.05, 0.12), parent=root)
    part('uv', 'volt', segments=10, ring_count=6, loc=(0, 0.12, 1.28), scale=(0.08, 0.08, 0.08), parent=root)
    # 냉각판 여섯
    for i in range(6):
        a = i / 6 * math.tau + math.pi / 6
        _box(root, 'armor', (math.cos(a) * 0.6, 0.12 + math.sin(a) * 0.6, 0.46), (0.16, 0.03, 0.26), 0.01, rot=(0, 0, a))
    # 앞 축전기 통과 노란 경고 띠
    for x in (-0.55, 0.55):
        part('cyl', 'armor', vertices=12, loc=(x, -0.62, 0.3), scale=(0.15, 0.15, 0.24), parent=root)
        part('cyl', 'volt', vertices=12, loc=(x, -0.62, 0.56), scale=(0.1, 0.1, 0.015), parent=root)
    part('cube', 'hazard_light', loc=(0, -0.79, 0.16), scale=(0.3, 0.02, 0.05), parent=root)
    # 굵은 전선
    for x in (-0.55, 0.55):
        part('cyl', 'suit', vertices=8, loc=(x * 0.55, -0.32, 0.18), scale=(0.035, 0.035, 0.32),
             rot=(math.pi / 2 - 0.3, 0, 0), parent=root)


def aa_gun(root):
    """대공포 (2x2): 육각 받침 + 돌아가는 받침대 + 하늘로 든 쌍열 포신 + 작은 조준 레이더. 포탑(낮은 포신)과 달리 포신이 높이 든다"""
    _pad(root, 2.0)
    base = part('cyl', 'hull', vertices=6, loc=(0, 0, 0.22), scale=(0.8, 0.8, 0.16), rot=(0, 0, math.pi / 6), parent=root)
    common.bevel(base, 0.04, 2)
    part('cyl', 'hazard', vertices=6, loc=(0, 0, 0.385), scale=(0.66, 0.66, 0.008), rot=(0, 0, math.pi / 6), parent=root)
    mount = part('cyl', 'armor', vertices=14, loc=(0, 0, 0.5), scale=(0.48, 0.48, 0.12), parent=root)
    common.bevel(mount, 0.03, 2)
    # 포신을 받는 몸 (화면 아래·위로 기울여 든다)
    _box(root, 'armor_light', (0, 0.05, 0.78), (0.3, 0.26, 0.18), 0.03)
    for x in (-0.15, 0.15):
        # 포신은 화면 위쪽(+Y)으로 기울여 든다: 축 방향 (0, sin 0.6, cos 0.6)
        barrel = part('cyl', 'gun', vertices=10, loc=(x, 0.2, 1.1), scale=(0.055, 0.055, 0.48),
                      rot=(-0.6, 0, 0), parent=root)
        common.flat_shading(barrel)
        part('cyl', 'steel_light', vertices=10, loc=(x, 0.47, 1.49), scale=(0.075, 0.075, 0.05), rot=(-0.6, 0, 0), parent=root)
        part('cyl', 'visor_orange', vertices=10, loc=(x, 0.49, 1.52), scale=(0.035, 0.035, 0.01), rot=(-0.6, 0, 0), parent=root)
    # 탄통과 조준 레이더
    _box(root, 'olive', (0.48, 0.3, 0.72), (0.14, 0.16, 0.12), 0.02)
    part('cyl', 'steel', vertices=8, loc=(-0.38, 0.32, 0.92), scale=(0.03, 0.03, 0.14), parent=root)
    part('uv', 'steel_light', segments=12, ring_count=6, loc=(-0.38, 0.32, 1.1), scale=(0.16, 0.16, 0.04),
         rot=(0.5, 0, 0), parent=root)
    part('cube', 'visor', loc=(0, -0.215, 0.8), scale=(0.16, 0.008, 0.03), parent=root)


def flyer(root):
    """
    비행형 괴물: 공중에 뜬 마디 진 몸 + 박쥐 같은 막 날개 둘 + 빛나는 꼬리 침. 그림자는 바닥(shadow_catcher)에 진다.
    떼거리와 같은 검붉은 껍질. 날개는 어깨 빈 객체에 매달아 pose_flap 이 위아래로 친다. 앞은 +X
    """
    lift = 0.95
    body = part('uv', 'carapace', segments=12, ring_count=6, loc=(0, 0, lift), scale=(0.24, 0.11, 0.09), parent=root)
    common.flat_shading(body)
    tail = part('uv', 'carapace', segments=10, ring_count=6, loc=(-0.3, 0, lift + 0.03), scale=(0.16, 0.07, 0.06), parent=root)
    common.flat_shading(tail)
    part('cone', 'monster_glow', vertices=6, radius1=0.04, radius2=0.0, depth=0.18, loc=(-0.5, 0, lift + 0.05),
         rot=(0, -math.pi / 2, 0), parent=root)
    head = part('uv', 'carapace_light', segments=8, ring_count=5, loc=(0.26, 0, lift - 0.02), scale=(0.09, 0.08, 0.07), parent=root)
    common.flat_shading(head)
    for side in (1, -1):
        part('uv', 'monster_eye', segments=6, ring_count=4, loc=(0.33, 0.04 * side, lift), scale=(0.022, 0.022, 0.022), parent=root)
        part('cone', 'bone', vertices=6, radius1=0.02, radius2=0.0, depth=0.1, loc=(0.36, 0.03 * side, lift - 0.07),
             rot=(0, math.pi / 2 + 0.4, 0.3 * side), parent=root)
    # 늘어진 다리 둘 (작게)
    for side in (1, -1):
        part('cyl', 'carapace_light', vertices=5, loc=(0.02, 0.06 * side, lift - 0.16), scale=(0.015, 0.015, 0.1),
             rot=(0.2 * side, 0.3, 0), parent=root)
    wings = []
    for side in (1, -1):
        shoulder = empty(f'wing{side}', loc=(0.04, 0.08 * side, lift + 0.05), parent=root)
        # 막: 납작한 타원 두 장 (앞이 길고 뒤가 짧게), 뼈대 셋
        part('uv', 'membrane', segments=12, ring_count=6, loc=(-0.02, 0.36 * side, 0), scale=(0.2, 0.36, 0.012),
             parent=shoulder)
        part('uv', 'membrane', segments=10, ring_count=6, loc=(-0.16, 0.24 * side, -0.01), scale=(0.14, 0.2, 0.01),
             parent=shoulder)
        for k, a in enumerate((0.15, -0.15, -0.5)):
            part('cyl', 'bone', vertices=5, loc=(math.sin(a) * 0.3, 0.3 * side * math.cos(a), 0.01),
                 scale=(0.012, 0.012, 0.32 - k * 0.05), rot=(math.pi / 2 * side, 0, -a * side), parent=shoulder)
        wings.append((shoulder, side))
    return {'wings': wings}


def pose_flap(rig, phase):
    """날갯짓: 어깨를 앞뒤 축(X)으로 위아래. phase 0 이면 날개를 반쯤 편 채"""
    swing = math.sin(phase * math.tau) * math.radians(38)
    for shoulder, side in rig['wings']:
        shoulder.rotation_euler = (swing * side, 0, 0)
