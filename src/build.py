"""Builds dist/hexa-pipe-water-rush.html: a single self-contained file (JS + images inlined)."""
import base64, os, re, json
ROOT = os.path.dirname(os.path.abspath(__file__))
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
order = re.findall(r'<script src="(js/[^"]+)"></script>', html)
embed = {}
for f in sorted(os.listdir(os.path.join(ROOT, 'assets'))):
    if f.endswith('.png'):
        b = open(os.path.join(ROOT, 'assets', f), 'rb').read()
        embed[f[:-4]] = 'data:image/png;base64,' + base64.b64encode(b).decode()
js = 'window.HP_EMBED=' + json.dumps(embed) + ';\n'
for f in order:
    js += '\n/* ---- ' + f + ' ---- */\n' + open(os.path.join(ROOT, f), encoding='utf-8').read()
block = re.search(r'<!--SCRIPTS-->.*<!--/SCRIPTS-->', html, re.S).group(0)
out = html.replace(block, '<script>\n' + js.replace('</script>', '<\\/script>') + '\n</script>')
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
p = os.path.join(ROOT, 'dist', 'hexa-pipe-water-rush.html')
open(p, 'w', encoding='utf-8').write(out)
print('built', p, len(out) // 1024, 'KB')
