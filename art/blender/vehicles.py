"""
차량과 차량 단계 건물의 3D 모델 (기획.md 5-1, 6장: 공장·차량 연구소·벙커·강화벽·정찰 차량·포격 전차).
약속은 models.py 와 같다: 바닥 원점 = 칸 한가운데, 유닛 앞쪽은 +X, 건물 앞쪽은 -Y(화면 아래), 1 단위 = 1칸.
"""
import math

import common
from models import _pad, empty, part


def _box(root, material, loc, scale, bevel=0.03, rot=(0, 0, 0)):
    b = part('cube', material, loc=loc, scale=scale, rot=rot, parent=root)
    common.bevel(b, bevel, 2)
    return b


# ---------- 건물 ----------
def factory(root):
    """공장 (3x3): 큰 조립동 + 노란 줄무늬 셔터 문 + 굴뚝 둘 + 천장 크레인. 병영(경사 지붕)과 윤곽이 다르게 평평하고 높다"""
    _pad(root, 3.0)
    _box(root, 'armor', (-0.1, 0.25, 0.6), (1.2, 0.95, 0.54), 0.04)
    _box(root, 'hull', (-0.1, 0.25, 1.18), (1.24, 0.99, 0.06))
    # 지붕 유리 등마루 둘 (안에서 용접하는 주황 빛)
    for x in (-0.65, 0.05):
        _box(root, 'armor_light', (x, 0.3, 1.29), (0.22, 0.8, 0.07), 0.02)
        part('cube', 'visor_orange', loc=(x, 0.3, 1.37), scale=(0.13, 0.7, 0.012), parent=root)
    # 굴뚝
    for y in (0.0, 0.75):
        part('cyl', 'steel', vertices=12, loc=(0.78, y, 1.5), scale=(0.17, 0.17, 0.34), parent=root)
        part('cyl', 'gun', vertices=12, loc=(0.78, y, 1.85), scale=(0.19, 0.19, 0.04), parent=root)
        part('cyl', 'ember', vertices=12, loc=(0.78, y, 1.89), scale=(0.1, 0.1, 0.01), parent=root)
    # 차량이 나오는 셔터 문: 가로 살 + 노란 문틀
    part('cube', 'gun', loc=(-0.25, -0.72, 0.46), scale=(0.66, 0.02, 0.4), parent=root)
    for i in range(5):
        part('cube', 'steel', loc=(-0.25, -0.75, 0.16 + i * 0.15), scale=(0.62, 0.015, 0.05), parent=root)
    for x in (-0.95, 0.45):
        part('cube', 'hazard_light', loc=(x, -0.76, 0.48), scale=(0.05, 0.04, 0.44), parent=root)
    part('cube', 'hazard_light', loc=(-0.25, -0.76, 0.93), scale=(0.75, 0.04, 0.04), parent=root)
    # 앞마당 유도등과 부품 상자
    for x in (-0.95, 0.45):
        part('cube', 'feed_on', loc=(x, -1.2, 0.14), scale=(0.04, 0.16, 0.015), parent=root)
    _box(root, 'rust', (1.02, -0.85, 0.3), (0.26, 0.26, 0.18), 0.02)
    part('cyl', 'gun', vertices=14, loc=(1.02, -0.85, 0.56), scale=(0.2, 0.2, 0.07), parent=root)
    part('cube', 'visor', loc=(0.85, -0.725, 0.75), scale=(0.18, 0.01, 0.05), parent=root)


