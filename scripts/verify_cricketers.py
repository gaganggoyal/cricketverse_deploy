"""Reimport both QuickCric GLBs in Blender 5.3. Optionally render pose checks."""
import json
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

folder = Path(os.getenv('QUICKCRIC_RIG_DIR', Path(__file__).resolve().parents[1] / 'assets/cricket/rig'))
out = Path(sys.argv[sys.argv.index('--')+1]).resolve() if '--' in sys.argv else None


def select(arm, action):
    arm.animation_data.action = action
    arm.animation_data.action_slot = next(s for s in action.slots if s.target_id_type == 'OBJECT')
    # A clip can drive several objects. Switch the eyelids and the hand
    # morphs along with the bones when scrubbing the imported actions.
    for slot in action.slots:
        if slot.target_id_type == 'KEY':
            keys = bpy.data.objects[slot.name_display].data.shape_keys
            keys.animation_data.action = action
            keys.animation_data.action_slot = slot


def clip_markers(path):
    # Blender doesn't expose animation extras on the imported Action.
    with path.open('rb') as stream:
        stream.seek(12)
        size = int.from_bytes(stream.read(4), 'little')
        assert stream.read(4) == b'JSON'
        return {a['name']: a['extras'] for a in json.loads(stream.read(size))['animations']}


def check(scene, arm, role, markers):
    expected = {'Pace'} if role == 'bowler' else {'Yorker', 'Six', 'Drive', 'Single'}
    assert {a.name for a in bpy.data.actions} == expected
    assert len(arm.data.bones) == (24 if role == 'bowler' else 26)
    pieces = [m for m in scene.objects if m.type == 'MESH' and m.find_armature() == arm]
    assert len(pieces) == (11 if role == 'bowler' else 15)
    assert sorted(tuple(im.size) for im in bpy.data.images if im.type == 'IMAGE') == [(1024, 1024)] * 3
    # Blender inserts an empty in front of a mesh that has morph targets.
    face, = [m for m in pieces if m.data.name == 'head']
    lids = face.data.shape_keys.key_blocks['Blink']
    assert any(node.type == 'NORMAL_MAP' for node in face.active_material.node_tree.nodes)
    assert len(scene.objects['hair'].data.polygons) > 1000
    joints = arm.pose.bones
    if role == 'batsman':
        assert joints['bat'].parent == joints['hand.R']
        assert joints['pad.R'].parent == joints['shin.R']
        assert joints['pad.L'].parent == joints['shin.L']
    else:
        assert joints['ball'].parent == joints['hand.R']
        hand, = [m for m in pieces if m.data.name == 'hand.R']
        fingers = hand.data.shape_keys.key_blocks
        assert {'Lift', 'Roll', 'Relax', 'Release'} <= set(fingers.keys())

    def points(name):
        obj = scene.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get())
        return [obj.matrix_world @ v.co for v in obj.data.vertices]

    def surface(obj):
        mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        return BVHTree.FromPolygons([mesh.matrix_world @ v.co for v in mesh.data.vertices],
                                    [tuple(p.vertices) for p in mesh.data.polygons])

    def seek(seconds):
        frame = seconds * scene.render.fps
        scene.frame_set(int(frame), subframe=frame % 1)

    def ball_centre():
        centre = arm.matrix_world @ joints['ball'].head
        # The wide camera enlarges the live ball to keep it visible. Check
        # the skinned mesh so that scale cannot leak into a close-up rig.
        radius = max((point - centre).length for point in points('white ball'))
        assert .03899 <= radius <= .03901, ('ball radius', radius)
        return centre

    for action in bpy.data.actions:
        select(arm, action)
        mark = markers[action.name]
        if role == 'batsman':
            # Convert the recorded ball centre from glTF Y-up to Blender
            # Z-up and check the actual skinned bat face at impact.
            seek(mark['contact'])
            x, y, z = mark['ball']
            distance = surface(scene.objects['willow blade']).find_nearest(Vector((x, -z, y)))[3]
            assert .03899 <= distance <= .041, (action.name, 'bat to ball centre', distance)
        else:
            assert mark['release'] < mark['open'] < mark['contact']
            for moment in (0, mark['release'] / 2, mark['release']):
                seek(moment)
                ball = ball_centre()
                palm = surface(hand)
                distance = palm.find_nearest(ball)[3]
                assert .03899 <= distance <= .0392, (moment, 'fingers to ball centre', distance)
                seam_gap = min(palm.find_nearest(p)[3] for p in points('seam'))
                assert seam_gap > .0001, (moment, 'seam to fingers', seam_gap)
                assert not palm.overlap(surface(scene.objects['seam'])), (moment, 'seam inside grip')
            # Sample the first two milliseconds closely as the pads roll
            # off the seam, then follow the hand until the palm opens.
            interval = mark['open'] - mark['release']
            for step in range(1, 17):
                seek(mark['release'] + interval * (step / 16) ** 2)
                ball = ball_centre()
                palm = surface(hand)
                distance = palm.find_nearest(ball)[3]
                assert distance >= .03899, (step, 'ball inside hand', distance)
                assert not palm.overlap(surface(scene.objects['seam'])), (step, 'seam inside hand')
            assert fingers['Release'].value > .999
        start, end = map(round, action.frame_range)
        scene.frame_set(start)
        initial = points('player uniform')
        movement = 0
        blink = 0
        error = 0
        free_hand = 0
        for frame in range(start, end+1):
            scene.frame_set(frame)
            blink = max(blink, lids.value)
            if frame in (start, end):
                assert lids.value < .001
            if role == 'batsman':
                # Verify that the distance to the grip centre and hand spacing
                # survive animation export, interpolation and reimport.
                right, left, bat = [joints[name].head for name in ('hand.R', 'hand.L', 'bat')]
                error = max(error, abs((right-bat).length-.031))
                # In the single the top glove stays on the bat for the
                # first 270 ms after contact. The lower hand carries it.
                if action.name != 'Single' or frame <= (mark['contact'] + .27) * scene.render.fps:
                    error = max(error, abs((right-left).length-.112), abs((left-bat).length-.081))
                else:
                    free_hand = max(free_hand, (left-bat).length)
            else:
                separation = (joints['ball'].head-joints['hand.R'].head).length
                if frame <= mark['release'] * scene.render.fps:
                    error = max(error, separation)
                    assert separation < .001, (frame, separation)
                    assert all(k.value < .001 for k in list(fingers)[1:])
                if frame >= mark['open'] * scene.render.fps:
                    assert separation > .5 and fingers['Release'].value > .99, (frame, separation)
            if frame % 8 == 0:
                current = points('player uniform')
                movement = max(movement, max((a-b).length for a,b in zip(initial,current)))
                assert all(-.08 < p.z < 2.7 for p in current)
                if role == 'batsman':
                    # A skinned blade must stay on the hand socket, not just
                    # have correct keys on an otherwise unused armature.
                    grip = arm.matrix_world @ joints['bat'].head
                    distances = [(p-grip).length for p in points('willow blade')]
                    assert .16 < min(distances) < .20 and .74 < max(distances) < .78
                    for side in ('R', 'L'):
                        knee = arm.matrix_world @ joints['shin.'+side].head
                        pad = points('leg guard.'+side)
                        assert min((p-knee).length for p in pad) < .13
                else:
                    ball_centre()
                    for side in ('L','R'):
                        foot = arm.matrix_world @ joints['foot.'+side].head
                        gap = min((p-foot).length for p in current)
                        assert gap < .094, (frame,side,gap)
        print(f'{action.name} | {end-start+1} frames | body moved {movement:.3f} m | grip error {error*1000:.2f} mm')
        if action.name == 'Single':
            assert free_hand > .4, 'The top hand should be free of the bat on the run'
        assert .24 < movement < 2.8 and error < .004
        assert blink > .7, (action.name, blink)


