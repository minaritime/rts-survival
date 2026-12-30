"""
침략 모드 (2026-12-27): 내가 괴물 편. 사냥꾼(일꾼 자리), 괴물 건물 넷(둥지·진화 굴·횃대·영양 주머니)과 고치,
그리고 적(사람 편)만 짓는 정화 장치·중계탑.
약속은 models.py 와 같다: 바닥 원점 = 칸 한가운데, 유닛 앞쪽은 +X, 건물 앞쪽은 -Y(화면 아래), 1 단위 = 1칸.
"""
import math

import common
from models import _monster_leg, _pad, part


def _blob(root, material, loc, scale, segments=12, rings=8, rot=(0, 0, 0)):
    b = part('uv', material, segments=segments, ring_count=rings, loc=loc, scale=scale, rot=rot, parent=root)
    common.flat_shading(b)
    return b


def _box(root, material, loc, scale, bevel=0.03, rot=(0, 0, 0)):
    b = part('cube', material, loc=loc, scale=scale, rot=rot, parent=root)
    common.bevel(b, bevel, 2)
    return b


def _spike(root, x, y, z, h, r, lean_x=0.0, lean_y=0.0, material='bone'):
    part('cone', material, vertices=6, radius1=r, radius2=0.0, depth=h, loc=(x, y, z + h / 2),
         rot=(lean_x, lean_y, 0), parent=root)


# ---------- 유닛 ----------
def hunter(root):
    """
    사냥꾼: 들짐승을 잡아 고기를 둥지로 나르는 일꾼 괴물. 싸우는 괴물(검붉은 껍질)과 갈리게 황토색 껍질,
    등에 크게 부푼 고기 주머니(빛나는 띠), 앞으로 벌린 큰 뼈 집게턱. 앞은 +X
    """
    _blob(root, 'hunter_shell', (0.02, 0, 0.26), (0.26, 0.15, 0.1))
    # 등의 고기 주머니: 몸보다 크게 부풀어 실루엣이 둥근 혹처럼 보인다
    _blob(root, 'flesh', (-0.1, 0, 0.34), (0.19, 0.16, 0.12))
    for x in (-0.03, -0.18):
        part('cyl', 'hunter_shell_dark', vertices=10, loc=(x, 0, 0.36), scale=(0.025, 0.18, 0.14), rot=(0, math.pi / 2, 0),
             parent=root)
    part('torus', 'monster_glow', major_radius=0.13, minor_radius=0.012, loc=(-0.1, 0, 0.45), parent=root)
    _blob(root, 'hunter_shell', (0.27, 0, 0.27), (0.11, 0.1, 0.08), segments=10, rings=6)
    for side in (1, -1):
        part('uv', 'monster_eye', segments=6, ring_count=4, loc=(0.35, 0.05 * side, 0.32), scale=(0.022, 0.022, 0.022),
             parent=root)
        # 집게턱: 앞으로 뻗었다가 안으로 굽은 뼈 둘
        part('cyl', 'bone', vertices=6, loc=(0.45, 0.09 * side, 0.24), scale=(0.026, 0.026, 0.1),
             rot=(0, math.pi / 2, -0.35 * side), parent=root)
        part('cone', 'bone', vertices=6, radius1=0.028, radius2=0.0, depth=0.14, loc=(0.56, 0.055 * side, 0.24),
             rot=(0, math.pi / 2, 0.7 * side), parent=root)
    legs = []
    for i, x in enumerate((0.13, 0.0, -0.14)):
        for side in (1, -1):
            hip = _monster_leg(root, f'leg{i}{side}', x, side, 0.22, 0.022, 'hunter_shell_dark', 0.24)
            legs.append((hip, (i + (0 if side > 0 else 1)) % 2))
    return {'legs': legs}


# ---------- 괴물 건물 ----------
def _flesh_floor(root, rx, ry):
    """건물 아래 깔린 살 바닥 (크립): 칸 밖으로 조금 번진 납작한 검붉은 막"""
    _blob(root, 'creep', (0, 0, -0.03), (rx, ry, 0.06), segments=16, rings=6)