def vehicle_lab(root):
    """차량 연구소 (2x2): 정비동 + 지붕 위 큰 톱니바퀴 + 앞에 내놓은 시험용 포신"""
    _pad(root, 2.0)
    _box(root, 'steel', (0, 0.25, 0.38), (0.82, 0.55, 0.32), 0.04)
    _box(root, 'hazard', (0, 0.25, 0.73), (0.85, 0.58, 0.035), 0.02)
    # 톱니바퀴 (눕혀서 위에서 잘 보이게)
    part('cyl', 'steel_light', vertices=20, loc=(-0.3, 0.3, 0.82), scale=(0.3, 0.3, 0.05), parent=root)
    for i in range(8):
        a = i / 8 * math.tau
        part('cube', 'steel_light', loc=(-0.3 + math.cos(a) * 0.34, 0.3 + math.sin(a) * 0.34, 0.82),
             scale=(0.07, 0.055, 0.05), rot=(0, 0, a), parent=root)
    part('cyl', 'visor_orange', vertices=16, loc=(-0.3, 0.3, 0.88), scale=(0.12, 0.12, 0.012), parent=root)
    # 계측 안테나 상자
    _box(root, 'armor', (0.45, 0.35, 0.86), (0.22, 0.24, 0.1), 0.02)
    part('cube', 'visor', loc=(0.45, 0.105, 0.87), scale=(0.17, 0.008, 0.04), parent=root)
    part('cube', 'visor_orange', loc=(0, -0.305, 0.58), scale=(0.75, 0.008, 0.02), parent=root)
    # 시험대 위 포신
    for x in (-0.5, 0.35):
        part('cube', 'gun', loc=(x, -0.62, 0.22), scale=(0.05, 0.1, 0.14), parent=root)
    part('cyl', 'steel_light', vertices=12, loc=(-0.05, -0.62, 0.42), scale=(0.085, 0.085, 0.62),
         rot=(0, math.pi / 2, 0), parent=root)
    part('cyl', 'gun', vertices=12, loc=(0.62, -0.62, 0.42), scale=(0.12, 0.12, 0.1), rot=(0, math.pi / 2, 0), parent=root)
    _box(root, 'olive', (-0.62, -0.62, 0.42), (0.13, 0.17, 0.15), 0.02)


def reinforced_wall(root):
    """강화벽 (1칸): 두꺼운 강철판 두 겹 + 볼트 + 푸른 빛 띠. 간이벽(녹슨 고철)과 한눈에 다르게 반듯하고 높다"""
    _pad(root, 1.0, 0.04, 'hull')
    _box(root, 'steel', (0, 0, 0.42), (0.47, 0.3, 0.38), 0.04)
    _box(root, 'steel_light', (0, -0.04, 0.44), (0.34, 0.31, 0.26), 0.03)
    _box(root, 'armor_light', (0, 0, 0.83), (0.48, 0.32, 0.05), 0.02)
    part('cube', 'visor', loc=(0, -0.36, 0.66), scale=(0.28, 0.006, 0.02), parent=root)
    for x in (-0.4, 0.4):
        for z in (0.2, 0.62):
            part('cyl', 'gun', vertices=6, loc=(x, -0.305, z), scale=(0.035, 0.035, 0.012), rot=(math.pi / 2, 0, 0), parent=root)


def bunker(root):
    """벙커 (2x2): 납작한 팔각 콘크리트 돔 + 사방 총안(어두운 틈) + 모래주머니 + 지붕 해치"""
    _pad(root, 2.0)
    base = part('cyl', 'crust', vertices=8, loc=(0, 0, 0.3), scale=(0.92, 0.92, 0.26), rot=(0, 0, math.pi / 8), parent=root)
    common.bevel(base, 0.05, 2)
    band = part('cyl', 'gun', vertices=8, loc=(0, 0, 0.63), scale=(0.84, 0.84, 0.1), rot=(0, 0, math.pi / 8), parent=root)
    common.flat_shading(band)
    # 총안 사이 기둥
    for i in range(8):
        a = i / 8 * math.tau + math.pi / 8
        _box(root, 'olive', (math.cos(a) * 0.8, math.sin(a) * 0.8, 0.63), (0.1, 0.13, 0.12), 0.02, rot=(0, 0, a))
        # 총안 안쪽 불빛 (앞에서 보이는 틈)
        b = i / 8 * math.tau
        part('cube', 'visor_orange', loc=(math.cos(b) * 0.78, math.sin(b) * 0.78, 0.62), scale=(0.01, 0.12, 0.018), rot=(0, 0, b), parent=root)
    roof = part('cyl', 'olive_light', vertices=8, loc=(0, 0, 0.81), scale=(0.76, 0.76, 0.09), rot=(0, 0, math.pi / 8), parent=root)
    common.bevel(roof, 0.05, 2)
    top = part('cyl', 'olive', vertices=8, loc=(0, 0, 0.94), scale=(0.48, 0.48, 0.06), rot=(0, 0, math.pi / 8), parent=root)
    common.bevel(top, 0.03, 2)
    part('cyl', 'steel', vertices=14, loc=(0, 0.05, 1.02), scale=(0.2, 0.2, 0.035), parent=root)
    part('cube', 'visor', loc=(0, 0.05, 1.06), scale=(0.1, 0.02, 0.008), parent=root)
    # 앞 모래주머니
    for i, x in enumerate((-0.6, -0.2, 0.2, 0.6)):
        part('uv', 'hide', segments=10, ring_count=6, loc=(x, -0.9 + abs(i - 1.5) * 0.05, 0.16), scale=(0.21, 0.1, 0.09), parent=root)
    part('cube', 'feed_on', loc=(0, -0.79, 0.4), scale=(0.16, 0.01, 0.018), parent=root)


