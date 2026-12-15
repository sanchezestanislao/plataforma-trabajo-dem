"""Arma las dos salidas a partir de src/.

index.html   la demo con datos de ejemplo, en un solo archivo, para el artefacto de Claude.
sitio/       la versión real: la web publicable e instalable, conectada al servidor (cualquier hosting estático).
"""
import hashlib
import json
import pathlib
import re
import shutil

raiz = pathlib.Path(__file__).parent
src = raiz / "src"
sitio = raiz / "sitio"


def leer(nombre):
    return (src / nombre).read_text(encoding="utf-8")


def plantilla(real):
    """La plantilla tiene partes solo de la demo (<!--DEMO-->…<!--/DEMO-->) y partes solo de la versión real (<!--REAL … REAL-->)."""
    html = leer("plantilla.html")
    if real:
        html = re.sub(r"<!--DEMO-->.*?<!--/DEMO-->\n", "", html, flags=re.S)
        html = re.sub(r"<!--REAL\n(.*?)REAL-->\n", r"\1", html, flags=re.S)
    else:
        html = re.sub(r"<!--REAL\n.*?REAL-->\n", "", html, flags=re.S)
        html = html.replace("<!--DEMO-->\n", "").replace("<!--/DEMO-->\n", "")
    assert "DEMO-->" not in html and "REAL-->" not in html and "<!--REAL" not in html
    return html


def poner(html, partes):
    for marca, texto in partes.items():
        assert html.count(marca) == 1, marca
        if marca.startswith("/*"):  # lo que va dentro de <style> o <script> no puede cerrarlos
            assert "</script" not in texto.lower() and "</style" not in texto.lower(), marca
        html = html.replace(marca, texto)
    return html


def huella(*trozos):
    h = hashlib.sha256()
    for t in trozos:
        h.update(t if isinstance(t, bytes) else t.encode("utf-8"))
    return h.hexdigest()[:12]


CABEZA = """<meta name="robots" content="noindex">
<meta name="theme-color" content="#1A2233">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" href="iconos/icono-192.png">
<link rel="apple-touch-icon" href="iconos/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Plataforma">
<style>@font-face{font-family:"Overpass";font-style:normal;font-weight:100 900;font-display:swap;src:url(tipografia/overpass-latin-wght-normal.woff2) format("woff2")}</style>"""

FUENTE_EXTERNA = '<link href="https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;800&display=swap" rel="stylesheet">\n'

INSTALAR = """<section class="instalar" id="instalar" hidden aria-label="Instalar la aplicación">
  <p id="instalar-texto"></p>
  <button class="btn chico primario" type="button" id="instalar-si">Instalar</button>
  <button class="btn chico" type="button" id="instalar-no">Ahora no</button>
</section>"""

# El navegador solo acepta código y datos de este sitio y del servidor de la plataforma.
PAGINA_404 = """<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Plataforma de trabajo</title>
</head>
<body style="margin:0;padding:32px 20px;font:16px/1.5 system-ui,sans-serif">
<h1 style="font-size:22px;margin:0 0 8px">Esta dirección no existe</h1>
<p style="margin:0"><a href="/">Ir a la plataforma</a></p>
</body>
</html>
"""

CABECERAS = """/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(self)
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' __SERVIDOR__; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
/
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
/tipografia/*
  Cache-Control: public, max-age=31536000, immutable
/app.*
  Cache-Control: public, max-age=31536000, immutable
/qr.*
  Cache-Control: public, max-age=31536000, immutable
/lector.*
  Cache-Control: public, max-age=31536000, immutable
/tema.*
  Cache-Control: public, max-age=31536000, immutable
"""

FONDO, APAGADA, VERDE = "#1A2233", "#35425F", "#27B56C"


def icono(lado, margen, redondeado):
    """Tres luces en vertical sobre la carcasa: la de abajo, en verde.
    `margen` es la fracción libre arriba y abajo; el ícono adaptable de Android pide más aire."""
    from PIL import Image, ImageDraw

    k = 4
    n = lado * k
    im = Image.new("RGBA", (n, n), FONDO)
    d = ImageDraw.Draw(im)
    util = n * (1 - 2 * margen)
    diam = util * 0.27
    paso = (util - diam) / 2
    for i, color in enumerate([APAGADA, APAGADA, VERDE]):
        cy = n * margen + diam / 2 + i * paso
        d.ellipse([n / 2 - diam / 2, cy - diam / 2, n / 2 + diam / 2, cy + diam / 2], fill=color)
    if redondeado:
        mascara = Image.new("L", (n, n), 0)
        ImageDraw.Draw(mascara).rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * 0.22), fill=255)
        im.putalpha(mascara)
    else:
        im = im.convert("RGB")
    return im.resize((lado, lado), Image.LANCZOS)


def armar_demo():
    html = poner(plantilla(False), {
        "<!--CABEZA-->\n": "", "<!--INSTALAR-->\n": "", "<!--GUION-->\n": "", "<!--/GUION-->\n": "",
        "<!--TEMA-->": "<script>\n" + leer("tema.js") + "</script>",
        "/*ESTILOS*/": leer("estilos.css"), "/*LOGICA*/": leer("logica.js") + "\n" + leer("planilla.js"), "/*VISTAS*/": leer("vistas.js"),
    })
    (raiz / "index.html").write_text(html, encoding="utf-8")
    return len(html.encode("utf-8"))


