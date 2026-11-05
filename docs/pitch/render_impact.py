"""Render docs/pitch/ugat-impact.png — the pitch-deck stat graphic.

Usage:  python docs/pitch/render_impact.py
Output: 3200x1800 PNG next to this file (adjust S for resolution).
"""

from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = 2
W, H = 1600 * S, 900 * S

INK, MUTE, RED, GREEN, LINE, SURF = "#3A2217", "#7C6657", "#B63A2B", "#4F7F22", "#E8DDD0", "#FFFEFC"
FB = "C:/Windows/Fonts/segoeuib.ttf"
FR = "C:/Windows/Fonts/segoeui.ttf"
font = lambda p, s: ImageFont.truetype(p, int(s * S))


def textured_bg():
    """Grainy warm-tan backdrop, like a plaster wall."""
    base = Image.new("RGB", (W, H), "#A9947C")
    grain = Image.effect_noise((W, H), 60).convert("L")
    fine = Image.effect_noise((W, H), 32).convert("L")
    tex = Image.merge("RGB", (grain, grain, grain))
    fine3 = Image.merge("RGB", (fine, fine, fine))
    img = Image.blend(base, tex, 0.10)
    img = Image.blend(img, fine3, 0.08)
    glow = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.55, -H * 0.3, W * 1.15, H * 0.9], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(W // 10))
    lighter = Image.new("RGB", (W, H), "#C4B49F")
    return Image.composite(lighter, img, glow)


def cubic(p0, p1, p2, p3, n=60):
    pts = []
    for i in range(n + 1):
        t, mt = i / n, 1 - i / n
        pts.append((
            mt**3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t**3 * p3[0],
            mt**3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t**3 * p3[1],
        ))
    return pts


img = textured_bg()
d = ImageDraw.Draw(img)

def sweep(segs, color):
    pts = []
    for s in segs:
        pts += cubic(*[tuple(v * S for v in p) for p in s])
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
    ImageDraw.Draw(ov).polygon(pts + [(W, H), (0, H)], fill=rgb + (70,))
    img.paste(Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB"), (0, 0))

sweep([((0, 830), (300, 800), (580, 855), (880, 825)), ((880, 825), (1150, 800), (1390, 852), (1600, 822))], "#8A7157")


def card(x, y, w, h, r=20):
    d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=r * S, fill=SURF, outline=LINE, width=S)


def txt(x, y, s, f, color, anchor="la"):
    d.text((x * S, y * S), s, font=f, fill=color, anchor=anchor)


txt(80, 70, "UGAT measured against ground truth", font(FB, 44), "#FFFEFC")
txt(80, 118, "87 synthetic citizen reports · 4 planted recurring problems · decoy busy area + a repair that held", font(FR, 21), "#F2E8DC")

card(80, 200, 860, 480)
txt(120, 222, "Reports → signal, not noise", font(FB, 24), INK)


def bar(x, y, w, h, fill):
    d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=10 * S, fill=fill)


bar(120, 292, 740, 64, LINE); txt(140, 308, "87 citizen reports", font(FB, 22), INK); txt(845, 308, "all tickets “green”", font(FB, 22), MUTE, anchor="ra")
bar(120, 376, 640, 64, "#DDC2AC"); txt(140, 392, "75 problem × place groups", font(FB, 22), INK); txt(845, 392, "AI + keywords cluster", font(FB, 22), MUTE, anchor="ra")
bar(120, 460, 300, 64, RED); txt(140, 476, "4 recurring problems", font(FB, 22), "#FFFFFF"); txt(845, 476, "returned after “resolved”", font(FB, 22), RED, anchor="ra")

txt(120, 556, "A flag only fires when a new report arrives", font(FR, 20), MUTE)
txt(120, 586, "after an earlier one was marked resolved —", font(FR, 20), MUTE)
txt(120, 616, "so 95% of report volume is safely ignored.", font(FR, 20), MUTE)


def stat(y, label, big, lines):
    card(980, y, 540, 140)
    txt(1020, y + 16, label, font(FB, 18), MUTE)
    txt(1020, y + 40, big, font(FB, 56), GREEN)
    x = {"100%": 1180, "4 / 4": 1200, "0": 1100}[big]
    for i, l in enumerate(lines):
        txt(x, y + 80 + i * 26, l, font(FR, 20), MUTE)


stat(200, "PRECISION", "100%", ["every flag was a real", "recurring problem"])
stat(360, "RECALL", "4 / 4", ["all planted recurring", "problems caught"])
stat(520, "FALSE ALARMS", "0", ["71 non-recurring reports", "correctly not flagged"])

d.rounded_rectangle([80 * S, 716 * S, 1520 * S, 768 * S], radius=26 * S, fill=SURF, outline=LINE, width=S)
txt(120, 731, "Same problem, 5 different phrasings grouped as one — English · Filipino · Taglish", font(FR, 19), MUTE)
txt(1480, 731, "Verified on the live demo dataset", font(FB, 19), RED, anchor="ra")

import os
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ugat-impact.png")
img.save(out)
print("saved", out, img.size)