def nest(root):
    """
    둥지 (3x3): 껍질 판이 겹겹이 덮인 커다란 둔덕 + 앞쪽의 빛나는 입구 + 등의 붉은 심장 + 둘레의 뼈 가시.
    괴물을 낳고 고기를 받는 본진
    """
    _flesh_floor(root, 1.55, 1.5)
    _blob(root, 'carapace', (0, 0.1, 0.35), (1.25, 1.15, 0.7), segments=16, rings=10)
    for a in range(6):
        t = a / 6 * math.tau
        _blob(root, 'carapace_light', (math.cos(t) * 0.75, 0.1 + math.sin(t) * 0.68, 0.62), (0.42, 0.34, 0.26),
              rot=(0, 0, t))
    _blob(root, 'flesh', (0, 0.15, 1.0), (0.38, 0.36, 0.3))
    _blob(root, 'monster_glow', (0, 0.15, 1.18), (0.18, 0.17, 0.12), segments=10, rings=6)
    # 앞 입구: 빛나는 구멍 + 둘레 이빨
    part('cyl', 'monster_glow', vertices=14, loc=(0, -1.0, 0.32), scale=(0.34, 0.06, 0.26), rot=(math.pi / 2, 0, 0),
         parent=root)
    for a in range(7):
        t = math.pi * (a / 6)
        _spike(root, math.cos(t) * 0.42, -1.05, 0.12 + math.sin(t) * 0.3, 0.18, 0.04, lean_x=math.pi / 2 + 0.3)
    for a in range(8):
        t = a / 8 * math.tau + 0.3
        _spike(root, math.cos(t) * 1.3, math.sin(t) * 1.25, 0.0, 0.5, 0.07, lean_x=-math.sin(t) * 0.5,
               lean_y=math.cos(t) * 0.5)


def den(root):
    """진화 굴 (2x2): 땅에 반쯤 묻힌 갈비뼈 굴 + 안에서 새어 나오는 산성 빛. 큰 괴물을 열어 준다"""
    _flesh_floor(root, 1.05, 1.0)
    _blob(root, 'carapace', (0, 0.1, 0.2), (0.8, 0.75, 0.42), segments=14, rings=8)
    _blob(root, 'acid', (0, -0.55, 0.22), (0.3, 0.2, 0.16), segments=10, rings=6)
    for i, x in enumerate((-0.45, -0.15, 0.15, 0.45)):
        part('torus', 'bone', major_radius=0.45, minor_radius=0.04, loc=(x, 0.05, 0.2),
             rot=(0, math.pi / 2, 0), parent=root)
    for x, y in ((-0.6, 0.55), (0.6, 0.55), (0.0, 0.7)):
        _spike(root, x, y, 0.2, 0.45, 0.06)


def roost(root):
    """횃대 (2x2): 높이 솟은 뼈 기둥 셋 + 사이에 걸린 검붉은 막. 나는 괴물이 깃드는 곳"""
    _flesh_floor(root, 1.0, 0.95)
    _blob(root, 'carapace', (0, 0, 0.12), (0.7, 0.65, 0.26))
    spots = ((-0.4, 0.3, 1.5, 0.12), (0.45, 0.25, 1.25, 0.1), (0.0, -0.35, 1.05, 0.1))
    for x, y, h, lean in spots:
        part('cyl', 'bone', vertices=7, loc=(x, y, h / 2), scale=(0.07, 0.07, h / 2), rot=(lean, -lean, 0), parent=root)
        _blob(root, 'carapace_light', (x, y, h), (0.14, 0.14, 0.1), segments=8, rings=5)
        part('uv', 'monster_eye', segments=6, ring_count=4, loc=(x, y - 0.12, h), scale=(0.03, 0.03, 0.03), parent=root)
    # 기둥 사이 막
    _blob(root, 'membrane', (0.02, 0.07, 0.95), (0.42, 0.04, 0.3), segments=10, rings=6, rot=(0, 0, 0.2))
    _blob(root, 'membrane', (-0.2, -0.05, 0.8), (0.04, 0.32, 0.25), segments=10, rings=6, rot=(0, 0, 0.5))


def sac(root):
    """영양 주머니 (2x2): 부푼 살 주머니 셋 + 빛나는 핏줄. 무리를 더 거느리게 한다 (보급)"""
    _flesh_floor(root, 0.95, 0.9)
    for x, y, r in ((-0.3, 0.15, 0.42), (0.35, 0.2, 0.36), (0.05, -0.3, 0.34)):
        _blob(root, 'flesh', (x, y, r * 0.8), (r, r * 0.95, r * 0.9))
        part('torus', 'monster_glow', major_radius=r * 0.8, minor_radius=0.015, loc=(x, y, r * 0.9),
             rot=(0.3, 0.2, 0), parent=root)
    _spike(root, -0.05, 0.05, 0.6, 0.3, 0.05)


