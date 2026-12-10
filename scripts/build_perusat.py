"""Prepara las imágenes del Sistema Satelital Peruano (CONIDA) para el visor de seguimiento satelital.

Uso:
    python3 scripts/build_perusat.py CARPETA_ORIGEN

CARPETA_ORIGEN es la carpeta descargada de Google Drive ("Imagenes PeruSat - OP").
El nombre de cada imagen empieza con el código INFOBRAS de la obra. El formato
de CONIDA es CODIGO_CUI_[TRAMO_]AAAAMMDD_SENSOR, por ejemplo
"91876_2234362_T1_20260712_PER1.jpg" o "52010_2186942_20250214_SPOT6.jpg":
de ahí se toman la fecha, el tramo (T1 -> "Tramo 1") y el sensor (PER1 ->
"PeruSat-1", SPOT6 -> "SPOT-6"). Otros nombres sirven si empiezan con el código;
si traen una fecha (AAAA-MM-DD, AAAAMMDD o DD-MM-AAAA) se usa para la línea de tiempo.

El script:
  1. convierte cada imagen a JPG para la web (lado mayor 2400 px) y crea una
     miniatura (lado mayor 360 px) en assets/perusat/<codigo>/;
  2. si la imagen es un GeoTIFF en coordenadas geográficas (EPSG:4326), guarda
     sus límites para superponerla sobre el mapa;
  3. reescribe assets/perusat-images.js con el registro por código INFOBRAS.

Necesita Pillow (pip install pillow). Las obras sin imagen no cambian.
"""
import json
import re
import sys
from datetime import date
from pathlib import Path

from PIL import Image, TiffTags

Image.MAX_IMAGE_PIXELS = None  # las escenas satelitales superan el límite por defecto

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / "assets" / "perusat"
REGISTRO = RAIZ / "assets" / "perusat-images.js"
EXTENSIONES = {".tif", ".tiff", ".jpg", ".jpeg", ".png", ".webp"}
LADO_WEB = 2400
LADO_MINI = 360
SENSORES = {"PER1": "PeruSat-1", "PERUSAT1": "PeruSat-1", "SPOT6": "SPOT-6", "SPOT7": "SPOT-7"}
PATRON_CONIDA = re.compile(r"^(\d+)_(\d+)_(?:T(\d+)_)?(\d{8})_([A-Za-z0-9]+)$")


def fecha_de(nombre):
    """Devuelve la fecha AAAA-MM-DD que aparezca en el nombre, o None."""
    patrones = [
        (r"(20\d{2})[-_.](\d{2})[-_.](\d{2})", (1, 2, 3)),
        (r"(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)", (1, 2, 3)),
        (r"(\d{2})[-_.](\d{2})[-_.](20\d{2})", (3, 2, 1)),
    ]
    for patron, (ia, im, id_) in patrones:
        for m in re.finditer(patron, nombre):
            try:
                return date(int(m.group(ia)), int(m.group(im)), int(m.group(id_))).isoformat()
            except ValueError:
                continue
    return None


def limites_geotiff(img):
    """Límites [[sur, oeste], [norte, este]] de un GeoTIFF en EPSG:4326, si los tiene."""
    tags = getattr(img, "tag_v2", None)
    if not tags:
        return None
    escala = tags.get(33550)  # ModelPixelScaleTag
    punto = tags.get(33922)   # ModelTiepointTag
    claves = tags.get(34735)  # GeoKeyDirectoryTag
    if not (escala and punto and claves):
        return None
    claves = list(claves)
    geograficas = any(claves[i] == 2048 and claves[i + 3] == 4326 for i in range(4, len(claves) - 3, 4))
    if not geograficas:
        return None
    sx, sy = escala[0], escala[1]
    i, j, _, x0, y0, _ = punto[:6]
    oeste = x0 - i * sx
    norte = y0 + j * sy
    este = oeste + img.width * sx
    sur = norte - img.height * sy
    if not (-90 <= sur < norte <= 90 and -180 <= oeste < este <= 180):
        return None
    return [[round(sur, 7), round(oeste, 7)], [round(norte, 7), round(este, 7)]]


