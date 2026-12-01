"""Gera o mapa estático da landing (frontend/public/hotel/mapa/curumim.jpg).

Baixa uma vez 30 blocos do OpenStreetMap ao redor do hotel, junta, pinta nas cores
da landing, apaga o rótulo de outro hotel ("Hotel Galo") e recorta o trecho
hotel → praia. O site não chama o OpenStreetMap: serve só a imagem pronta.

Uso (precisa de Pillow):
    python3 scripts/landing-map/render-map.py <pasta-dos-blocos> frontend/public/hotel/mapa/curumim.jpg

A posição do pino e da linha até o mar na landing (HotelLanding.tsx) depende deste
recorte. Se mudar CROP ou a coordenada, recalcule as porcentagens que o script imprime.
Atribuição obrigatória na página: "© colaboradores do OpenStreetMap".
"""
import math
import pathlib
import sys
import time
import urllib.request

from PIL import Image, ImageDraw

LAT, LON, ZOOM = -29.6245758, -49.9389035, 17
COLS, ROWS = 6, 5
# Recorte em pixels do mosaico: hotel à esquerda, praia e mar à direita.
CROP = (430, 300, 1330, 975)
# Rótulo "Hotel Galo" no mosaico, coberto com o fundo da quadra.
OTHER_HOTEL_LABEL = (944, 770, 998, 799)

WATER, BEACH1, BEACH2 = (170, 211, 223), (231, 217, 167), (255, 241, 186)
LIGHT, DARK = (255, 253, 249), (120, 136, 138)
SEA, SAND = (196, 223, 226), (239, 228, 202)


def tile_xy():
    n = 2 ** ZOOM
    x = (LON + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) / 2 * n
    return x, y


def fetch(tiles: pathlib.Path, x0: int, y0: int):
    tiles.mkdir(parents=True, exist_ok=True)
    for ty in range(y0, y0 + ROWS):
        for tx in range(x0, x0 + COLS):
            file = tiles / f"{ZOOM}_{tx}_{ty}.png"
            if file.exists():
                continue
            request = urllib.request.Request(
                f"https://tile.openstreetmap.org/{ZOOM}/{tx}/{ty}.png",
                headers={"User-Agent": "portalhotel-landing-static-map/1.0 (one-off render)"},
            )
            file.write_bytes(urllib.request.urlopen(request, timeout=20).read())
            time.sleep(0.3)  # política de uso do OSM: poucos pedidos, devagar


def near(pixel, color, tolerance):
    distance = math.sqrt(sum((pixel[i] - color[i]) ** 2 for i in range(3)))
    return max(0.0, 1 - distance / tolerance)


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def recolor(image: Image.Image):
    cache = {}

    def style(pixel):
        if pixel not in cache:
            lum = (0.299 * pixel[0] + 0.587 * pixel[1] + 0.114 * pixel[2]) / 255
            color = mix(DARK, LIGHT, min(1.0, max(0.0, (lum - 0.35) / 0.65)) ** 1.3)
            color = mix(color, SEA, near(pixel, WATER, 40))
            color = mix(color, SAND, max(near(pixel, BEACH1, 38), near(pixel, BEACH2, 38)))
            cache[pixel] = tuple(int(round(v)) for v in color)
        return cache[pixel]

    image.putdata([style(p) for p in image.getdata()])


def main():
    tiles, output = pathlib.Path(sys.argv[1]), sys.argv[2]
    x, y = tile_xy()
    x0, y0 = int(x) - 2, int(y) - 2
    fetch(tiles, x0, y0)
    mosaic = Image.new("RGB", (COLS * 256, ROWS * 256))
    for j in range(ROWS):
        for i in range(COLS):
            tile = Image.open(tiles / f"{ZOOM}_{x0 + i}_{y0 + j}.png").convert("RGB")
            mosaic.paste(tile, (i * 256, j * 256))
    ImageDraw.Draw(mosaic).rectangle(OTHER_HOTEL_LABEL, fill=(242, 239, 233))
    recolor(mosaic)
    crop = mosaic.crop(CROP)
    crop.save(output, quality=86, optimize=True, progressive=True)
    hx, hy = (x - x0) * 256 - CROP[0], (y - y0) * 256 - CROP[1]
    print(f"pino: left {hx / crop.width:.1%}, top {hy / crop.height:.1%}")


if __name__ == "__main__":
    main()
