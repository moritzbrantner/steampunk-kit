"""Bake the kit's finishes from CC0 photographs (ambientCG): colour, normal and occlusion-roughness-metal at 1024.

    python3 -I scripts/finishes.py .kit/finishes        # needs Pillow and numpy

`tone` moves the average colour of the bare material to a linear RGB. `paint` recolours only what is painted,
so that a scratch stays the metal below. `rough` scales the roughness.
"""
import hashlib, io, json, pathlib, sys, urllib.request, zipfile
import numpy as np
from PIL import Image

F = {
    # name: (photograph, options)
    "Brass aged": ("Metal048C", dict(tone=(.62, .36, .12), rough=1.15)),
    "Gold": ("Metal048B", dict(tone=(.93, .60, .21), rough=.95)),
    "Copper": ("Metal057C", dict(tone=(.52, .19, .085), rough=1.1)),
    "Copper bright": ("Metal057B", dict(tone=(.80, .32, .16))),
    "Copper green": ("Metal058B", dict(gain=.8, tint=(1, .84, .68))),
    "Verdigris": ("Metal058C", dict(gain=.75)),
    "Gunmetal": ("Metal061C", dict(tone=(.105, .115, .125), rough=1.05)),
    "Cast iron": ("Metal046B", dict(tone=(.06, .062, .066), rough=1.1)),
    "Iron rusting": ("Metal053B", dict(gain=.62)),
    "Iron rusted": ("Metal055C", dict(gain=.62)),
    "Steel": ("Metal049C", dict(tone=(.50, .51, .52), rough=1.05)),
    "Steel worn": ("Metal059C", dict(tone=(.30, .29, .27))),
    "Steel blued": ("Metal050B", dict(tone=(.085, .125, .23))),
    "Teal": ("PaintedMetal004", dict(paint=(.012, .125, .125), rough=.9, steel=1)),
    "Wine": ("PaintedMetal004", dict(paint=(.16, .014, .018), rough=.9, steel=1)),
    "Enamel white": ("PaintedMetal004", dict(paint=(.72, .68, .59), rough=.7, steel=.12)),
    "Crimson": ("PaintedMetal004", dict(paint=(.36, .012, .018), rough=.7, steel=.2)),
    "Red lead": ("PaintedMetal008", dict(paint=(.36, .055, .022), rough=1.05, chips=.6)),
    "Oxide": ("PaintedMetal006", dict(paint=(.035, .055, .046), rough=1.1, chips=.5)),
    "Drowned paint": ("PaintedMetal014", dict(gain=.45)),
    "Walnut": ("Wood060", dict(gain=.85)),
    "Mahogany": ("Wood066", dict(gain=.9)),
    "Oak black": ("Wood062", dict(gain=.45)),
    "Oak wet": ("Planks023C", dict(gain=.75)),
    "Ashlar": ("Bricks064", dict(gain=.7)),
    "Ashlar sooted": ("Bricks066", dict(gain=.28)),
    "Ashlar mossed": ("Bricks076C", dict(gain=.8)),
    "Marble": ("Marble012", dict(gain=.85)),
    "Brick": ("Bricks054", dict(gain=.8)),
    "Brick sooted": ("Bricks056", dict(gain=.7)),
    "Brick mossed": ("Bricks075B", dict(gain=.9)),
    "Brick white": ("Bricks060", dict(gain=.85)),
    "Plaster": ("PaintedPlaster015", dict(gain=.62)),
    "Plaster green": ("PaintedPlaster009", dict(gain=.6)),
    "Plaster white": ("Plaster001", dict(gain=.85)),
    "Concrete dark": ("Concrete033", dict(gain=.6)),
    "Slate": ("Bricks034", dict(gain=.5)),
    "Ivory": ("Marble015", dict(tone=(.70, .60, .42))),
    "Leather": ("Leather033B", dict(gain=.9)),
}
SIZE = 1024
cache = pathlib.Path(".kit/photographs")

def photograph(name):
    cache.mkdir(parents=True, exist_ok=True)
    path = cache / f"{name}.zip"
    if not path.exists():
        request = urllib.request.Request(f"https://ambientcg.com/get?file={name}_1K-JPG.zip", headers={"User-Agent": "asset-kit"})
        path.write_bytes(urllib.request.urlopen(request, timeout=120).read())
    data = path.read_bytes()
    archive, maps = zipfile.ZipFile(io.BytesIO(data)), {}
    for entry in archive.namelist():
        for kind in ("Color", "NormalGL", "Roughness", "Metalness", "AmbientOcclusion"):
            if entry.endswith(f"_{kind}.jpg"):
                image = Image.open(io.BytesIO(archive.read(entry))).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
                maps[kind] = np.asarray(image).astype(np.float32) / 255
    return maps, hashlib.sha256(data).hexdigest()

def bake(name, options):
    maps, digest = photograph(name)
    colour = maps["Color"] ** 2.2
    one = np.ones((SIZE, SIZE), np.float32)
    rough = maps["Roughness"][..., 0] if "Roughness" in maps else one * .6
    metal = maps["Metalness"][..., 0] if "Metalness" in maps else one * 0
    shade = maps["AmbientOcclusion"][..., 0] if "AmbientOcclusion" in maps else one
    if "tone" in options:
        colour = colour * (np.array(options["tone"], np.float32) / colour.mean((0, 1)))
    if "paint" in options:
        # The paint is the commonest colour. How far a texel is from it says how bare it is.
        middle = np.median(colour.reshape(-1, 3), 0)
        way = lambda c: c / (np.linalg.norm(c, axis=-1, keepdims=True) + 1e-5)
        same = np.clip(((way(colour) * way(middle)).sum(-1) - .86) / .10, 0, 1)[..., None]
        light = colour.max(-1, keepdims=True) / middle.max()
        painted = np.array(options["paint"], np.float32) * np.clip(light, .3, 1.6)
        if "steel" in options:
            # Below 1, the scratches have been painted over and only a trace of them is left.
            same = 1 - (1 - same) * options["steel"]
            metal = metal * (1 - same[..., 0])
            colour = colour.mean(-1, keepdims=True) * np.array([.62, .6, .57], np.float32)
        colour = painted * same + colour * options.get("chips", .8) * (1 - same)
    colour = np.clip(colour * np.array(options.get("tint", (1, 1, 1)), np.float32) * options.get("gain", 1), 0, 1)
    rough = np.clip(rough * options.get("rough", 1), .04, 1)
    return colour ** (1 / 2.2), maps["NormalGL"], np.stack([shade, rough, metal], -1), digest

def save(pixels, path, quality):
    Image.fromarray((np.clip(pixels, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=quality, subsampling=0, optimize=True)

out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
index = []
for name, (source, options) in F.items():
    slug = name.lower().replace(" ", "-")
    colour, normal, orm, digest = bake(source, options)
    save(colour, out / f"{slug}-color.jpg", 84)
    save(normal, out / f"{slug}-normal.jpg", 86)
    save(orm, out / f"{slug}-orm.jpg", 80)
    index.append({"name": name, "slug": slug, "photograph": source, "sha256": digest})
(out / "finishes.json").write_text(json.dumps(index, indent=1))
print(len(index), "finishes")
