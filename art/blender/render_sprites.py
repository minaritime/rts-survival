"""
스프라이트 낱장을 찍는다.
  blender -b -P render_sprites.py -- <출력 폴더> [이름,이름,...]
이름을 주면 그것만 찍는다. 출력 폴더 아래에 <이름>.png 또는 <이름>/d<방향>_f<장>.png

방향 번호 k (0~7): 화면 기준 시계 방향. 0 동, 1 남동, 2 남, 3 남서, 4 서, 5 북서, 6 북, 7 북동
게임은 atan2(화면 dy, dx) / 45도 를 반올림해서 같은 번호를 쓴다.
"""
import math
import os
import shutil
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
import common  # noqa: E402
import models  # noqa: E402
import vehicles  # noqa: E402
import power  # noqa: E402
import air  # noqa: E402
import glacier  # noqa: E402
import volcano  # noqa: E402
import ruins  # noqa: E402
import invader  # noqa: E402

DIRECTIONS = 8
WALK_FRAMES = 4


def new_stage(frame_tiles=2.0, samples=48, stretch=False, frame_height=None):
    """
    빈 장면 + 조명 + 그림자 받는 바닥 + 카메라. 모델을 붙일 facing 빈 객체를 돌려준다.
    유닛·작은 물체는 늘리지 않는다 (common.stretch_root 설명). 건물은 stretch=True 로.
    """
    models._MATS.clear()
    common.reset_scene(samples=samples)
    common.add_lights()
    root = common.stretch_root(stretch=stretch)
    common.shadow_catcher(root, size=8.0)
    facing = models.empty('facing', parent=root)
    common.add_camera(0, 0, frame_tiles, frame_height or frame_tiles, stretch=stretch)
    return facing


def model_yaw(k):
    """
    방향 k 를 화면에서 정확히 45도 간격으로 보이게 하는 모델 회전 (Blender Z, 화면 시계 방향 = 음수).
    유닛은 늘리지 않고 찍으므로 화면에서 남북이 sin45 배로 눌린다. 그대로 45도 돌리면 대각선이 약 35도로 보여서
    남북 성분을 STRETCH_Y 배 해서 각도를 되돌린다.
    """
    a = math.radians(45 * k)
    return -math.atan2(math.sin(a) * common.STRETCH_Y, math.cos(a))


def static(out_dir, name, build, frame_tiles=2.0, scale=1.0, stretch=False, frame_height=None):
    """
    scale: 게임 화면에서 알아보기 좋게 모델을 키우는 배율 (칸보다 살짝 커도 됨)
    stretch: 건물처럼 칸에 딱 맞아야 하는 것은 True (common.stretch_root)
    frame_height: 키가 큰 건물은 그림 세로를 더 길게 (그림 한가운데 = 건물 자리 한가운데는 그대로)
    """
    facing = new_stage(frame_tiles, stretch=stretch, frame_height=frame_height)
    facing.scale = (scale, scale, scale)
    build(facing)
    common.render_to(os.path.join(out_dir, f'{name}.png'))


def directional(out_dir, name, build, pose=None, frames=1, frame_tiles=2.0, scale=1.0):
    """8방향 x frames 장. pose(rig, phase) 가 있으면 0번 장은 서 있기, 1~ 은 걷기 주기"""
    facing = new_stage(frame_tiles)
    facing.scale = (scale, scale, scale)
    rig = build(facing)
    # ART_DIRS="2,0": 미리보기 때 일부 방향만 (게임용은 비워 둠 = 8방향 전부)
    only_dirs = os.environ.get('ART_DIRS')
    dirs = [int(d) for d in only_dirs.split(',')] if only_dirs else range(DIRECTIONS)
    for k in dirs:
        facing.rotation_euler = (0, 0, model_yaw(k))
        for f in range(frames):
            if pose is not None:
                pose(rig, 0.0 if f == 0 else (f - 1) / (frames - 1))
            common.render_to(os.path.join(out_dir, name, f'd{k}_f{f}.png'))


