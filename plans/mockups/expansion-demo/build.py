from pathlib import Path
html = Path("template.html").read_text()
for f in ["fonts.css","style.css","factory.svg","app.js"]:
    html = html.replace("{{"+f+"}}", Path(f).read_text())
Path("web/index.html").write_text(html)
