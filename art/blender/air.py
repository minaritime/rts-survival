"""
6맵 고원에서 처음 나오는 것의 3D 모델 (기획.md 5-1·6장, 2026-12-24): 비행장, 전투기, 폭격기.
약속은 models.py 와 같다: 바닥 원점 = 칸 한가운데, 유닛 앞쪽은 +X, 건물 앞쪽은 -Y(화면 아래), 1 단위 = 1칸.
비행 유닛은 떠 있는 판(lift=FLY_LIFT, 그림자는 바닥)과 폭풍에 내려앉은 판(lift=LANDED_LIFT, 받침다리)을 따로 찍는다.
"""
import math

import common
from models import _pad, part

# 떠 있는 높이 (칸, 찍을 때 1.5배로 키우므로 실제 약 1칸). 화면에서는 약 34px 위 (view/selection.ts AIR_LIFT 와 맞출 것)
FLY_LIFT = 0.7
LANDED_LIFT = 0.16


def _box(root, material, loc, scale, bevel=0.03, rot=(0, 0, 0)):
    b = part('cube', material, loc=loc, scale=scale, rot=rot, parent=root)
    common.bevel(b, bevel, 2)
    return b


def _wing(root, material, x, y, z, span, chord, sweep, thick=0.018):
    """한쪽 날개: 뒤로 젖힌 납작한 판 (y 쪽으로 span)"""
    side = math.copysign(1, y)
    w = part('cube', material, loc=(x - sweep / 2, y, z), scale=(chord, span, thick),
             rot=(0, 0, -side * math.atan2(sweep, span * 2)), parent=root)
    common.bevel(w, 0.01, 1)
    return w


def _skids(root, lift, spread, length):
    """내려앉은 판의 받침다리"""
    if lift > 0.5:
        return
    for y in (spread, -spread):
        part('cube', 'steel', loc=(0, y, 0.03), scale=(length, 0.015, 0.015), parent=root)
        for x in (length * 0.6, -length * 0.6):
            part('cube', 'gun', loc=(x, y, lift * 0.5), scale=(0.012, 0.012, lift * 0.5), parent=root)


def fighter(root, lift=FLY_LIFT):
    """전투기: 날렵한 동체 + 뒤로 젖힌 삼각 날개 + 꼬리 날개 둘 + 주황 분사구 둘 + 날개 끝 대공 미사일. 폭격기보다 작고 뾰족하다"""
    z = lift
    _box(root, 'armor_light', (0.02, 0, z), (0.36, 0.08, 0.06), 0.03)
    part('cone', 'armor_light', vertices=8, radius1=0.07, radius2=0.0, depth=0.22, loc=(0.47, 0, z),
         rot=(0, math.pi / 2, 0), parent=root)
    part('uv', 'visor', segments=10, ring_count=6, loc=(0.18, 0, z + 0.06), scale=(0.12, 0.05, 0.04), parent=root)
    for y in (0.17, -0.17):
        _wing(root, 'armor', -0.06, y, z - 0.01, 0.15, 0.17, 0.16)
        # 날개 끝 미사일
        part('cyl', 'steel', vertices=6, loc=(-0.06, y * 1.85, z - 0.04), scale=(0.015, 0.015, 0.11),
             rot=(0, math.pi / 2, 0), parent=root)
        part('cube', 'ember', loc=(0.06, y * 1.85, z - 0.04), scale=(0.012, 0.012, 0.012), parent=root)
        # 꼬리 날개
        part('cube', 'armor', loc=(-0.3, y * 0.4, z + 0.08), scale=(0.07, 0.008, 0.07), rot=(side_tilt(y), 0, 0), parent=root)
        # 분사구
        part('cyl', 'gun', vertices=10, loc=(-0.36, y * 0.35, z), scale=(0.035, 0.035, 0.04), rot=(0, math.pi / 2, 0), parent=root)
        part('cyl', 'visor_orange', vertices=10, loc=(-0.405, y * 0.35, z), scale=(0.024, 0.024, 0.01),
             rot=(0, math.pi / 2, 0), parent=root)
    _skids(root, lift, 0.09, 0.22)


def side_tilt(y):
    """꼬리 날개를 바깥으로 살짝 기울인다"""
    return math.copysign(0.35, y)