def armar_sitio():
    servidor = json.loads((raiz / "supabase" / "config.json").read_text(encoding="utf-8"))
    assert servidor["url"].startswith("https://") and servidor["clave"].startswith("sb_publishable_"), "config.json: solo la llave pública"
    (sitio / "iconos").mkdir(parents=True, exist_ok=True)
    for viejo in list(sitio.glob("app.*.js")) + list(sitio.glob("qr.*.js")) + list(sitio.glob("lector.*.js")) + list(sitio.glob("tema.*.js")):
        viejo.unlink()

    # La apariencia elegida se aplica antes de dibujar. Va en un archivo aparte porque el sitio no admite código dentro de la página.
    tema = leer("tema.js")
    nombre_tema = "tema." + huella(tema) + ".js"
    (sitio / nombre_tema).write_text(tema, encoding="utf-8")

    # El generador de QR va aparte: solo lo cargan la pantalla de la sede y administración.
    qr = leer("terceros/qrcode-generator.js")
    nombre_qr = "qr." + huella(qr) + ".js"
    (sitio / nombre_qr).write_text(qr, encoding="utf-8")

    # El lector de QR (jsQR) también va aparte y no se guarda de antemano en el teléfono: lo carga el fichaje solo donde el
    # navegador no trae uno propio (iPhone, Firefox, computadoras). Su licencia viaja con él.
    lector = "/*! jsQR 1.4.0, Apache License 2.0: terceros/LICENCIA-jsQR.txt, https://github.com/cozmo/jsQR */\n" + leer("terceros/jsQR.js")
    nombre_lector = "lector." + huella(lector) + ".js"
    (sitio / nombre_lector).write_text(lector, encoding="utf-8")
    (sitio / "terceros").mkdir(exist_ok=True)
    shutil.copyfile(src / "terceros" / "LICENCIA-jsQR.txt", sitio / "terceros" / "LICENCIA-jsQR.txt")

    config = {"url": servidor["url"], "clave": servidor["clave"], "qr": nombre_qr, "lector": nombre_lector}
    app = "\n".join(["const CONFIG = " + json.dumps(config) + ";", leer("logica.js"), leer("planilla.js"), leer("real.js"), leer("vistas.js"), leer("sitio.js")])
    nombre_app = "app." + huella(app) + ".js"
    (sitio / nombre_app).write_text(app, encoding="utf-8")

    html = poner(plantilla(True), {"<!--CABEZA-->": CABEZA, "<!--INSTALAR-->": INSTALAR, "/*ESTILOS*/": leer("estilos.css"),
                                   "<!--TEMA-->": '<script src="' + nombre_tema + '"></script>'})
    html, n = re.subn(r"<!--GUION-->.*?<!--/GUION-->", '<script src="' + nombre_app + '"></script>', html, flags=re.S)
    assert n == 1 and "<script>" not in html
    viejo = "<title>Prototipo de fichaje y jornadas</title>"
    assert html.count(viejo) == 1
    html = html.replace(viejo, "<title>Plataforma de trabajo</title>")
    # La tipografía se sirve desde el propio sitio: funciona sin conexión y no depende de terceros.
    assert html.count(FUENTE_EXTERNA) == 1
    html = html.replace(FUENTE_EXTERNA, "")
    (sitio / "index.html").write_text(html, encoding="utf-8")
    (sitio / "tipografia").mkdir(exist_ok=True)
    fuentes = ["overpass-latin-wght-normal.woff2", "LICENCIA-Overpass.txt"]
    for nombre in fuentes:
        shutil.copyfile(src / "tipografia" / nombre, sitio / "tipografia" / nombre)

    manifest = leer("manifest.webmanifest")
    json.loads(manifest)
    (sitio / "manifest.webmanifest").write_text(manifest, encoding="utf-8")

    iconos = {
        "icono-192.png": (192, 0.15, True),
        "icono-512.png": (512, 0.15, True),
        "icono-adaptable-512.png": (512, 0.22, False),
        "apple-touch-icon.png": (180, 0.15, False),
    }
    try:
        for nombre, medidas in iconos.items():
            icono(*medidas).save(sitio / "iconos" / nombre, optimize=True)
    except ImportError:
        # Sin Pillow no se pueden redibujar: sirven los que ya están en el repositorio.
        faltan = [n for n in iconos if not (sitio / "iconos" / n).exists()]
        assert not faltan, "Instalá Pillow (pip install pillow) para generar los íconos: " + ", ".join(faltan)
        print("aviso: sin Pillow, se conservan los íconos existentes")

    base = ["./", nombre_app, nombre_qr, nombre_tema, "manifest.webmanifest", "tipografia/" + fuentes[0]] + ["iconos/" + n for n in iconos]
    rutas = [sitio / "index.html", sitio / nombre_app, sitio / nombre_qr, sitio / nombre_tema, sitio / "manifest.webmanifest", sitio / "tipografia" / fuentes[0]] + [sitio / "iconos" / n for n in iconos]
    version = huella(*[r.read_bytes() for r in rutas])
    sw = leer("sw.js")
    assert sw.count("__VERSION__") == 1 and sw.count("__BASE__") == 1
    (sitio / "sw.js").write_text(sw.replace("__VERSION__", version).replace("__BASE__", json.dumps(base)), encoding="utf-8")

    (sitio / "_headers").write_text(CABECERAS.replace("__SERVIDOR__", servidor["url"]), encoding="utf-8")
    (sitio / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    # Con 404.html, el hosting contesta 404 a lo que no existe en vez de mandar la página principal: así un teléfono
    # nunca guarda una página en lugar de la aplicación mientras se publica una versión nueva.
    (sitio / "404.html").write_text(PAGINA_404, encoding="utf-8")
    return len(html.encode("utf-8")), len(app.encode("utf-8")), version


print("index.html (demo)", armar_demo(), "bytes")
peso, peso_app, version = armar_sitio()
print("sitio/index.html", peso, "bytes; aplicación", peso_app, "bytes; versión", version)
