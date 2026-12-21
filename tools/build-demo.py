"""Refresh the self-contained GitHub Pages demo from Android assets."""
from pathlib import Path
import shutil

root = Path(__file__).resolve().parents[1]
assets = root / 'app/src/main/assets'
html = (assets / 'index.html').read_text(encoding='utf-8').replace(
    '<!-- DAYFRAME_PREVIEW -->', '<script>window.DAYFRAME_PREVIEW = true;</script>')
for path in assets.glob('*.js'):
    html = html.replace('<script src="' + path.name + '"></script>',
                        '<script>\n' + path.read_text(encoding='utf-8') + '\n</script>')
(root / 'docs/index.html').write_text(html, encoding='utf-8', newline='\n')
shutil.copy2(assets / 'weather-panels.jpg', root / 'docs/weather-panels.jpg')
