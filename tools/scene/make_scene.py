"""하늘 장면의 도트 그림을 만든다: 언덕 두 겹, 구름, 해·달, 풀밭, 벽돌길을 시간대(아침·낮·저녁·밤)마다 한 벌씩.

모양과 색은 댕댕워커즈 앱 홈의 무대(stage/HomeDepthArt.kt, HomeDepthLight.kt)에서 그대로 가져왔다.
한 픽셀이 도트 한 칸이고, 화면에서는 CSS가 정수배로 키운다. 다시 만들기: python3 tools/scene/make_scene.py
"""
import math
import pathlib

from PIL import Image

OUT = pathlib.Path(__file__).resolve().parents[2] / "frontend/src/assets/scene"

# 앱의 하늘 열쇠 색(HomeDepthLight.Keys): 아침 6:00, 낮 12:00, 저녁 18:30, 밤 21:30
LIGHT = {
    "morning": dict(hill_far=0xE6CFCF, hill_near=0xD3C3C9, grade=0xFFE8D6, haze=0xF4D5C6, glow=0xFFC78C, cloud=0xFFE9DC, night=0),
    "day": dict(hill_far=0xD5E3F0, hill_near=0xC4D8D2, grade=0xFFFFFF, haze=0xEEF4FA, glow=0xFFF7DC, cloud=0xFFFFFF, night=0),
    "evening": dict(hill_far=0xD9979A, hill_near=0xB67C8E, grade=0xFFC9A4, haze=0xE8A294, glow=0xFF9448, cloud=0xFFD2BE, night=0),
    "night": dict(hill_far=0x2A3F7C, hill_near=0x22336A, grade=0x8792C2, haze=0x2C4079, glow=0xC8D6FF, cloud=0x3A4C85, night=1),
}

CLOUDS = [
    [".......rrrr......", "......rwwwwr.....", "...rrrwwwwwwrrr..", "..rwwwwwwwwwwwwr.", ".rwwwwwwwwwwwwwwr",
     "rwwwwwwwwwwwwwwwr", "rwwwwwwwwwwwwwwwr", ".uwwwwwwwwwwwwwu.", "..uuuuuuuuuuuuu.."],
    [".....rrr.....", "..rrrwwwr....", ".rwwwwwwwrrr.", "rwwwwwwwwwwwr", "rwwwwwwwwwwwr", "rwwwwwwwwwwwr", ".uwwwwwwwwwu.", "..uuuuuuuuu.."],
]
MOON = [".....rrr...", "......rrr..", ".......rwr.", ".......rrwr", "........rwr", "........rwr", "........rwr", ".......rwwr", "......rwwr.", "....rrwwr..", ".....rrr..."]
TUFT = ["....a.....", ".a..a...a.", ".a.ab..ab.", ".ababa.ab.", ".bbabbabb.", "..bbcbbc.."]
SMALL = ["..a...", "a.a.a.", "abab..", ".bcb.."]
FLOWER = [".w.", "wyw", ".w.", ".b.", "ab.", ".c."]
PEBBLE = [".sss.", "sssst", ".ttt."]
GRASS = dict(a=0xA9C795, b=0x7FA982, c=0x648F70, w=0xFFFFFF, y=0xF2C94C, s=0xDCDCD8, t=0xBDBDB8)
# 풀밭 한 장(200칸)에 놓는 것: (그림, x, 발 높이)
MEADOW = [(TUFT, 12, 15), (PEBBLE, 37, 12), (SMALL, 58, 9), (FLOWER, 74, 14), (TUFT, 101, 11), (SMALL, 128, 15), (PEBBLE, 146, 8), (FLOWER, 161, 10), (SMALL, 180, 13)]
MUTED, LINE, BORDER = 0xF6F6F6, 0xEDEDED, 0xE2E2E2
UPPER = [13, 17, 11, 15, 19, 12, 16, 14, 18, 11]
LOWER = [15, 12, 18, 14, 16, 11, 17, 13, 16, 14]


def rgb(v):
    return (v >> 16 & 255, v >> 8 & 255, v & 255)


def times(a, b, k=1.0):
    return tuple(round(x * y / 255 * k) for x, y in zip(a, b))


def lerp(a, b, f):
    return tuple(round(x + (y - x) * f) for x, y in zip(a, b))


def int32(v):
    v &= 0xFFFFFFFF
    return v - (1 << 32) if v & 0x80000000 else v


def spot(a, b):
    """앱의 DepthArt.hash와 같은 값(32비트 정수 계산)."""
    h = int32(a * -0x61C88647 + b * 0x27D4EB2D)
    h = int32((h ^ ((h & 0xFFFFFFFF) >> 15)) * 0x2C1B3C6D)
    h = int32((h ^ ((h & 0xFFFFFFFF) >> 12)) * 0x297A2D39)
    return (h ^ ((h & 0xFFFFFFFF) >> 15)) & 0x7FFFFFFF


def ridge(w, h, seed, base, waves, trees):
    top = []
    for x in range(w):
        y = base + sum(height * math.sin(2 * math.pi * count * x / w + phase) for count, height, phase in waves)
        top.append(min(h - 1, max(1, round(h - y))))
    cells = {(x, y) for x in range(w) for y in range(top[x], h)}
    if trees:
        x = 5 + spot(seed, 1) % 9
        while x < w - 4:
            for n in range(1 + spot(seed, x) % 3):
                cx, radius = x + n * 4, 2 + spot(seed + n, x) % 2
                cy = top[min(w - 1, max(0, cx))] - radius + 1
                for dy in range(-radius, radius + 1):
                    for dx in range(-radius, radius + 1):
                        if dx * dx + dy * dy <= radius * radius + 1:
                            cells.add(((cx + dx) % w, cy + dy))
            x += 14 + spot(seed, x + 7) % 34
    return cells