def cocoon(root, size):
    """괴물 건물을 짓는 중: 크기에 맞춘 껍질 알 무더기 + 안에서 비치는 빛"""
    _flesh_floor(root, size * 0.48, size * 0.46)
    n = 3 if size < 3 else 5
    for i in range(n):
        t = i / n * math.tau
        r = 0.0 if i == 0 else size * 0.22
        _blob(root, 'carapace_light', (math.cos(t) * r, math.sin(t) * r, size * 0.15), (size * 0.2, size * 0.18, size * 0.2))
        part('uv', 'monster_glow', segments=6, ring_count=4, loc=(math.cos(t) * r, math.sin(t) * r - size * 0.16, size * 0.17),
             scale=(size * 0.05, size * 0.02, size * 0.05), parent=root)


# ---------- 적(사람 편) 전용 건물 ----------
def purifier(root):
    """
    정화 장치 (4x4): 적 본진 한가운데의 거대한 탑. 넓은 받침 + 네 귀퉁이 받침 기둥 + 가운데 탑 + 꼭대기의 푸른 흰빛 고리.
    다 되면 지도를 쓸어버리는 물결을 쏜다 (finale 'purge'). 늘 적 것이라 적 그림으로만 찍는다
    """
    _pad(root, 4.0)
    _box(root, 'armor', (0, 0, 0.2), (1.7, 1.7, 0.18), 0.05)
    for x in (-1.35, 1.35):
        for y in (-1.35, 1.35):
            _box(root, 'hull', (x, y, 0.7), (0.22, 0.22, 0.55), 0.04)
            part('cube', 'purge', loc=(x, y - 0.225, 0.95), scale=(0.12, 0.01, 0.05), parent=root)
            part('cyl', 'steel', vertices=8, loc=(x * 0.55, y * 0.55, 1.1), scale=(0.05, 0.05, 0.75),
                 rot=(-y * 0.55, x * 0.55, 0), parent=root)
    tower = part('cyl', 'armor_light', vertices=12, loc=(0, 0, 1.2), scale=(0.62, 0.62, 1.0), parent=root)
    common.bevel(tower, 0.03, 1)
    for z in (0.6, 1.2, 1.8):
        part('cyl', 'purge', vertices=24, loc=(0, 0, z), scale=(0.64, 0.64, 0.035), parent=root)
    part('cyl', 'hull', vertices=12, loc=(0, 0, 2.35), scale=(0.4, 0.4, 0.2), parent=root)
    part('torus', 'purge', major_radius=0.75, minor_radius=0.06, loc=(0, 0, 2.6), parent=root)
    part('uv', 'purge', segments=16, ring_count=10, loc=(0, 0, 2.75), scale=(0.28, 0.28, 0.28), parent=root)
    part('cube', 'hazard_light', loc=(0, -1.88, 0.3), scale=(0.8, 0.02, 0.06), parent=root)


def relay(root):
    """중계탑 (2x2): 정화 장치에 힘을 보태는 안테나 탑. 받침 + 격자 기둥 + 꼭대기 푸른 흰빛 접시"""
    _pad(root, 2.0)
    _box(root, 'armor', (0, 0, 0.22), (0.7, 0.7, 0.18), 0.04)
    for x in (-0.3, 0.3):
        for y in (-0.3, 0.3):
            part('cyl', 'steel', vertices=6, loc=(x * 0.6, y * 0.6, 1.0), scale=(0.035, 0.035, 0.75),
                 rot=(-y * 0.25, x * 0.25, 0), parent=root)
    for z in (0.7, 1.15):
        part('cube', 'steel_light', loc=(0, 0, z), scale=(0.2, 0.2, 0.02), parent=root)
    part('cyl', 'purge', vertices=8, loc=(0, 0, 1.0), scale=(0.05, 0.05, 0.7), parent=root)
    part('cone', 'armor_light', vertices=16, radius1=0.45, radius2=0.1, depth=0.18, loc=(0, -0.08, 1.85),
         rot=(-0.5, 0, 0), parent=root)
    part('uv', 'purge', segments=10, ring_count=6, loc=(0, -0.25, 1.95), scale=(0.08, 0.08, 0.08), parent=root)
    part('cube', 'visor', loc=(0, -0.715, 0.25), scale=(0.3, 0.008, 0.04), parent=root)
