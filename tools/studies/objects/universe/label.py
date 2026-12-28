"""Puts distance, redshift and age on raw frames and encodes them.
usage: label.py OUT.mp4 W H FPS TITLE FRAMES.rgb LOG [FRAMES.rgb LOG ...]"""
import json
from pathlib import Path
import re
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

out, w, h, fps, title = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], sys.argv[5]
font = ImageFont.truetype("DejaVuSans.ttf", max(12, w // 80))
p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", fps, "-i", "-", "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
temperature_k = json.loads(subprocess.check_output(["node", Path(__file__).with_name("history.mjs")]))["firstLightKelvin"]
means = []
for f, log in zip(sys.argv[6::2], sys.argv[7::2]):
    rows = [dict(re.findall(r"(\w+) ([\d.e+-]+)", l)) for l in open(log) if " mean " in l]
    with open(f, "rb") as src:
        for r in rows:
            b = src.read(3 * w * h)
            if len(b) < 3 * w * h:
                break
            a = np.frombuffer(b, np.uint8).reshape(h, w, 3)
            means.append(a.mean())
            d, z, t = float(r["distance"]), float(r["z"]), float(r["age"])
            text = title
            if "%" in title:
                far = f"{d * 1000:,.0f} kpc" if d < 1 else f"{d:,.0f} Mpc"
                old = f"{t:.1f} billion years" if t >= 1 else f"{t * 1000:.0f} million years" if t > 0.002 else f"{t * 1000:.2g} million years"
                note = "" if z < 14 else "   dark ages: nothing to see by eye" if z < 230 else f"   the sky itself glows: {temperature_k * (1 + z):,.0f} K, exposure closed down"
                text = f"{far} from home   redshift {z:.3g}   {old} after the start{note}"
            im = Image.fromarray(a)
            ImageDraw.Draw(im).text((w // 60, h - w // 40), text, fill=(200, 200, 200), font=font)
            p.stdin.write(im.tobytes())
p.stdin.close()
p.wait()
m = np.array(means)
step = np.abs(np.diff(m)) / np.maximum(m[1:], 8)
# a flash is a rise and fall: changes of more than 5 % that turn back within half a second
flips = [i for i in range(1, len(step)) if step[i] > 0.05 and step[i - 1] > 0.05 and (m[i + 1] - m[i]) * (m[i] - m[i - 1]) < 0]
print(out.split("/")[-1], len(m), "frames; largest change of mean light in one frame", f"{step.max():.3f}", "at", int(step.argmax()), "; flashes", len(flips))