def a_rgb(img):
    if img.mode in ("RGB", "L"):
        return img.convert("RGB")
    if img.mode in ("I;16", "I;16B", "I", "F"):
        # Estira el rango de 16 bits a 8 bits con percentiles para no oscurecer la escena.
        gris = img.convert("F")
        muestra = gris.copy()
        muestra.thumbnail((800, 800))
        leer = getattr(muestra, "get_flattened_data", None) or muestra.getdata
        datos = sorted(leer())
        bajo, alto = datos[int(len(datos) * 0.02)], datos[int(len(datos) * 0.98)] or 1
        escala = 255.0 / max(alto - bajo, 1)
        return gris.point(lambda v: (v - bajo) * escala).convert("L").convert("RGB")
    return img.convert("RGB")


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    origen = Path(sys.argv[1]).expanduser()
    registro = {}
    omitidas = []
    for archivo in sorted(p for p in origen.rglob("*") if p.suffix.lower() in EXTENSIONES):
        m = re.match(r"\s*(\d{3,})", archivo.stem)
        if not m:
            omitidas.append(archivo.name)
            continue
        codigo = m.group(1)
        conida = PATRON_CONIDA.match(archivo.stem)
        tramo = f"Tramo {int(conida.group(3))}" if conida and conida.group(3) else None
        sensor = SENSORES.get(conida.group(5).upper(), conida.group(5)) if conida else None
        fecha = fecha_de(conida.group(4)) if conida else fecha_de(archivo.stem[m.end():])
        base = fecha or re.sub(r"[^\w-]+", "-", archivo.stem[m.end():]).strip("-_").lower() or "imagen"
        if tramo:
            base = f"t{conida.group(3)}-{base}"
        carpeta = DESTINO / codigo
        carpeta.mkdir(parents=True, exist_ok=True)
        with Image.open(archivo) as img:
            limites = limites_geotiff(img)
            reducida = img.copy()
            reducida.thumbnail((LADO_WEB, LADO_WEB))  # reducir antes de convertir: las escenas son enormes
            rgb = a_rgb(reducida)
            web = rgb
            web.save(carpeta / f"{base}.jpg", "JPEG", quality=82, optimize=True, progressive=True)
            mini = rgb.copy()
            mini.thumbnail((LADO_MINI, LADO_MINI))
            mini.save(carpeta / f"{base}-mini.jpg", "JPEG", quality=78, optimize=True)
        entrada = {
            "date": fecha,
            "sensor": sensor,
            "tramo": tramo,
            "label": None if fecha else archivo.stem[m.end():].strip(" -_") or archivo.stem,
            "src": f"assets/perusat/{codigo}/{base}.jpg",
            "thumb": f"assets/perusat/{codigo}/{base}-mini.jpg",
            "file": archivo.name,
        }
        if limites:
            entrada["bounds"] = limites
        registro.setdefault(codigo, []).append({k: v for k, v in entrada.items() if v is not None})
        print(f"{archivo.name} -> {entrada['src']}{' (georreferenciada)' if limites else ''}")

    for imagenes in registro.values():
        imagenes.sort(key=lambda e: (e.get("date") or "", e.get("tramo") or ""))
    contenido = (
        "/* Imágenes del Sistema Satelital Peruano (CONIDA) por código INFOBRAS.\n"
        "   Generado con scripts/build_perusat.py; no editar a mano. */\n"
        f"window.PERUSAT_IMAGES = {json.dumps(registro, ensure_ascii=False, indent=2)};\n"
    )
    REGISTRO.write_text(contenido, encoding="utf-8")
    total = sum(len(v) for v in registro.values())
    print(f"\n{total} imágenes de {len(registro)} obras -> {REGISTRO.relative_to(RAIZ)}")
    if omitidas:
        print("Sin código INFOBRAS al inicio del nombre (omitidas):", ", ".join(omitidas))


if __name__ == "__main__":
    main()
