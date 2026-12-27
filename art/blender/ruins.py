"""
13맵 폐허 (2026-12-27): 무너진 신전을 지키는 신전 우두머리.
"""
import math

import common
from models import _monster_leg, part


def guardian(root):
    """
    신전 우두머리: 신전 돌로 된 거대한 네 발 짐승. 등에 무너진 기둥 조각들, 금빛 새김 무늬, 뿔 관을 쓴 머리.
    9맵 우두머리(검붉은 껍질)보다 크고, 괴물 빛(빨강) 대신 금빛이라 한눈에 다르게 보인다. 앞은 +X
    """
    body = part('uv', 'temple_stone', segments=12, ring_count=8, loc=(0, 0, 0.7), scale=(0.7, 0.46, 0.36), parent=root)
    common.flat_shading(body)
    hump = part('uv', 'temple_stone_dark', segments=10, ring_count=6, loc=(-0.2, 0, 0.98), scale=(0.42, 0.34, 0.2), parent=root)
    common.flat_shading(hump)
    # 등의 무너진 기둥 조각 셋
    for x, h, lean in ((0.15, 0.42, 0.15), (-0.18, 0.55, -0.1), (-0.48, 0.34, 0.25)):
        part('cyl', 'temple_stone', vertices=8, loc=(x, 0, 1.05 + h / 2), scale=(0.08, 0.08, h / 2), rot=(lean, 0, 0), parent=root)
        part('cube', 'temple_stone_dark', loc=(x, 0, 1.05 + h + 0.02), scale=(0.11, 0.11, 0.03), rot=(lean, 0, 0), parent=root)
    # 옆구리 새김 무늬 (금빛 띠)
    for side in (1, -1):
        for x in (0.3, 0.0, -0.3):
            part('cube', 'rune', loc=(x, 0.44 * side, 0.72), scale=(0.08, 0.01, 0.03), parent=root)
    head = part('uv', 'temple_stone', segments=10, ring_count=6, loc=(0.78, 0, 0.78), scale=(0.28, 0.3, 0.24), parent=root)
    common.flat_shading(head)
    part('cube', 'rune', loc=(1.02, 0, 0.82), scale=(0.02, 0.16, 0.025), parent=root)  # 이마 새김
    for side in (1, -1):
        part('uv', 'rune', segments=6, ring_count=4, loc=(0.98, 0.14 * side, 0.74), scale=(0.045, 0.045, 0.045), parent=root)
        # 뿔 관
        part('cone', 'bone', vertices=6, radius1=0.06, radius2=0.0, depth=0.5, loc=(0.7, 0.2 * side, 1.15),
             rot=(-0.45 * side, -0.4, 0), parent=root)
        # 내려찍는 앞팔: 굵은 돌 기둥 팔 + 주먹
        part('cyl', 'temple_stone_dark', vertices=8, loc=(0.62, 0.5 * side, 0.62), scale=(0.09, 0.09, 0.3),
             rot=(0, math.pi / 2 - 0.7, 0.3 * side), parent=root)
        fist = part('cube', 'temple_stone', loc=(0.84, 0.54 * side, 0.36), scale=(0.13, 0.12, 0.12), parent=root)
        common.flat_shading(fist)
    legs = []
    for i, x in enumerate((0.32, -0.42)):
        for side in (1, -1):
            hip = _monster_leg(root, f'leg{i}{side}', x, side, 0.36, 0.11, 'temple_stone_dark', 0.62)
            legs.append((hip, (i + (0 if side > 0 else 1)) % 2))
    return {'legs': legs}
