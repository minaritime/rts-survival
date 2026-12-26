"""
11맵 화산 (2026-12-26): 최종 유닛 강철 거인.
모델 크기 단위는 다른 유닛과 같고, render_sprites.py 가 크게 찍는다 (4x4칸 그림).
"""
import math

from glacier import _box
from models import empty, part


def titan(root):
    """
    강철 거인: 네 다리로 걷는 거대한 포대. 낮고 넓은 차체 + 위의 둥근 포탑에 굵은 주포 하나 + 등의 보라 결정 동력로 둘.
    앞은 +X. 다리는 엉덩이 빈 객체에 매달아 pose_quad 가 대각선끼리 번갈아 흔든다
    """
    hips = []
    for i, x in enumerate((0.26, -0.26)):
        for side in (1, -1):
            hip = empty(f'hip{i}{side}', loc=(x, 0.3 * side, 0.6), parent=root)
            # 넓게 벌린 허벅지 → 무릎 → 굵은 발
            part('cyl', 'hull', vertices=8, loc=(0, 0.08 * side, -0.1), scale=(0.075, 0.075, 0.16), rot=(0.5 * side, 0, 0), parent=hip)
            _box(hip, 'armor', (0, 0.15 * side, -0.24), (0.11, 0.08, 0.08), 0.02)
            part('cyl', 'steel', vertices=8, loc=(0, 0.16 * side, -0.4), scale=(0.06, 0.06, 0.16), parent=hip)
            _box(hip, 'hull', (0.02, 0.16 * side, -0.57), (0.15, 0.12, 0.035), 0.015)
            hips.append((hip, (i + (0 if side > 0 else 1)) % 2))
    # 차체: 낮고 넓은 판 두 겹 + 앞 바이저 띠
    _box(root, 'hull', (0, 0, 0.66), (0.46, 0.34, 0.1), 0.04)
    _box(root, 'armor', (-0.02, 0, 0.8), (0.42, 0.3, 0.08), 0.04)
    _box(root, 'armor_light', (0.38, 0, 0.78), (0.06, 0.24, 0.07), 0.02)
    part('cube', 'visor', loc=(0.445, 0, 0.8), scale=(0.006, 0.18, 0.02), parent=root)
    # 포탑과 주포
    part('cyl', 'steel', vertices=12, loc=(0.04, 0, 0.94), scale=(0.24, 0.24, 0.08), parent=root)
    _box(root, 'armor', (0.06, 0, 1.06), (0.2, 0.17, 0.08), 0.04)
    part('cyl', 'gun', vertices=10, loc=(0.52, 0, 1.08), scale=(0.055, 0.055, 0.36), rot=(0, math.pi / 2, 0), parent=root)
    part('cyl', 'steel', vertices=10, loc=(0.9, 0, 1.08), scale=(0.075, 0.075, 0.05), rot=(0, math.pi / 2, 0), parent=root)
    part('cyl', 'shard', vertices=10, loc=(0.93, 0, 1.08), scale=(0.04, 0.04, 0.01), rot=(0, math.pi / 2, 0), parent=root)
    # 등의 결정 동력로 둘 + 열 빼는 관
    for side in (1, -1):
        part('cyl', 'steel_light', vertices=10, loc=(-0.3, 0.16 * side, 0.94), scale=(0.09, 0.09, 0.1), parent=root)
        part('cyl', 'shard', vertices=10, loc=(-0.3, 0.16 * side, 1.02), scale=(0.095, 0.095, 0.035), parent=root)
        part('cyl', 'gun', vertices=6, loc=(-0.42, 0.26 * side, 1.0), scale=(0.018, 0.018, 0.14), parent=root)
    return {'hips': hips}


def pose_quad(rig, phase):
    """네 다리 걷기: 대각선 두 짝이 번갈아 앞뒤 (Y 축으로 흔듦). phase 0 이면 서 있기"""
    swing = math.sin(phase * math.tau) * math.radians(18)
    for hip, group in rig['hips']:
        hip.rotation_euler = (0, swing if group == 0 else -swing, 0)