def scout_tower(root):
    """정찰탑 (1칸, 12/24): 네 다리 철탑 + 위 감시 상자 + 기울어진 레이더 접시 + 푸른 감지등. 포탑보다 가늘고 훨씬 높다"""
    _pad(root, 1.0, 0.04, 'hull')
    # 네 다리: 위로 갈수록 안쪽으로 모인다
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg = part('cube', 'gun', loc=(sx * 0.24, sy * 0.24, 0.62), scale=(0.035, 0.035, 0.6),
                       rot=(sy * 0.13, -sx * 0.13, 0), parent=root)
            common.bevel(leg, 0.01, 1)
    # 가로대 두 층
    for z, r in ((0.42, 0.25), (0.86, 0.19)):
        for a in (0, math.pi / 2):
            part('cube', 'steel', loc=(0, 0, z), scale=(r, 0.02, 0.02) if a == 0 else (0.02, r, 0.02), parent=root)
    # 감시 상자와 난간
    _box(root, 'armor', (0, 0, 1.32), (0.27, 0.27, 0.12), 0.03)
    part('cube', 'visor', loc=(0, -0.275, 1.33), scale=(0.2, 0.008, 0.03), parent=root)
    _box(root, 'hull', (0, 0, 1.46), (0.3, 0.3, 0.025), 0.01)
    part('cube', 'visor_orange', loc=(0, -0.275, 1.23), scale=(0.24, 0.008, 0.012), parent=root)
    # 레이더 접시 (남쪽 위로 기울여 화면에서 잘 보이게) + 받침
    part('cyl', 'steel', vertices=10, loc=(0, 0.05, 1.56), scale=(0.04, 0.04, 0.09), parent=root)
    part('uv', 'steel_light', segments=16, ring_count=8, loc=(0, 0.02, 1.7), scale=(0.3, 0.3, 0.07),
         rot=(0.6, 0, 0), parent=root)
    part('cyl', 'visor', vertices=10, loc=(0, -0.04, 1.75), scale=(0.05, 0.05, 0.03), rot=(0.6, 0, 0), parent=root)
    # 꼭대기 감지등
    part('cyl', 'gun', vertices=8, loc=(0.2, 0.15, 1.62), scale=(0.012, 0.012, 0.16), parent=root)
    part('uv', 'visor', segments=8, ring_count=6, loc=(0.2, 0.15, 1.8), scale=(0.04, 0.04, 0.04), parent=root)


# ---------- 차량 (앞쪽 +X) ----------
def _wheel(root, x, y, r, width):
    part('cyl', 'suit', vertices=14, loc=(x, y, r), scale=(r, r, width), rot=(math.pi / 2, 0, 0), parent=root)
    part('cyl', 'steel_light', vertices=10, loc=(x, y + math.copysign(width, y), r), scale=(r * 0.45, r * 0.45, 0.012),
         rot=(math.pi / 2, 0, 0), parent=root)


def scout(root):
    """정찰 차량: 낮고 날렵한 바퀴 넷 경차 + 앞 전조등 + 위 기관총. 돌려줄 관절 없음"""
    for x in (0.3, -0.3):
        for y in (0.24, -0.24):
            _wheel(root, x, y, 0.14, 0.06)
    _box(root, 'hazard', (-0.02, 0, 0.23), (0.44, 0.17, 0.07), 0.03)
    _box(root, 'hazard_light', (0.26, 0, 0.3), (0.2, 0.15, 0.035), 0.02, rot=(0, 0.22, 0))
    _box(root, 'gun', (-0.06, 0, 0.36), (0.17, 0.14, 0.07), 0.03)
    part('cube', 'visor', loc=(0.12, 0, 0.37), scale=(0.012, 0.11, 0.035), rot=(0, -0.5, 0), parent=root)
    for y in (0.1, -0.1):
        part('cube', 'feed_on', loc=(0.46, y, 0.25), scale=(0.015, 0.035, 0.02), parent=root)
    # 뒤쪽 총좌
    part('cyl', 'steel', vertices=10, loc=(-0.24, 0, 0.42), scale=(0.07, 0.07, 0.05), parent=root)
    part('cyl', 'gun', vertices=8, loc=(0.0, 0, 0.5), scale=(0.028, 0.028, 0.24), rot=(0, math.pi / 2, 0), parent=root)
    _box(root, 'steel', (-0.22, 0, 0.5), (0.08, 0.06, 0.05), 0.015)
    part('cyl', 'gun', vertices=5, loc=(-0.4, 0.13, 0.46), scale=(0.008, 0.008, 0.2), parent=root)


