"""Render docs/pitch/ugat-ai-features.png — the AI-features pitch graphic.

Usage:  python docs/pitch/render_ai.py
Output: 3200x1800 PNG next to this file.
"""

import math
import os

from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = 2
W, H = 1600 * S, 900 * S

INK, MUTE, RED, LINE, SURF = "#3A2217", "#7C6657", "#B63A2B", "#E8DDD0", "#FFFEFC"
FB = "C:/Windows/Fonts/segoeuib.ttf"
FR = "C:/Windows/Fonts/segoeui.ttf"
font = lambda p, s: ImageFont.truetype(p, int(s * S))


def textured_bg():
    """Same grainy warm-tan backdrop as the stats graphic."""
    base = Image.new("RGB", (W, H), "#A9947C")
    grain = Image.effect_noise((W, H), 60).convert("L")
    fine = Image.effect_noise((W, H), 32).convert("L")
    img = Image.blend(base, Image.merge("RGB", (grain, grain, grain)), 0.10)
    img = Image.blend(img, Image.merge("RGB", (fine, fine, fine)), 0.08)
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse([W * 0.55, -H * 0.3, W * 1.15, H * 0.9], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(W // 10))
    return Image.composite(Image.new("RGB", (W, H), "#C4B49F"), img, glow)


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


def txt(x, y, s, f, color, anchor="la"):
    d.text((x * S, y * S), s, font=f, fill=color, anchor=anchor)



def icon(kind, x, y, sz):
    """Draw a white line-icon centered in a sz-px box at (x, y), in scaled units."""
    X, Y, Z = x * S, y * S, sz * S
    w = max(2, int(2.6 * S))
    white = "#FFFFFF"

    def cx(fx): return X + Z * fx
    def cy(fy): return Y + Z * fy

    if kind == "cluster":
        for a, b in [(0.32, 0.62), (0.68, 0.62)]:
            pass
        d.line([cx(0.32), cy(0.32), cx(0.68), cy(0.32)], fill=white, width=w)
        d.line([cx(0.25), cy(0.55), cx(0.45), cy(0.38)], fill=white, width=w)
        d.line([cx(0.55), cy(0.38), cx(0.75), cy(0.55)], fill=white, width=w)
        r = Z * 0.11
        for px, py in [(0.32, 0.32), (0.68, 0.32), (0.5, 0.68)]:
            d.ellipse([cx(px) - r, cy(py) - r, cx(px) + r, cy(py) + r], outline=white, width=w)
    elif kind == "funnel":
        d.polygon([(cx(0.2), cy(0.2)), (cx(0.8), cy(0.2)), (cx(0.58), cy(0.52)), (cx(0.42), cy(0.52))], outline=white, width=w)
        d.line([cx(0.5), cy(0.52), cx(0.5), cy(0.82)], fill=white, width=w)
    elif kind == "bolt":
        d.line([(cx(0.55), cy(0.12)), (cx(0.3), cy(0.55)), (cx(0.5), cy(0.55)), (cx(0.42), cy(0.88)), (cx(0.72), cy(0.42)), (cx(0.52), cy(0.42)), (cx(0.55), cy(0.12))], fill=white, width=w, joint="curve")
    elif kind == "doc":
        d.rounded_rectangle([cx(0.2), cy(0.14), cx(0.8), cy(0.86)], radius=Z * 0.08, outline=white, width=w)
        for fy in (0.32, 0.5, 0.68):
            d.line([cx(0.32), cy(fy), cx(0.68), cy(fy)], fill=white, width=max(2, w - S))
    elif kind == "check":
        r = Z * 0.3
        d.ellipse([X + Z / 2 - r, Y + Z / 2 - r, X + Z / 2 + r, Y + Z / 2 + r], outline=white, width=w)
        d.line([cx(0.36), cy(0.52), cx(0.47), cy(0.64), cx(0.68), cy(0.38)], fill=white, width=w, joint="curve")
    elif kind == "bubble":
        d.rounded_rectangle([cx(0.16), cy(0.2), cx(0.84), cy(0.62)], radius=Z * 0.12, outline=white, width=w)
        d.line([cx(0.36), cy(0.62), cx(0.32), cy(0.8)], fill=white, width=w)
        for fx in (0.32, 0.5, 0.68):
            r = Z * 0.045
            d.ellipse([cx(fx) - r, cy(0.41) - r, cx(fx) + r, cy(0.41) + r], fill=white)



txt(80, 70, "What the AI does inside UGAT", font(FB, 44), "#FFFEFC")
txt(80, 118, "One model, six jobs — every output labelled and grounded in the report data", font(FR, 21), "#F2E8DC")


CARDS = [
    ("cluster", "#6E9A2E", "Multilingual grouping",
     ["Reads English, Filipino and Taglish", "phrasing and clusters reports that", "describe the same problem and place."]),
    ("funnel", "#A8703F", "Intake triage",
     ["Tags every incoming report low /", "medium / high priority and flags", "likely-fake submissions for review."]),
    ("bolt", "#B63A2B", "Emergency assessment",
     ["Classifies type, severity, address and", "summary in seconds — keywords stand", "in when the model cannot answer."]),
    ("doc", "#A85A12", "Grounded explanations",
     ["Writes “why it was flagged” notes", "using only that problem's reports —", "every statement cites report IDs."]),
    ("check", "#2B6CB0", "Recommended actions",
     ["Drafts candidate resolutions plus", "escalation severity and department —", "advisory only; officials decide."]),
    ("bubble", "#4A2619", "Ask UGAT",
     ["Natural-language questions answered", "from the dataset alone, with the", "source reports cited alongside."]),
]

CX, CY, CW, CH, GX, GY = 80, 200, 730, 170, 20, 20
for i, (kind, col, title, lines) in enumerate(CARDS):
    x = CX + (i % 2) * (CW + GX)
    y = CY + (i // 2) * (CH + GY)
    d.rounded_rectangle([x * S, y * S, (x + CW) * S, (y + CH) * S], radius=20 * S, fill=SURF, outline=LINE, width=S)
    d.rounded_rectangle([(x + 22) * S, (y + 36) * S, (x + 98) * S, (y + 112) * S], radius=16 * S, fill=col)
    icon(kind, x + 34, y + 48, 52)
    txt(x + 116, y + 30, title, font(FB, 23), INK)
    for j, l in enumerate(lines):
        txt(x + 116, y + 66 + j * 26, l, font(FR, 18), MUTE)


d.rounded_rectangle([80 * S, 806 * S, 1520 * S, 858 * S], radius=26 * S, fill="#4A2619")
txt(120, 821, "AI interprets the messy text — humans make every decision.  All output tagged via: ai | keywords | human", font(FB, 20), "#F2E8DC")

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ugat-ai-features.png")
img.save(out)
print("saved", out, img.size)
