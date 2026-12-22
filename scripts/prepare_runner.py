"""Create a smaller rigged reference for clothing and motion tests, using Blender 5.3."""
from pathlib import Path

import bpy

folder = Path(__file__).resolve().parents[1] / 'assets/cricket/rig'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder/'man-base-character-rigged.glb'))
obj, = [m for m in bpy.context.scene.objects if m.type == 'MESH' and m.find_armature()]
rig = obj.find_armature()
assert rig and len(rig.data.bones) == 24
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj

# Simplify the rest pose before skinning. Applying the armature here would
# freeze the first frame of the run and destroy the two animation tracks.
rig.data.pose_position = 'REST'
modifier = obj.modifiers.new("Web preview", "DECIMATE")
modifier.ratio = .055
bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
bpy.ops.object.modifier_apply(modifier=modifier.name)
rig.data.pose_position = 'POSE'
for image in bpy.data.images:
    if image.type == 'IMAGE' and max(image.size) > 1024:
        image.scale(1024, 1024)
        image.pack()
bpy.ops.export_scene.gltf(filepath=str(folder/'runner.glb'), export_format='GLB', use_selection=True,
                          export_image_format='JPEG', export_jpeg_quality=88,
                          export_skins=True, export_animations=True,
                          export_animation_mode='ACTIONS')