def _tracks(root, wide=0.0):
    for y in (0.28 + wide, -0.28 - wide):
        t = part('cube', 'suit', loc=(0, y, 0.12), scale=(0.5, 0.1, 0.11), parent=root)
        common.bevel(t, 0.06, 3)
        for x in (-0.33, -0.11, 0.11, 0.33):
            part('cyl', 'steel', vertices=10, loc=(x, y + math.copysign(0.1, y), 0.11), scale=(0.075, 0.075, 0.012),
                 rot=(math.pi / 2, 0, 0), parent=root)
        _box(root, 'armor', (0, y, 0.245), (0.5, 0.11, 0.02), 0.01)


def _hull(root):
    _box(root, 'armor', (0, 0, 0.24), (0.46, 0.2, 0.09), 0.03)
    _box(root, 'armor_light', (0.36, 0, 0.26), (0.12, 0.19, 0.05), 0.02, rot=(0, 0.4, 0))
    for y in (0.12, -0.12):
        part('cube', 'visor', loc=(0.475, y, 0.23), scale=(0.01, 0.035, 0.015), parent=root)
    for y in (0.09, -0.09):
        part('cyl', 'gun', vertices=8, loc=(-0.47, y, 0.27), scale=(0.035, 0.035, 0.05), rot=(0, math.pi / 2, 0), parent=root)


def tank(root):
    """포격 전차 (이동): 궤도 차체 + 두 줄 포신 포탑. 돌려주는 'turret' 은 차체와 따로 돈다"""
    _tracks(root)
    _hull(root)
    t = empty('turret', loc=(-0.04, 0, 0.36), parent=root)
    _box(t, 'armor_light', (0, 0, 0.05), (0.24, 0.19, 0.08), 0.04)
    _box(t, 'armor', (-0.18, 0, 0.05), (0.1, 0.15, 0.06), 0.03)
    for y in (0.07, -0.07):
        part('cyl', 'gun', vertices=10, loc=(0.42, y, 0.06), scale=(0.035, 0.035, 0.22), rot=(0, math.pi / 2, 0), parent=t)
    part('cyl', 'steel', vertices=12, loc=(-0.05, 0.06, 0.145), scale=(0.07, 0.07, 0.02), parent=t)
    part('cube', 'ember', loc=(0.15, -0.1, 0.14), scale=(0.03, 0.03, 0.012), parent=t)
    return {'turret': t}


def tank_siege(root):
    """포격 전차 (고정 모드): 벌린 받침다리 넷 + 위로 든 굵은 외포신. 이동할 때와 윤곽이 확 다르게"""
    _tracks(root, wide=0.03)
    _hull(root)
    for sx in (1, -1):
        for sy in (1, -1):
            a = math.atan2(sy * 0.85, sx)
            part('cube', 'steel', loc=(sx * 0.46, sy * 0.46, 0.17), scale=(0.2, 0.05, 0.035), rot=(0, 0.35, a), parent=root)
            _box(root, 'hazard_light', (sx * 0.6, sy * 0.58, 0.035), (0.1, 0.1, 0.03), 0.015)
    t = empty('turret', loc=(-0.02, 0, 0.36), parent=root)
    _box(t, 'armor_light', (-0.04, 0, 0.09), (0.26, 0.23, 0.12), 0.04)
    _box(t, 'armor', (-0.25, 0, 0.1), (0.1, 0.19, 0.1), 0.03)
    tilt = math.pi / 2 - 0.42
    part('cyl', 'steel', vertices=12, loc=(0.27, 0, 0.27), scale=(0.095, 0.095, 0.16), rot=(0, tilt, 0), parent=t)
    part('cyl', 'gun', vertices=12, loc=(0.52, 0, 0.38), scale=(0.065, 0.065, 0.3), rot=(0, tilt, 0), parent=t)
    part('cyl', 'steel_light', vertices=12, loc=(0.78, 0, 0.497), scale=(0.09, 0.09, 0.05), rot=(0, tilt, 0), parent=t)
    part('cube', 'ember', loc=(0.02, -0.12, 0.215), scale=(0.05, 0.03, 0.012), parent=t)
    return {'turret': t}
