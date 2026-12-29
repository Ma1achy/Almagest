"""Generate the deliverable comparison PNG: reference | hvic-v3 | yours
for the disc (Disc60 & Embedded cameras) and the dust lane (Disc60 vertical
lane profile + named dust-lane transverse crossing in higher orders).
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from score import load_probe_references, load_cameras, disp, levels

def draw_plot(draw, x0, y0, w, h, xs, series, title, xlabel, ylabel, font, font_sm):
    # Plot box
    pad_l, pad_r, pad_t, pad_b = 58, 18, 34, 42
    px0, py0 = x0 + pad_l, y0 + pad_t
    pw, ph = w - pad_l - pad_r, h - pad_t - pad_b
    draw.rectangle([x0, y0, x0 + w, y0 + h], fill='#ffffff', outline='#cfd8e0', width=1)
    draw.text((x0 + 14, y0 + 8), title, fill='#162e40', font=font)

    ymin = min(float(np.min(y)) for _, _, y in series)
    ymax = max(float(np.max(y)) for _, _, y in series)
    yr = max(ymax - ymin, 1e-9)
    ymin -= 0.08 * yr
    ymax += 0.12 * yr
    xmin, xmax = float(xs[0]), float(xs[-1])

    def to_px(x, y):
        tx = (x - xmin) / max(xmax - xmin, 1e-12)
        ty = (y - ymin) / max(ymax - ymin, 1e-12)
        return (px0 + tx * pw, py0 + ph - ty * ph)

    # Grid lines (5 horizontal)
    for i in range(5):
        yv = ymin + (ymax - ymin) * i / 4.0
        _, gy = to_px(xmin, yv)
        draw.line([(px0, gy), (px0 + pw, gy)], fill='#e5ebf0', width=1)
        lbl = f'{yv:.0f}' if ymax > 10 else f'{yv:.4f}'
        draw.text((x0 + 6, gy - 7), lbl, fill='#526575', font=font_sm)
    draw.rectangle([px0, py0, px0 + pw, py0 + ph], outline='#8fa1b0', width=1)

    # X ticks
    for i in range(5):
        xv = xmin + (xmax - xmin) * i / 4.0
        gx, _ = to_px(xv, ymin)
        draw.line([(gx, py0 + ph), (gx, py0 + ph + 4)], fill='#8fa1b0', width=1)
        lbl = f'{xv:.0f}' if xmax > 10 else f'{xv:.2f}'
        draw.text((gx - 12, py0 + ph + 6), lbl, fill='#526575', font=font_sm)
    draw.text((px0 + pw // 2 - 70, y0 + h - 18), xlabel, fill='#415666', font=font_sm)

    # Curves
    for name, color, ys in series:
        pts = [to_px(float(x), float(y)) for x, y in zip(xs, ys)]
        draw.line(pts, fill=color, width=3, joint='curve')

    # Legend (top-right inside plot)
    lx = px0 + 10
    ly = py0 + 6
    for name, color, _ in series:
        draw.line([(lx, ly + 7), (lx + 18, ly + 7)], fill=color, width=4)
        draw.text((lx + 24, ly), name, fill='#162e40', font=font_sm)
        lx += 18 + 24 + len(name) * 7 + 16

def main():
    sdir = Path(sys.argv[1])
    out_png = Path(sys.argv[2])
    ours_tag = sys.argv[3]
    ours_ms_suffix = sys.argv[4]      # e.g. iso_m0
    ours_cam_suffix = sys.argv[5]     # e.g. iso_plain
    ours_label = sys.argv[6]          # e.g. "Ours (Phys45 64x64x16)"

    finite, multiple, total = load_probe_references(sdir)
    cams = load_cameras()

    lc = lambda n: np.fromfile(sdir / n, dtype='<f4').reshape(64, 96, 3).astype(np.float64)
    lp = lambda n: np.fromfile(sdir / n, dtype='<f4').reshape(2314, 96, 3).astype(np.float64)

    hc_dir = [lc(f'hvic_cam{i}_caps.bin') + lc(f'hvic_cam{i}_lobes.bin') for i in range(3)]
    hc_ms  = [lc(f'hvic_cam{i}_ms.bin') for i in range(3)]
    rc_ms  = [lc(f'{ours_tag}_cam{i}_{ours_cam_suffix}.bin') for i in range(3)]

    font_path = '/System/Library/Fonts/Helvetica.ttc'
    f_title = ImageFont.truetype(font_path, 22)
    f_head  = ImageFont.truetype(font_path, 17)
    f_sm    = ImageFont.truetype(font_path, 13)

    # Layout: width = 1236 (3 x 384 panels + 2 x 12 gaps + 2 x 30 margins)
    W = 1236
    H = 980
    im = Image.new('RGB', (W, H), '#f4f6f8')
    draw = ImageDraw.Draw(im)

    draw.text((30, 14), f'Reciprocal Radiance Cascades (Stage 1)  •  Reference  |  HVIC-v3  |  {ours_label}',
              fill='#102433', font=f_title)

    # Row 1: Disc60 (index 1), Row 2: Embedded (index 2)
    for row_idx, (cam_i, cam_title) in enumerate([(1, 'Disc60 (96 × 64 CPU camera, 4×)'),
                                                  (2, 'Embedded cluster in dust lane (96 × 64 CPU camera, 4×)')]):
        name, e, a, b, tot, scale = cams[cam_i]
        img_ref = disp(tot, scale)
        img_hv  = disp(e + hc_dir[cam_i] + hc_ms[cam_i], scale)
        img_rc  = disp(e + hc_dir[cam_i] + rc_ms[cam_i], scale)
        lv_hv = levels(img_ref, img_hv)
        lv_rc = levels(img_ref, img_rc)
        sc_hv = levels(disp(a + b, scale), disp(hc_dir[cam_i] + hc_ms[cam_i], scale))
        sc_rc = levels(disp(a + b, scale), disp(hc_dir[cam_i] + rc_ms[cam_i], scale))

        y_top = 54 + row_idx * 308
        draw.text((30, y_top), cam_title, fill='#162e40', font=f_head)
        panels = [
            ('Reference (brute-force)', img_ref),
            (f'HVIC-v3 (p50/p99: {lv_hv[0]:.0f}/{lv_hv[1]:.0f}, scat {sc_hv[0]:.0f}/{sc_hv[1]:.0f})', img_hv),
            (f'{ours_label} (p50/p99: {lv_rc[0]:.0f}/{lv_rc[1]:.0f}, scat {sc_rc[0]:.0f}/{sc_rc[1]:.0f})', img_rc),
        ]
        for col_i, (plabel, arr) in enumerate(panels):
            x_left = 30 + col_i * (384 + 12)
            draw.text((x_left, y_top + 22), plabel, fill='#365160', font=f_sm)
            pil_p = Image.fromarray(arr).resize((384, 256), Image.Resampling.NEAREST)
            im.paste(pil_p, (x_left, y_top + 40))

    # Row 3: Two quantitative dust-lane plots side by side
    y_bot = 674
    plot_w = 582
    plot_h = 286

    # Left plot: Disc60 vertical green profile through the dust lane (rows 20..49)
    _, e1, _, _, tot1, scale1 = cams[1]
    prof = lambda arr: np.median(disp(arr, scale1)[:, 24:72, 1], axis=1)[20:50]
    p_prim = prof(e1)
    p_ref  = prof(tot1)
    p_hv   = prof(e1 + hc_dir[1] + hc_ms[1])
    p_rc   = prof(e1 + hc_dir[1] + rc_ms[1])
    draw_plot(draw, 30, y_bot, plot_w, plot_h,
              np.arange(20, 50),
              [('Primary', '#9aa5b1', p_prim),
               ('Ref', '#102d55', p_ref),
               ('HVIC-v3', '#c0392b', p_hv),
               ('Ours', '#027d78', p_rc)],
              'Disc60 green profile through dust lane (median cols 24-71)',
              'Camera row (top -> bottom)', 'Green level', f_head, f_sm)

    # Right plot: Named dust lane transverse crossing (twalk 2162..2288) — HIGHER ORDERS ALONE (green mean)
    h_ms_p = lp('hvic_probes_ms.bin')
    r_ms_p = lp(f'{ours_tag}_{ours_ms_suffix}.bin')
    tw = slice(2162, 2288)
    xs_tw = np.linspace(1.3245, 1.4495, 126)
    y_ref_ms = multiple[tw, :, 1].mean(axis=1)
    y_hv_ms  = h_ms_p[tw, :, 1].mean(axis=1)
    y_rc_ms  = r_ms_p[tw, :, 1].mean(axis=1)
    draw_plot(draw, 30 + plot_w + 12, y_bot, plot_w, plot_h,
              xs_tw,
              [('Ref MS', '#102d55', y_ref_ms),
               ('HVIC-v3 1D col', '#c0392b', y_hv_ms),
               ('Ours 3D RC', '#027d78', y_rc_ms)],
              'Named dust-lane transverse crossing (higher orders alone, green)',
              'Galactic x (scene units, y=-0.215, z=0)', 'Mean intensity', f_head, f_sm)

    im.save(out_png)
    print(f'Saved {out_png} ({im.size})')

if __name__ == '__main__':
    main()
