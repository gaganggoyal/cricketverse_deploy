"""Rebuild the in-game running cycle. Requires numpy.
See public/arena/credits.txt for source files and commercial-use terms.
Pass the CMU 09_01.bvh path. Use prepare_kit.py for player geometry.
"""
import json
from pathlib import Path
import sys

import numpy as np

out = Path(__file__).resolve().parents[1] / "frontend/src/data"


def write(name, data):
    (out / name).write_text(json.dumps(data, separators=(",", ":")) + "\n")


def running(source):
    # CMU's MotionBuilder conversion uses local Z-Y-X rotations in degrees.
    tree, data = Path(source).read_text().split("MOTION")
    offsets, stack, parents, bones = {}, [], {}, []
    for line in tree.splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] in ("ROOT", "JOINT", "End"):
            name = words[1]
        elif words[0] == "{":
            parents[name] = stack[-1] if stack else None
            stack.append(name)
        elif words[0] == "}":
            stack.pop()
        elif words[0] == "OFFSET":
            offsets[stack[-1]] = np.array(words[1:], dtype=float)
        elif words[0] == "CHANNELS":
            assert words[-3:] == ["Zrotation", "Yrotation", "Xrotation"]
            bones.append(stack[-1])
    frames = np.array([line.split() for line in data.splitlines() if len(line.split())>20], dtype=float)
    samples = []
    for frame in frames[1:]:
        positions, matrices = {None: np.array([0., frame[1], 0.])}, {None: np.eye(3)}
        for bone, angles in zip(bones, frame[3:].reshape(-1, 3)):
            base = matrices[parents[bone]]
            a, b, c = np.cos(np.radians(angles))
            d, e, f = np.sin(np.radians(angles))
            matrices[bone] = base @ [[a,-d,0],[d,a,0],[0,0,1]] @ np.array(
                [[b,0,e],[0,1,0],[-e,0,b]]) @ np.array([[1,0,0],[0,c,-f],[0,f,c]])
            positions[bone] = positions[parents[bone]] + base @ offsets[bone]
        samples.append([positions[side+part] for side in ('Right','Left') for part in
                        ('UpLeg','Leg','Foot','ToeBase','Arm','ForeArm','Hand')])
    # Find two matching whole-body poses separated by roughly one stride.
    samples = np.array(samples)
    err, start, length = min((np.mean((samples[i:i+6]-samples[i+n:i+n+6])**2),i,n)
                             for n in range(65,99) for i in range(4,len(samples)-n-6))
    cycle = samples[start:start+length].copy()
    cycle[:,:,1] -= min(cycle[:,[3,10],1].min(), cycle[:,[2,9],1].min())
    scale = 955/np.mean(cycle[:,[0,7],1])
    cycle *= scale
    # Downsample to 32 poses per stride. The player interpolates them at render time.
    result = np.rint(cycle[np.arange(32)*length//32]).astype(int)
    print("Cycle",start,length,round(err,3),"stride length (m)",
          (frames[start+length,2]-frames[start,2])*scale/1000)
    write('stride.json', result.reshape(32,-1).tolist())


if __name__ == '__main__':
    running(sys.argv[1])