def save(img, name):
    img = img.quantize(64, method=Image.Quantize.FASTOCTREE) if len(img.getcolors(9999)) > 64 else img
    img.save(OUT / f"{name}.png", optimize=True)


def paint(rows, colors):
    img = Image.new("RGBA", (len(rows[0]), len(rows)))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in colors:
                img.putpixel((x, y), (*colors[ch], 255))
    return img


def hills(tone, light):
    """언덕: 발치로 갈수록 안개 색에 잠긴다."""
    for name, w, h, args, trees, fog in (
        ("far", 240, 26, (3, 9.0, [(2, 4, .4), (5, 2.2, 2.1), (11, .9, 4)]), False, .72),
        ("near", 240, 30, (7, 8.0, [(3, 3.4, 1.3), (7, 1.8, .2)]), True, .72),
    ):
        img, color, haze = Image.new("RGBA", (w, h)), rgb(light[f"hill_{name}"]), rgb(light["haze"])
        for x, y in ridge(w, h, *args, trees):
            if 0 <= y < h:
                # 앱은 매끈하게 흐리지만 여기서는 도트에 맞춰 여섯 단으로 나눈다
                f = max(0, (y - (h - 11)) / 11)
                img.putpixel((x, y), (*lerp(color, haze, fog * round(f * 6) / 6), 255))
        save(img, f"{tone}-hill-{name}")


def sky(tone, light):
    tint = rgb(light["cloud"])
    colors = dict(w=times((250, 250, 248), tint), r=times((203, 213, 227), tint), u=times((184, 198, 217), tint))
    for i, rows in enumerate(CLOUDS, 1):
        save(paint(rows, colors), f"{tone}-cloud-{i}")
    if light["night"]:
        stars = Image.new("RGBA", (180, 70))
        for i in range(26):
            a = (255, 190, 130)[spot(i, 5) % 3]
            stars.putpixel((spot(i, 11) % 180, spot(i, 29) % 70), (255, 244, 184, a))
        save(stars, "night-stars")
        return save(paint(MOON, dict(w=(255, 243, 201), r=(246, 217, 138))), "night-moon")
    # 해: 낮은 해는 그 시각의 빛깔을 띤다
    warm = lerp(rgb(light["glow"]), (255, 255, 255), .35) if tone != "day" else (255, 255, 255)
    k = {"morning": .55, "day": 0, "evening": .8}[tone]
    body, rim = (times(c, lerp((255, 255, 255), warm, k)) for c in ((255, 239, 190), (249, 214, 122)))
    has = lambda x, y: 0 <= x < 10 and 0 <= y < 10 and (x + .5 - 5) ** 2 + (y + .5 - 5) ** 2 <= 4.9 ** 2
    img = Image.new("RGBA", (10, 10))
    for y in range(10):
        for x in range(10):
            if has(x, y):
                edge = not (has(x - 1, y) and has(x + 1, y) and has(x, y - 1) and has(x, y + 1))
                img.putpixel((x, y), (*(rim if edge else body), 255))
    save(img, f"{tone}-sun")


def ground(tone, light):
    grade = rgb(light["grade"])
    grass = {k: times(rgb(v), grade) for k, v in GRASS.items()}
    img = Image.new("RGBA", (200, 16))
    for rows, x, foot in MEADOW:
        img.alpha_composite(paint([r.ljust(len(rows[0]), ".") for r in rows], grass), (x, foot - len(rows)))
    save(img, f"{tone}-meadow")

    # 길: 앱 brickPath와 같은 벽돌 폭과 이음매. 아래 줄 합을 윗줄(146칸)에 맞춰 끊김 없이 이어진다.
    k = 1 - .2 * light["night"]
    face = .955
    muted, line, border = rgb(MUTED), rgb(LINE), rgb(BORDER)
    surface, seam = times(lerp(muted, line, .4), grade, k), times(lerp(line, border, .55), grade, k)
    lower, edge = times(line, grade, k * face), times(lerp(line, border, .85), grade, k * face)
    low_seam = tuple(round(v * face) for v in seam)
    total = sum(UPPER)
    assert sum(LOWER) == total
    joints = lambda slabs, at: {(at + sum(slabs[:i])) % total for i in range(len(slabs))}
    a, b = joints(UPPER, 0), joints(LOWER, 6)
    img = Image.new("RGBA", (total, 18))
    for x in range(total):
        for y in range(18):
            if y < 9:
                c = (*(seam if x in a else surface), 255)
            elif y == 9:
                c = (*low_seam, 255)
            elif y < 14:
                c = (*(low_seam if x in b else lower), 255)
            elif y == 14:
                c = (*edge, 255)
            else:
                c = (0, 0, 0, (19, 11, 5)[y - 15])
            img.putpixel((x, y), c)
    save(img, f"{tone}-road")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for tone, light in LIGHT.items():
        hills(tone, light)
        sky(tone, light)
        ground(tone, light)
    print(sum(p.stat().st_size for p in OUT.glob("*.png")), "bytes,", len(list(OUT.glob("*.png"))), "files")