def studio(scene, arm, role):
    out.mkdir(exist_ok=True, parents=True)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 700
    scene.render.resolution_y = 980
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new('Soft sky')
    scene.world.color = (.14, .19, .28)
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    bpy.ops.mesh.primitive_plane_add(size=100, location=(0, 0, .019))
    mat = bpy.data.materials.new('Slate')
    if not mat.node_tree:
        mat.use_nodes = True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.029, .054, .095, 1)
    bpy.context.object.data.materials.append(mat)

    def aim(obj, target):
        obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()

    for pos, power, size, color in [
        ((-3, -4, 4), 490, 2.5, (1, .87, .77)),
        ((2, -2, 2), 96, 2.6, (.72, .86, 1)),
        ((1, 2, 3), 370, 2, (.7, .83, 1))
    ]:
        bpy.ops.object.light_add(type='AREA', location=pos)
        lamp = bpy.context.object
        lamp.data.energy = power
        lamp.data.color = color
        lamp.data.size = size
        aim(lamp, (0,0,1))
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    def pose(name, frame, filename, location, target, scale):
        select(arm,bpy.data.actions[name])
        scene.frame_set(frame)
        cam.location = location
        cam.data.ortho_scale = scale
        aim(cam,target)
        scene.render.filepath = str(out / (filename+'.png'))
        bpy.ops.render.render(write_still=True)
    if role == 'batsman':
        pose('Drive',0,'guard',(1.1,-5,1.66),(-.04,0,.89),2.03)
        pose('Six',127,'six',(1.55,-5,1.65),(-.21,0,1.08),2.43)
        pose('Single',98,'single',(2.85,-4,1.28),(0,0,1),2.15)
        pose('Yorker',0,'striker',(-1,-5,2.05),(-.145,0,1.31),1.08)
    else:
        pose('Pace',92,'pace',(-2.8,-5,1.64),(0,0,1.11),2.52)
        pose('Pace',0,'close',(1.52,-5,1.86),(0,0,1.38),1.12)


for role in ('batsman','bowler'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    path = folder / (role+'.glb')
    bpy.ops.import_scene.gltf(filepath=str(path))
    arm, = [o for o in scene.objects if o.type == 'ARMATURE']
    check(scene,arm,role,clip_markers(path))
    if out and (len(sys.argv) == sys.argv.index('--')+2 or sys.argv[-1] == role):
        studio(scene,arm,role)
