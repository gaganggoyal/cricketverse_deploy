"""Build clothed player surfaces from the CC0 MakeHuman assets.

Run with a directory containing base.obj and the extracted CC0 system pack.
Requires cwebp. Assets not used by the game are excluded from the output.
"""
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1] / 'frontend'
source = Path(sys.argv[1])
arena = root / 'public/arena'


def write(name, data):
    (root / 'src/data' / name).write_text(json.dumps(data, separators=(',', ':')) + '\n')


def extract(obj, group_name, limit, transform, uv_transform=None):
    xyz, uv, indices, points = [], [], [], {}
    group = None
    for line in obj.read_text().splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == 'v':
            xyz.append(list(map(float, fields[1:])))
        if fields[0] == 'vt':
            uv.append(list(map(float, fields[1:3])))
        if fields[0] == 'g':
            group = fields[1]
        if fields[0] != 'f' or (group_name and group_name != group):
            continue
        face = [tuple(int(i)-1 for i in item.split('/')[:2]) for item in fields[1:]]
        if min(xyz[i][1] for i, _ in face) < limit:
            continue
        polygon = []
        for i, j in face:
            p = transform(*xyz[i])
            if uv_transform:
                p += uv_transform(*uv[j])
            polygon.append(points.setdefault(p, len(points)))
        # Convert OBJ winding to Babylon's left-handed coordinates.
        for k in range(1, len(face)-1):
            tri = (polygon[0], polygon[k+1], polygon[k])
            if len(set(tri)) == 3:
                indices.extend(tri)
    data = {'positions': [val for p in points for val in p[:3]], 'indices': indices}
    if uv_transform:
        data['uvs'] = [val for p in points for val in p[3:]]
    return data


def convert(src, name, filters):
    subprocess.run(['cwebp', '-quiet', str(src), *filters.split(),
                    '-q', '91', '-o', str(arena / name)], check=True)


def head(x, y, z):
    return round(x*108), round((y-7.13)*105), round((z-.16)*104)


def head_uv(u, v):
    # The inside of the mouth, ear backs and neck are separate UV islands.
    # Sample neutral cheek skin there. Only the main facial island is shipped.
    if u < .625 or v < .15 or v > .835:
        u, v = .77, .55
    return round((2048*u-1280)/768*4096), round((2048*v-304)/1408*4096)


base = source / 'base.obj'
write('face.json', extract(base, 'body', 5.96, head, head_uv))
# The seamless clothing helper already has topology around elbows and knees.
# Trim the feet where the laced shoes cover them.
write('uniform.json', extract(base, 'helper-tights', -7.68,
                              lambda *p: tuple(round(val * 1000) for val in p)))
hair = source / 'hair/short01'
write('hair.json', extract(hair/'short01.obj', None, -10, head,
                           lambda u, v: (round(u*4096), round(v*4096))))
convert(hair/'short01_diffuse.png', 'short.webp', '-resize 512 512')
for gender in ['male', 'female']:
    for n, variant in enumerate(['asian', 'caucasian', 'african']):
        folder = source / 'skins' / f'young_{variant}_{gender}'
        path = next(folder.glob('*diffuse*.png'))
        convert(path, f'face-{gender[0]}{n}.webp',
                '-crop 1280 336 768 1408 -resize 480 880')
