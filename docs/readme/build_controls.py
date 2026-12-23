#!/usr/bin/env python3
"""Cinematic control plate for the Ship-Wrekt readme."""
from pathlib import Path

OUT = Path("/workspace/docs/readme/controls.html")

def key(x, y, label, hot=False, w=64, h=64):
    fill = "#241c0e" if hot else "#10181e"
    stroke = "#e2b23a" if hot else "#243640"
    ink = "#e2b23a" if hot else "#6d7c86"
    sw = 2.2 if hot else 1.2
    glow = ' filter="url(#glow)"' if hot else ""
    return f'''
    <g{glow}>
      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>
      <text x="{x + w/2}" y="{y + h/2 + 6}" text-anchor="middle" fill="{ink}" font-size="20" font-weight="700" font-family="Liberation Sans, sans-serif">{label}</text>
    </g>'''

def icon_ship(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#d7dde4" stroke-width="1.6" stroke-linejoin="round">
      <path d="M3 16h18l6-4H8z" fill="#d7dde4" stroke="none"/>
      <path d="M21 12l6 4-4 1h-4z" fill="#c45a4a" stroke="none"/>
      <rect x="14" y="6" width="5" height="6" fill="#d7dde4" stroke="none"/>
      <rect x="15.2" y="7.2" width="2.6" height="1.8" fill="#e2b23a" stroke="none"/>
    </g>'''

def icon_jet(x, y, color="#d7dde4"):
    return f'''<g transform="translate({x} {y})" fill="{color}">
      <path d="M4 14 L22 8 L18 14 L22 20 Z"/>
      <path d="M10 14 L2 10 L4 14 L2 18 Z" fill="#c45a4a"/>
    </g>'''

def icon_torpedo(x, y):
    return f'''<g transform="translate({x} {y}) scale(0.42)">
      <path fill="#ff3a2a" stroke="#1a0908" stroke-width="1.6" stroke-linejoin="round" d="M8 16c0-5 7-8 14-8h20l7-6 2 6h5l5-4v10l-5-4h-5l-2 6-7-6H22c-7 0-14-2-14-8z"/>
    </g>'''

def icon_brake(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#d7dde4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M16 6 L8 14 L16 22"/>
      <path d="M24 6 L16 14 L24 22"/>
    </g>'''

def icon_aa(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#d7dde4" stroke-width="1.8" stroke-linecap="round">
      <path d="M8 24 V12"/><path d="M14 24 V9"/><path d="M8 10 V5"/><path d="M14 8 V3"/><path d="M5 24 h12"/>
    </g>'''

def icon_gun(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#e2b23a" stroke-width="1.7" stroke-linecap="round">
      <path d="M4 24 L12 16"/><path d="M8 26 L16 18"/><path d="M12 28 L20 20"/>
      <circle cx="14" cy="14" r="1.3" fill="#e2b23a" stroke="none"/>
      <circle cx="18" cy="16" r="1.3" fill="#e2b23a" stroke="none"/>
      <circle cx="22" cy="18" r="1.3" fill="#e2b23a" stroke="none"/>
    </g>'''

def icon_mine(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#d7dde4" stroke-width="1.7" stroke-linecap="round">
      <circle cx="14" cy="14" r="5" fill="#d7dde4" stroke="none"/>
      <path d="M14 3v5M14 20v5M3 14h5M20 14h5M6 6l3.2 3.2M18.8 18.8L22 22M22 6l-3.2 3.2M9.2 18.8L6 22"/>
    </g>'''

def icon_bomb(x, y):
    return f'''<g transform="translate({x} {y})">
      <path fill="#d7dde4" d="M14 2c3 0 5 5 5 10 0 3-1 5-2 6v3h4l1 3H6l1-3h4v-3c-1-1-2-3-2-6 0-5 2-10 5-10z"/>
      <path fill="#c45a4a" d="M11 8h6v2h-6z"/>
      <path stroke="#07141c" stroke-width="1.3" stroke-linecap="round" d="M9 26h10"/>
    </g>'''

def icon_boost(x, y):
    return f'''<g transform="translate({x} {y})" fill="none" stroke="#e2b23a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 16 L14 8 L22 16"/>
      <path d="M6 23 L14 15 L22 23"/>
    </g>'''

def plate(x, y, w, h, badge, left_kicker, left_word, right_kicker, right_word, left_icon, right_icon):
    return f'''
    <g>
      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="#0e1a22" stroke="#243640"/>
      <rect x="{x+12}" y="{y+18}" width="42" height="42" rx="8" fill="#241c0e" stroke="#e2b23a" stroke-width="1.6"/>
      <text x="{x+33}" y="{y+46}" text-anchor="middle" fill="#e2b23a" font-size="16" font-weight="700" font-family="Liberation Sans, sans-serif">{badge}</text>
      {left_icon}
      <text x="{x+104}" y="{y+30}" fill="#e2b23a" font-size="12" letter-spacing="1.6" font-family="Liberation Sans Narrow, Liberation Sans, sans-serif">{left_kicker}</text>
      <text x="{x+104}" y="{y+54}" fill="#d7dde4" font-size="20" font-family="Liberation Sans Narrow, Liberation Sans, sans-serif">{left_word}</text>
      {right_icon}
      <text x="{x+w/2+28}" y="{y+30}" fill="#c45a4a" font-size="12" letter-spacing="1.6" font-family="Liberation Sans Narrow, Liberation Sans, sans-serif">{right_kicker}</text>
      <text x="{x+w/2+28}" y="{y+54}" fill="#d7dde4" font-size="20" font-family="Liberation Sans Narrow, Liberation Sans, sans-serif">{right_word}</text>
    </g>'''

def line(pts, color="#8b98a2"):
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round"/>'

def dot(x, y, color="#e2b23a"):
    return f'<circle cx="{x}" cy="{y}" r="3.2" fill="{color}"/>'

# --- left hand geometry ---
# plates
PX, PW, PH = 236, 430, 78
pys = [28, 122, 216, 310]
pcy = [y + PH / 2 for y in pys]
# keyboard
KX, KY, KW, KH, STEP = 748, 78, 62, 62, 72
def kc(col, row):
    return (KX + col * STEP + KW / 2, KY + row * STEP + KH / 2)

Wc = kc(1, 0)
Ac = kc(0, 1)
Sc = kc(1, 1)
Dc = kc(2, 1)
gap_top = KY - 6  # just above Q row
gap_mid = KY + KH + (STEP - KH) / 2  # between row 0 and 1
gap_low = KY + STEP + KH + (STEP - KH) / 2  # between row 1 and 2

left_keys = []
rows = ["QWERT", "ASDFG", "ZXCVB"]
hot = {"W", "A", "S", "D"}
for r, letters in enumerate(rows):
    for c, ch in enumerate(letters):
        left_keys.append(key(KX + c * STEP, KY + r * STEP, ch, ch in hot))

# gutter
G1, G2 = 700, 722
left_lines = []
# W from plate 0 down the top
left_lines.append(line([(PX + PW, pcy[0]), (Wc[0], pcy[0]), (Wc[0], KY + 10)], "#e2b23a"))
left_lines.append(dot(Wc[0], KY + 12))
# A through the mid gap into A's top
left_lines.append(line([(PX + PW, pcy[1]), (G1, pcy[1]), (G1, gap_mid), (Ac[0], gap_mid), (Ac[0], KY + STEP + 10)], "#d7dde4"))
left_lines.append(dot(Ac[0], KY + STEP + 12))
# S through the low gap into S's bottom
left_lines.append(line([(PX + PW, pcy[2]), (G1, pcy[2]), (G1, gap_low), (Sc[0], gap_low), (Sc[0], KY + STEP + KH - 8)], "#d7dde4"))
left_lines.append(dot(Sc[0], KY + STEP + KH - 10))
# D along the mid gap into D's top, own gutter
left_lines.append(line([(PX + PW, pcy[3]), (G2, pcy[3]), (G2, gap_mid), (Dc[0], gap_mid), (Dc[0], KY + STEP + 10)], "#d7dde4"))
left_lines.append(dot(Dc[0], KY + STEP + 12))

# stick
SX, SY, SR = 118, 236, 84
stick = f'''
<g>
  <circle cx="{SX}" cy="{SY}" r="{SR}" fill="#0c1820" stroke="#31424c" stroke-width="3"/>
  <circle cx="{SX}" cy="{SY}" r="62" fill="none" stroke="#18303c" stroke-width="10"/>
  <circle cx="{SX}" cy="{SY}" r="26" fill="#d7dde4"/>
  <circle cx="{SX}" cy="{SY}" r="7" fill="#e2b23a"/>
  <path d="M{SX} {SY-SR-16} v16 M{SX-5} {SY-SR-6} l5 -8 5 8" fill="none" stroke="#e2b23a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M{SX} {SY+SR+16} v-16 M{SX-5} {SY+SR+6} l5 8 5 -8" fill="none" stroke="#8b98a2" stroke-width="2" stroke-linecap="round"/>
  <path d="M{SX-SR-16} {SY} h16 M{SX-SR-6} {SY-5} l-8 5 8 5" fill="none" stroke="#8b98a2" stroke-width="2" stroke-linecap="round"/>
  <path d="M{SX+SR+16} {SY} h-16 M{SX+SR+6} {SY-5} l8 5 -8 5" fill="none" stroke="#8b98a2" stroke-width="2" stroke-linecap="round"/>
  <text x="{SX}" y="{SY+SR+40}" text-anchor="middle" fill="#7d8b94" font-size="13" letter-spacing="3" font-family="Liberation Sans Narrow, Liberation Sans, sans-serif">STICK</text>
</g>
'''
# spine from stick to plates
spine = line([(SX + SR, SY), (230, SY), (230, pcy[0]), (PX, pcy[0])], "#3d4e58")
spine += line([(230, pcy[1]), (PX, pcy[1])], "#3d4e58")
spine += line([(230, pcy[2]), (PX, pcy[2])], "#3d4e58")
spine += line([(230, SY), (230, pcy[3]), (PX, pcy[3])], "#3d4e58")

left_plates = "".join([
    plate(PX, pys[0], PW, PH, "W", "ON THE WATER", "Ahead", "IN THE AIR", "Dive", icon_ship(PX + 64, pys[0] + 24), icon_jet(PX + PW / 2 + 8, pys[0] + 24)),
    plate(PX, pys[1], PW, PH, "A", "ON THE WATER", "Port", "IN THE AIR", "Left", icon_ship(PX + 64, pys[1] + 24), icon_jet(PX + PW / 2 + 8, pys[1] + 24)),
    plate(PX, pys[2], PW, PH, "S", "ON THE WATER", "Astern", "IN THE AIR", "Climb", icon_ship(PX + 64, pys[2] + 24), icon_jet(PX + PW / 2 + 8, pys[2] + 26)),
    plate(PX, pys[3], PW, PH, "D", "ON THE WATER", "Starboard", "IN THE AIR", "Right", icon_ship(PX + 64, pys[3] + 24), icon_jet(PX + PW / 2 + 8, pys[3] + 24)),
])

left_svg = f'''<svg class="diagram" viewBox="0 0 1168 470" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#e2b23a" flood-opacity="0.7"/>
    </filter>
  </defs>
  {spine}
  {stick}
  {left_plates}
  {''.join(left_keys)}
  {''.join(left_lines)}
</svg>'''

# --- right hand ---
RX, RY = 690, 36
def rc(col, row):
    return (RX + col * STEP + KW / 2, RY + row * STEP + KH / 2)

Ic = rc(2, 0)
Jc = rc(1, 1)
Kc = rc(2, 1)
Lc = rc(3, 1)
rgap = RY - 8
rgap_mid = RY + KH + (STEP - KH) / 2
space_y = RY + 2 * STEP
space_h = 54
space_cy = space_y + space_h / 2

rrows = ["YUIOP", "HJKL;", "NM,./"]
rhot = {"I", "J", "K", "L"}
right_keys = []
for r, letters in enumerate(rrows):
    for c, ch in enumerate(letters):
        right_keys.append(key(RX + c * STEP, RY + r * STEP, ch, ch in rhot))
right_keys.append(f'''
  <g filter="url(#glow2)">
    <rect x="{RX}" y="{space_y}" width="{5*STEP - (STEP-KW)}" height="{space_h}" rx="8" fill="#241c0e" stroke="#e2b23a" stroke-width="2.2"/>
    <text x="{RX + (5*STEP - (STEP-KW))/2}" y="{space_y + 34}" text-anchor="middle" fill="#e2b23a" font-size="16" font-weight="700" letter-spacing="3" font-family="Liberation Sans, sans-serif">SPACE</text>
  </g>''')

RPX, RPW, RPH = 24, 470, 84
rpys = [8, 104, 200, 296, 392]
rpcy = [y + RPH / 2 for y in rpys]
# gutters left of keyboard
H1, H2 = 640, 656
right_lines = []
# I along the top
right_lines.append(line([(RPX + RPW, rpcy[0]), (Ic[0], rpcy[0]), (Ic[0], RY + 10)], "#e2b23a"))
right_lines.append(dot(Ic[0], RY + 12))
# J into the mid gap then down to J top
right_lines.append(line([(RPX + RPW, rpcy[1]), (H1, rpcy[1]), (H1, rgap_mid), (Jc[0], rgap_mid), (Jc[0], RY + STEP + 10)], "#d7dde4"))
right_lines.append(dot(Jc[0], RY + STEP + 12))
# K into the gap under the home row, up into K
k_gap = RY + STEP + KH + (STEP - KH) / 2
right_lines.append(line([(RPX + RPW, rpcy[2]), (H1, rpcy[2]), (H1, k_gap), (Kc[0], k_gap), (Kc[0], RY + STEP + KH - 8)], "#d7dde4"))
right_lines.append(dot(Kc[0], RY + STEP + KH - 10))
# L along the mid gap
right_lines.append(line([(RPX + RPW, rpcy[3]), (H2, rpcy[3]), (H2, rgap_mid), (Lc[0], rgap_mid), (Lc[0], RY + STEP + 10)], "#e2b23a"))
right_lines.append(dot(Lc[0], RY + STEP + 12))
# space into the left edge, at the bar's center
right_lines.append(line([(RPX + RPW, rpcy[4]), (H2, rpcy[4]), (H2, space_cy), (RX + 14, space_cy)], "#e2b23a"))
right_lines.append(dot(RX + 16, space_cy))

right_plates = "".join([
    plate(RPX, rpys[0], RPW, RPH, "I", "ON THE WATER", "Torpedo", "IN THE AIR", "Brake", icon_torpedo(RPX + 62, rpys[0] + 26), icon_brake(RPX + RPW / 2 + 4, rpys[0] + 26)),
    plate(RPX, rpys[1], RPW, RPH, "J", "ON THE WATER", "Anti-air", "IN THE AIR", "Guns", icon_aa(RPX + 64, rpys[1] + 26), icon_gun(RPX + RPW / 2 + 6, rpys[1] + 26)),
    plate(RPX, rpys[2], RPW, RPH, "K", "ON THE WATER", "Mine", "IN THE AIR", "Bomb", icon_mine(RPX + 62, rpys[2] + 26), icon_bomb(RPX + RPW / 2 + 8, rpys[2] + 24)),
    plate(RPX, rpys[3], RPW, RPH, "L", "ON THE WATER", "Boost", "IN THE AIR", "Boost", icon_boost(RPX + 64, rpys[3] + 26), icon_boost(RPX + RPW / 2 + 6, rpys[3] + 26)),
    plate(RPX, rpys[4], RPW, RPH, "SP", "ON THE WATER", "Launch", "IN THE AIR", "Return", icon_jet(RPX + 66, rpys[4] + 28, "#e2b23a"), icon_ship(RPX + RPW / 2 + 8, rpys[4] + 28)),
])

right_svg = f'''<svg class="diagram" viewBox="0 0 1168 500" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="glow2" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#e2b23a" flood-opacity="0.7"/>
    </filter>
  </defs>
  {right_plates}
  {''.join(right_keys)}
  {''.join(right_lines)}
</svg>'''

html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  html, body {{ margin: 0; background: #07141c; }}
  #plate {{
    width: 1280px;
    background:
      radial-gradient(ellipse at 50% -10%, #1a4558 0%, transparent 46%),
      radial-gradient(ellipse at 100% 80%, #102834 0%, transparent 42%),
      #07141c;
    color: #d7dde4;
    font-family: "Liberation Sans Narrow", "Liberation Sans", sans-serif;
    padding: 48px 56px 42px;
    box-sizing: border-box;
  }}
  .logo {{ width: 520px; height: auto; display: block; margin: 0 auto 2px; }}
  .waves {{ display: block; width: 560px; height: 38px; margin: 0 auto 14px; }}
  .lede {{
    margin: 0 auto 36px;
    text-align: center;
    font-size: 20px;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: #8b98a2;
  }}
  h2 {{
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.46em;
    text-transform: uppercase;
    color: #e2b23a;
  }}
  .sub {{ margin: 0 0 12px; font-size: 22px; color: #d7dde4; }}
  .band {{ margin: 0 0 28px; }}
  svg.diagram {{ display: block; width: 1168px; height: auto; }}
  .foot {{
    margin: 6px 0 0;
    text-align: center;
    font-size: 15px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #7d8b94;
  }}
</style>
</head>
<body>
<div id="plate">
  <img class="logo" src="file:///workspace/src/assets/ship-wrekt-logo.png" alt="Ship-Wrekt" />
  <svg class="waves" viewBox="0 0 560 36" fill="none" aria-hidden="true">
    <path d="M6 8c20 6 30 6 50 0s30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 48 0" stroke="#d7dde4" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M6 18c20 6 30 6 50 0s30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 48 0" stroke="#d7dde4" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M6 28c20 6 30 6 50 0s30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 50 0 30 6 50 0 30-6 48 0" stroke="#e2b23a" stroke-width="2.2" stroke-linecap="round"/>
  </svg>
  <p class="lede">Name the carrier. Stay off the falls.</p>
  <section class="band">
    <h2>Left hand</h2>
    <p class="sub">Stick, or the four keys. Same wheel.</p>
    {left_svg}
  </section>
  <section class="band">
    <h2>Right hand</h2>
    <p class="sub">What she throws from the deck, and from the air.</p>
    {right_svg}
  </section>
  <p class="foot">Sink, and R sets you back on the sea.</p>
</div>
</body>
</html>
'''
OUT.write_text(html)
print("wrote", OUT, "bytes", OUT.stat().st_size)
