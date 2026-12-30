"""Draws the Bank Scan mark: a snake coiled into an S inside a bank. Run: python3 design/logo.py (needs cairosvg, pillow)."""
import math, io, base64, cairosvg
from PIL import Image
SAGE, TEAL = '#dce6de', '#00504f'
def bez(p, t):
    a, b, c, d = p; u = 1 - t
    return tuple(u**3*a[i] + 3*u*u*t*b[i] + 3*u*t*t*c[i] + t**3*d[i] for i in (0, 1))
def smooth(pts):
    s = f'M{pts[0][0]:.2f} {pts[0][1]:.2f}'
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(i-1, 0)], pts[i], pts[i+1], pts[min(i+2, len(pts)-1)]
        s += 'C' + ' '.join(f'{v:.2f}' for v in (p1[0]+(p2[0]-p0[0])/6, p1[1]+(p2[1]-p0[1])/6, p2[0]-(p3[0]-p1[0])/6, p2[1]-(p3[1]-p1[1])/6, p2[0], p2[1]))
    return s
# centre line of the S, tail to neck; the head is seen from above and looks right
segs = [((30, 65), (35, 72), (42.5, 73.4), (50, 73.4)), ((50, 73.4), (57, 73.4), (61.6, 70.2), (61.6, 65.4)), ((61.6, 65.4), (61.6, 60.4), (56.5, 58.8), (50, 57.3)),
        ((50, 57.3), (43.5, 55.8), (38.4, 54.2), (38.4, 49.2)), ((38.4, 49.2), (38.4, 44.4), (43, 41.2), (50, 41.2)), ((50, 41.2), (54, 41.2), (57, 41.9), (60, 43.3))]
N = 9; mid = [bez(q, k / N) for q in segs for k in range(N)] + [segs[-1][3]]
L, R = [], []
for i, (x, y) in enumerate(mid):
    a, b = mid[max(i-1, 0)], mid[min(i+1, len(mid)-1)]; dx, dy = b[0]-a[0], b[1]-a[1]; n = math.hypot(dx, dy)
    f = i / (len(mid) - 1); w = 0.5 + 4.3 * min(1, f / 0.36) ** 0.75 - 0.9 * max(0, (f - 0.82) / 0.18)
    L.append((x - dy/n*w, y + dx/n*w)); R.append((x + dy/n*w, y - dx/n*w))
step = lambda q: q[::3] + ([q[-1]] if (len(q)-1) % 3 else [])
body = smooth(step(L)) + 'L' + smooth(step(R)[::-1])[1:] + 'Z'
# drawn pointing right around 0,0, then turned
head = 'M-5 -3.6C-2.4 -5.4 0.4 -7 3.6 -6.4C7.6 -5.6 12.4 -3.6 13.2 -1.8C13.8 -0.5 13.8 0.5 13.2 1.8C12.4 3.6 7.6 5.6 3.6 6.4C0.4 7 -2.4 5.4 -5 3.6Z'
def svg(simple=False):
    eyes = '' if simple else ''.join(f'<ellipse cx="6" cy="{y}" rx="1.9" ry="1.15" transform="rotate({r} 6 {y})" fill="{TEAL}"/>' for y, r in ((-3.1, 20), (3.1, -20)))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="{TEAL}"/><g fill="{SAGE}">'
            f'<path d="M50 9.5 80.5 25.5V29.5H19.5V25.5Z" stroke="{SAGE}" stroke-width="2.4" stroke-linejoin="round"/>'
            f'<path d="M22 80.5H78V87H22Z"/><g transform="translate(50 55.3) scale(1.1) translate(-50 -57.3)"><path d="{body}"/><g transform="translate(59.6 43.6) rotate(24)"><path d="{head}"/>{eyes}</g></g></g></svg>')
def png(n, s=False): return Image.open(io.BytesIO(cairosvg.svg2png(svg(s).encode(), output_width=n, output_height=n))).convert('RGBA')
if __name__ == '__main__':
    open('src/app/icon.svg', 'w').write(svg())
    a = Image.new('RGBA', (180, 180), SAGE); m = png(156); a.paste(m, (12, 12), m); a.save('src/app/apple-icon.png')
    png(48).save('src/app/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)], append_images=[png(16, True), png(32)])
    open('src/ui/logo.ts', 'w').write("/** Site logo, drawn by design/logo.py. Inlined so the app and the single-file preview share it. */\nexport const LOGO = 'data:image/svg+xml;base64," + base64.b64encode(svg().encode()).decode() + "';\n")
    png(1024).save('/home/claude/bank-scan-logo.png'); open('/home/claude/bank-scan-logo.svg', 'w').write(svg())
    c = Image.new('RGB', (900, 420), SAGE); x = png(380); c.paste(x, (20, 20), x); p = 420
    for n in (16, 32, 48): i = png(n, n == 16); i2 = i.resize((n*3, n*3), 0); c.paste(i2, (p, 20), i2); c.paste(i, (p, 200), i); p += n*3 + 16
    d = Image.new('RGB', (440, 150), '#000'); i = png(96); d.paste(i, (20, 27), i); c.paste(d, (440, 260)); c.save('/tmp/sheet.png')