def turreted(out_dir, name, build, frame_tiles=2.0, scale=1.0):
    """
    포탑이 차체와 따로 도는 차량: 줄 = 차체 방향 8, 칸 = 포탑이 차체보다 몇 칸(45도씩) 더 돌았는지 (0 이면 같은 쪽).
    build 는 {'turret': 빈 객체} 를 돌려준다
    """
    facing = new_stage(frame_tiles)
    facing.scale = (scale, scale, scale)
    rig = build(facing)
    only_dirs = os.environ.get('ART_DIRS')
    dirs = [int(d) for d in only_dirs.split(',')] if only_dirs else range(DIRECTIONS)
    for k in dirs:
        facing.rotation_euler = (0, 0, model_yaw(k))
        for t in range(DIRECTIONS):
            rig['turret'].rotation_euler = (0, 0, model_yaw((k + t) % DIRECTIONS) - model_yaw(k))
            common.render_to(os.path.join(out_dir, name, f'd{k}_f{t}.png'))


SMALL = 1.6  # 덤불·잔해: 원래 모델이 작아서 많이 키움
NORMAL = 1.3

JOBS = {
    'mineral_0': lambda out, n: static(out, n, lambda r: models.mineral(r, seed=1), scale=NORMAL),
    'mineral_1': lambda out, n: static(out, n, lambda r: models.mineral(r, seed=7), scale=NORMAL),
    'mineral_2': lambda out, n: static(out, n, lambda r: models.mineral(r, seed=13), scale=NORMAL),
    'berry_full': lambda out, n: static(out, n, lambda r: models.berry_bush(r, fill=1.0), scale=SMALL),
    'berry_half': lambda out, n: static(out, n, lambda r: models.berry_bush(r, fill=0.5), scale=SMALL),
    'berry_empty': lambda out, n: static(out, n, lambda r: models.berry_bush(r, fill=0.0), scale=SMALL),
    'debris_0': lambda out, n: static(out, n, lambda r: models.debris(r, seed=3), scale=SMALL),
    'debris_1': lambda out, n: static(out, n, lambda r: models.debris(r, seed=11), scale=SMALL),
    'feeder_on': lambda out, n: static(out, n, lambda r: models.feeder(r, on=True), scale=NORMAL),
    'feeder_off': lambda out, n: static(out, n, lambda r: models.feeder(r, on=False), scale=NORMAL),
    # 건물: 3x3 칸, 그림 4x6 칸 (192x288). 그림 한가운데 = 건물 자리 한가운데
    'command_center': lambda out, n: static(out, n, models.command_center, frame_tiles=4.0,
                                         frame_height=6.0, stretch=True),
    'command_center_frame': lambda out, n: static(out, n, models.command_center_frame,
                                               frame_tiles=4.0, frame_height=6.0, stretch=True),
    # 3단계 건물. 그림 크기: 1칸 = 2x3칸(96x144), 2x2 = 3x4칸(144x192), 3x3 = 4x6칸(192x288)
    'campfire': lambda out, n: static(out, n, models.campfire, frame_tiles=2.0, frame_height=3.0, stretch=True),
    'barricade': lambda out, n: static(out, n, models.barricade, frame_tiles=2.0, frame_height=3.0, stretch=True),
    'scrap_turret': lambda out, n: static(out, n, models.scrap_turret, frame_tiles=2.0, frame_height=3.0,
                                       stretch=True),
    'supply_depot': lambda out, n: static(out, n, models.supply_depot, frame_tiles=3.0, frame_height=4.0,
                                       stretch=True),
    'barracks': lambda out, n: static(out, n, models.barracks, frame_tiles=4.0, frame_height=6.0, stretch=True),
    'turret': lambda out, n: static(out, n, models.turret, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'infantry_lab': lambda out, n: static(out, n, models.infantry_lab, frame_tiles=3.0, frame_height=4.0,
                                       stretch=True),
    'refinery': lambda out, n: static(out, n, models.refinery, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'farm': lambda out, n: static(out, n, models.farm, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'storage': lambda out, n: static(out, n, models.storage, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'geyser': lambda out, n: static(out, n, models.geyser, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'frame_1': lambda out, n: static(out, n, lambda r: models.construction_frame(r, 1.0), frame_tiles=2.0,
                                  frame_height=3.0, stretch=True),
    'frame_2': lambda out, n: static(out, n, lambda r: models.construction_frame(r, 2.0), frame_tiles=3.0,
                                  frame_height=4.0, stretch=True),
    'frame_3': lambda out, n: static(out, n, lambda r: models.construction_frame(r, 3.0), frame_tiles=4.0,
                                  frame_height=6.0, stretch=True),
    'grazer': lambda out, n: directional(out, n, models.grazer, scale=NORMAL),
    # 5단계 괴물 (다리 여럿 걷기 4장) + 고기
    'swarm': lambda out, n: directional(out, n, models.swarm, pose=models.pose_crawl,
                                     frames=1 + WALK_FRAMES, scale=NORMAL),
    'charger': lambda out, n: directional(out, n, models.charger, pose=models.pose_crawl,
                                       frames=1 + WALK_FRAMES, scale=1.15),
    'spitter': lambda out, n: directional(out, n, models.spitter, pose=models.pose_crawl,
                                          frames=1 + WALK_FRAMES, scale=NORMAL),
    'meat': lambda out, n: static(out, n, models.meat, scale=SMALL),
    'commander': lambda out, n: directional(out, n, models.commander, pose=models.pose_walk,
                                         frames=1 + WALK_FRAMES, scale=NORMAL),
    'worker': lambda out, n: directional(out, n, models.worker, pose=models.pose_walk,
                                      frames=1 + WALK_FRAMES, scale=NORMAL),
    'rifleman': lambda out, n: directional(out, n, models.rifleman, pose=models.pose_walk,
                                        frames=1 + WALK_FRAMES, scale=NORMAL),
    'assault': lambda out, n: directional(out, n, models.assault, pose=models.pose_walk,
                                       frames=1 + WALK_FRAMES, scale=NORMAL),
    'medic': lambda out, n: directional(out, n, models.medic, pose=models.pose_walk,
                                     frames=1 + WALK_FRAMES, scale=NORMAL),
    'flamer': lambda out, n: directional(out, n, models.flamer, pose=models.pose_walk,
                                      frames=1 + WALK_FRAMES, scale=NORMAL),
    # 차량 단계 (vehicles.py). 6맵부터 거울 적도 공장·차량 연구소·전차를 쓴다
    'factory': lambda out, n: static(out, n, vehicles.factory, frame_tiles=4.0, frame_height=6.0, stretch=True),
    'vehicle_lab': lambda out, n: static(out, n, vehicles.vehicle_lab, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'reinforced_wall': lambda out, n: static(out, n, vehicles.reinforced_wall, frame_tiles=2.0, frame_height=3.0,
                                          stretch=True),
    'bunker': lambda out, n: static(out, n, vehicles.bunker, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'scout_tower': lambda out, n: static(out, n, vehicles.scout_tower, frame_tiles=2.0, frame_height=4.0,
                                      stretch=True),
    'scout': lambda out, n: directional(out, n, vehicles.scout, scale=1.35),
    # 고정 모드는 받침다리와 든 포신이 커서 3x3칸 그림 (assets.ts SHEETS 의 size)
    'tank': lambda out, n: turreted(out, n, vehicles.tank, scale=1.15),
    'tank_siege': lambda out, n: turreted(out, n, vehicles.tank_siege, frame_tiles=3.0, scale=1.15),
    # 5맵 설원 (power.py): 발전기·대공포, 비행형은 떠 있어서 3x3칸 그림 (assets.ts SHEETS 의 size)
    'generator': lambda out, n: static(out, n, power.generator, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'aa_gun': lambda out, n: static(out, n, power.aa_gun, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'flyer': lambda out, n: directional(out, n, power.flyer, pose=power.pose_flap, frames=1 + WALK_FRAMES,
                                        frame_tiles=3.0, scale=NORMAL),
    # 6맵 고원 (air.py): 비행장, 전투기·폭격기는 떠 있는 판과 폭풍에 내려앉은 판 (3x3칸 그림)
    'airfield': lambda out, n: static(out, n, air.airfield, frame_tiles=4.0, frame_height=5.0, stretch=True),
    'fighter': lambda out, n: directional(out, n, air.fighter, frame_tiles=3.0, scale=1.5),
    'fighter_landed': lambda out, n: directional(out, n, air.fighter_landed, frame_tiles=3.0, scale=1.5),
    'bomber': lambda out, n: directional(out, n, air.bomber, frame_tiles=3.0, scale=1.5),
    'bomber_landed': lambda out, n: directional(out, n, air.bomber_landed, frame_tiles=3.0, scale=1.5),
    # 9맵 빙하 (glacier.py): 결정 광맥·채굴기·고등 연구소 (2x2), 중장 보행기·우두머리는 3x3칸 그림
    'crystal_vein': lambda out, n: static(out, n, glacier.crystal_vein, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'crystal_extractor': lambda out, n: static(out, n, glacier.crystal_extractor, frame_tiles=3.0, frame_height=4.0,
                                            stretch=True),
    'advanced_lab': lambda out, n: static(out, n, glacier.advanced_lab, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'walker': lambda out, n: directional(out, n, glacier.walker, pose=glacier.pose_stride, frames=1 + WALK_FRAMES,
                                         frame_tiles=3.0, scale=1.35),
    'exploder': lambda out, n: directional(out, n, glacier.exploder, pose=models.pose_crawl,
                                           frames=1 + WALK_FRAMES, scale=1.7),
    'boss': lambda out, n: directional(out, n, glacier.boss, pose=models.pose_crawl, frames=1 + WALK_FRAMES,
                                       frame_tiles=3.0, scale=1.2),
    'titan': lambda out, n: directional(out, n, volcano.titan, pose=volcano.pose_quad, frames=1 + WALK_FRAMES,
                                        frame_tiles=4.0, scale=1.6),
    'guardian': lambda out, n: directional(out, n, ruins.guardian, pose=models.pose_crawl, frames=1 + WALK_FRAMES,
                                           frame_tiles=4.0, scale=1.3),
    # 침략 모드 (invader.py): 사냥꾼, 괴물 건물(2x2 = 3x4칸 그림, 3x3 = 4x6칸), 고치, 적 전용 정화 장치(4x4 = 5x7칸)·중계탑
    'hunter': lambda out, n: directional(out, n, invader.hunter, pose=models.pose_crawl, frames=1 + WALK_FRAMES,
                                         scale=1.75),
    'nest': lambda out, n: static(out, n, invader.nest, frame_tiles=4.0, frame_height=6.0, stretch=True),
    'den': lambda out, n: static(out, n, invader.den, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'roost': lambda out, n: static(out, n, invader.roost, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'sac': lambda out, n: static(out, n, invader.sac, frame_tiles=3.0, frame_height=4.0, stretch=True),
    'cocoon_2': lambda out, n: static(out, n, lambda r: invader.cocoon(r, 2.0), frame_tiles=3.0, frame_height=4.0,
                                      stretch=True),
    'cocoon_3': lambda out, n: static(out, n, lambda r: invader.cocoon(r, 3.0), frame_tiles=4.0, frame_height=6.0,
                                      stretch=True),
    'purifier': lambda out, n: static(out, n, invader.purifier, frame_tiles=5.0, frame_height=7.0, stretch=True),
    'relay': lambda out, n: static(out, n, invader.relay, frame_tiles=3.0, frame_height=4.0, stretch=True),
}

# 적 편 그림 (models.ENEMY_SWAP): 거울 적이 가질 수 있는 유닛·건물·비계. 이름 = <원래 이름>_enemy
ENEMY_NAMES = [
    'worker', 'rifleman', 'assault', 'medic', 'flamer',
    'command_center', 'command_center_frame', 'campfire', 'barricade', 'scrap_turret', 'supply_depot',
    'barracks', 'turret', 'infantry_lab', 'refinery', 'farm', 'storage', 'frame_1', 'frame_2', 'frame_3',
    # 6맵부터 거울 적이 쓰는 차량·전력 (12/24)
    'factory', 'vehicle_lab', 'tank', 'generator', 'aa_gun',
    # 10맵부터 거울 적이 쓰는 비행장·결정 (12/26)
    'airfield', 'crystal_extractor', 'advanced_lab', 'walker',
    # 침략 모드의 적 전용 건물 (12/27)
    'purifier', 'relay',
]


def enemy_job(base):
    def run(out, name):
        models.set_team('enemy')
        try:
            JOBS[base](out, name)
        finally:
            models.set_team('player')
    return run


JOBS.update({f'{base}_enemy': enemy_job(base) for base in ENEMY_NAMES})


def main():
    args = common.script_args()
    out_dir = os.path.abspath(args[0])
    if len(args) > 1:
        only = args[1].split(',')
    else:
        # 전부 찍을 때는 옛 낱장(미리보기·이름 바뀐 것)이 시트에 섞이지 않게 비우고 시작
        shutil.rmtree(out_dir, ignore_errors=True)
        only = list(JOBS)
    for name in only:
        JOBS[name](out_dir, name)


main()
