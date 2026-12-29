"""Label the fixed first six catalogue fields and visit diagnostic."""

from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont
from replay import frozen


def plate(rows, columns, labels, title, subtitle, path):
    w, h = rows[0].size
    sheet = Image.new("RGB", (w + 116, 164 + len(rows) * (h + 4)), "#0d151e")
    pen = ImageDraw.Draw(sheet)

    def label(x, y, s, size, colour="white"):
        pen.text(
            (x, y),
            s,
            font=ImageFont.truetype(
                "/System/Library/Fonts/Supplemental/Arial.ttf", size
            ),
            fill=colour,
        )

    label(22, 17, title, 31)
    label(22, 63, subtitle, 18, "#adbdcf")
    for i, col in enumerate(columns):
        label(100 + i * w // len(columns), 103, col, 18, "#95dece")
    for i, row in enumerate(rows):
        y = 134 + i * (h + 4)
        sheet.paste(row, (100, y))
        label(14, y + h // 2 - 9, labels[i], 16, "#adbdcf")
    sheet.save(path, quality=96, subsampling=0)


def figures(folder):
    jobs = frozen("gallery")
    plate(
        [Image.open(folder / f"example{i}.png") for i in range(10, 16)],
        [
            "Legacy",
            "Source + shot noise",
            "Independent sky",
            "Observed · off",
            "Observed · on",
        ],
        [str(j["target"]) for j in jobs[10:16]],
        "Legacy grz   /   SGA fields",
        "Fixed survey stretch. The final two columns share a sky exposure. Rows follow frozen catalogue order.",
        folder / "fields.jpg",
    )
    plate(
        [
            Image.open(folder / "visits.png").crop((0, i * 204, 1020, (i + 1) * 204))
            for i in range(3)
        ],
        ["Single visit", "Legacy coadd", "Rebuilt coadd", "Residual", "Injected PSF"],
        list("grz"),
        "DECam   /   35.1°, −4.1°",
        "Each sky stamp uses its own MAD stretch. Residuals are magnified. The PSF uses a log-like intensity scale.",
        folder / "exposures.jpg",
    )


if __name__ == "__main__":
    figures(Path(sys.argv[1]))