def bomber(root, lift=FLY_LIFT):
    """폭격기: 굵고 넓은 동체 + 곧은 큰 날개 + 엔진 넷 + 배 밑 노란 줄무늬 폭탄창 + 꼬리 하나. 전투기보다 크고 뭉툭하다"""
    z = lift
    _box(root, 'armor', (0, 0, z), (0.42, 0.13, 0.09), 0.05)
    _box(root, 'hull', (0.4, 0, z - 0.01), (0.09, 0.1, 0.07), 0.04)
    part('uv', 'visor', segments=10, ring_count=6, loc=(0.42, 0, z + 0.05), scale=(0.08, 0.08, 0.045), parent=root)
    # 폭탄창
    part('cube', 'hazard_light', loc=(-0.02, 0, z - 0.09), scale=(0.2, 0.08, 0.01), parent=root)
    for i in range(3):
        part('cube', 'gun', loc=(-0.14 + i * 0.12, 0, z - 0.1), scale=(0.035, 0.085, 0.006), parent=root)
    for y in (0.3, -0.3):
        _wing(root, 'armor_light', -0.02, y, z + 0.02, 0.2, 0.16, 0.05, 0.022)
        for k in (0.5, 1.15):
            ey = y * k * 0.85
            part('cyl', 'steel', vertices=10, loc=(0.02, ey, z - 0.02), scale=(0.045, 0.045, 0.12),
                 rot=(0, math.pi / 2, 0), parent=root)
            part('cyl', 'visor_orange', vertices=10, loc=(-0.105, ey, z - 0.02), scale=(0.03, 0.03, 0.008),
                 rot=(0, math.pi / 2, 0), parent=root)
        part('cube', 'ember', loc=(-0.02, y * 1.38, z + 0.03), scale=(0.015, 0.015, 0.01), parent=root)
    part('cube', 'armor_light', loc=(-0.38, 0, z + 0.12), scale=(0.09, 0.01, 0.1), parent=root)
    _box(root, 'armor', (-0.4, 0, z + 0.03), (0.06, 0.16, 0.012), 0.01)
    _skids(root, lift, 0.12, 0.3)


def fighter_landed(root):
    fighter(root, LANDED_LIFT)


def bomber_landed(root):
    bomber(root, LANDED_LIFT)


def airfield(root):
    """비행장 (3x3): 활주판(노란 유도선 + 유도등) + 둥근 지붕 격납고 + 관제탑(파란 유리). 공장(높은 상자)과 달리 낮고 넓다"""
    _pad(root, 3.0)
    _box(root, 'hull', (0, -0.2, 0.06), (1.4, 0.95, 0.05), 0.02)
    for x in (-1.0, -0.5, 0.0, 0.5, 1.0):
        part('cube', 'hazard_light', loc=(x, -0.55, 0.115), scale=(0.16, 0.025, 0.006), parent=root)
    for x in (-1.25, 1.25):
        for y in (-0.95, -0.15):
            part('cube', 'feed_on', loc=(x, y, 0.12), scale=(0.035, 0.035, 0.012), parent=root)
    # 격납고: 반원통 지붕
    hangar = part('cyl', 'armor', vertices=24, loc=(-0.35, 0.65, 0.12), scale=(0.62, 0.62, 0.62),
                  rot=(0, math.pi / 2, 0), parent=root)
    common.bevel(hangar, 0.02, 2)
    _box(root, 'hull', (-0.35, 0.65, 0.06), (0.66, 0.66, 0.07), 0.02)
    part('cube', 'gun', loc=(-0.35, 0.02, 0.36), scale=(0.5, 0.01, 0.28), parent=root)
    part('cube', 'hazard', loc=(-0.35, 0.0, 0.66), scale=(0.52, 0.02, 0.03), parent=root)
    # 지붕을 감싸는 갈비살 셋
    for x in (-0.8, -0.35, 0.1):
        part('cyl', 'armor_light', vertices=24, loc=(x, 0.65, 0.12), scale=(0.64, 0.64, 0.03),
             rot=(0, math.pi / 2, 0), parent=root)
    # 관제탑
    part('cyl', 'steel', vertices=10, loc=(0.95, 0.75, 0.55), scale=(0.13, 0.13, 0.5), parent=root)
    part('cyl', 'armor_light', vertices=12, loc=(0.95, 0.75, 1.1), scale=(0.24, 0.24, 0.08), parent=root)
    part('cyl', 'visor', vertices=12, loc=(0.95, 0.75, 1.22), scale=(0.22, 0.22, 0.06), parent=root)
    part('cyl', 'gun', vertices=8, loc=(0.95, 0.75, 1.36), scale=(0.02, 0.02, 0.1), parent=root)
    part('uv', 'ember', segments=8, ring_count=5, loc=(0.95, 0.75, 1.47), scale=(0.035, 0.035, 0.035), parent=root)
