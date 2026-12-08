#!/usr/bin/env python3
"""Reproducible vertical cut for AD09 — owner review only.

Visual sources: uploaded TerraNex farm footage only, plus one generated generic
cash insert (the brief explicitly allows a simple money insert). No animals or
farm visuals are generated. The complete official logo image is used on the end card.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

PROJECT = Path(__file__).resolve().parent
ROOT = PROJECT.parents[5]
MARKETING = ROOT / "التسويق-والإدارة"
OPS = MARKETING / "04-الإنتاج" / "terranex-ops"
ENGINE = OPS / "engine"
RAW = MARKETING / "03-مكتبة-الوسائط" / "خام" / "2026-11"
VIDEO = RAW / "فيديوهات-حيوانات-ومزارع"
IMAGES = RAW / "صور-حيوانات-ومزارع"
ASSETS = PROJECT / "assets"
VOICE = PROJECT / "voice"
WORK = PROJECT / "render"
DELIVERY = MARKETING / "05-التسليم-والنشر" / "بانتظار-مراجعة-المالك" / "فيديوهات" / "2026-12"
VIDEO_NAME = "AD09-مش-كل-اللي-بيتشاف-هو-اللي-بيتحسب-40ث.mp4"
COVER_NAME = "AD09-cover-1080x1920.jpg"
SRT_NAME = "AD09-مش-كل-اللي-بيتشاف-هو-اللي-بيتحسب-ar.srt"
W, H, FPS = 1080, 1920, 30
TOTAL = 40.0

sys.path.insert(0, str(ENGINE))
import brand as B  # noqa: E402

try:
    import imageio_ffmpeg
    FF = imageio_ffmpeg.get_ffmpeg_exe()
except Exception as exc:  # pragma: no cover - environment setup error
    raise SystemExit("imageio-ffmpeg is required; run bash setup.sh first") from exc


def run(cmd: list[str]) -> None:
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError("Command failed:\n" + " ".join(cmd) + "\n" + p.stderr[-4000:])


def media_duration(path: Path) -> float:
    """Read a media duration using the bundled ffmpeg parser, without ffprobe."""
    p = subprocess.run([FF, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):([\d.]+)", p.stderr)
    if not match:
        raise ValueError(f"Could not read media duration: {path}")
    return int(match.group(1)) * 3600 + int(match.group(2)) * 60 + float(match.group(3))


def rgba(hex_color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    return (*B.hex2rgb(hex_color), alpha)


def write_png(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)


def clip_filter(slow: float = 1.0, fade_in: float = 0.0, fade_out: float = 0.0,
                duration: float = 0.0, pad_clone: float = 0.0) -> str:
    filters: list[str] = []
    if slow != 1.0:
        filters.append(f"setpts={slow:.5f}*(PTS-STARTPTS)")
    if pad_clone > 0:
        filters.append(f"tpad=stop_mode=clone:stop_duration={pad_clone:.3f}")
    filters.extend([
        f"scale={W}:{H}:force_original_aspect_ratio=increase",
        f"crop={W}:{H}",
        "eq=contrast=1.06:brightness=-0.012:saturation=1.035:gamma=0.985",
        "colorbalance=rs=0.012:gs=0.004:bs=-0.008:rm=-0.005:gm=0:bm=0.004",
        "vignette=PI/6",
        f"fps={FPS}",
        "setsar=1",
    ])
    if fade_in > 0:
        filters.append(f"fade=t=in:st=0:d={fade_in:.3f}")
    if fade_out > 0:
        filters.append(f"fade=t=out:st={max(0.0, duration - fade_out):.3f}:d={fade_out:.3f}")
    return ",".join(filters)


def video_segment(source: Path, out: Path, *, start: float, duration: float,
                  slow: float = 1.0, fade_in: float = 0.0, fade_out: float = 0.0,
                  pad_clone: float = 0.0) -> None:
    vf = clip_filter(slow=slow, fade_in=fade_in, fade_out=fade_out,
                     duration=duration, pad_clone=pad_clone)
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    if start > 0:
        cmd.extend(["-ss", f"{start:.3f}"])
    cmd.extend([
        "-i", str(source), "-t", f"{duration:.3f}", "-vf", vf,
        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", str(out),
    ])
    run(cmd)


def still_segment(source: Path, out: Path, *, duration: float, zoom_step: float,
                  fade_in: float = 0.0, fade_out: float = 0.0,
                  darken: float = 0.0) -> None:
    filters = [
        f"scale={W}:{H}:force_original_aspect_ratio=increase",
        f"crop={W}:{H}",
        f"zoompan=z='min(1+{zoom_step:.6f}*on,1.045)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={W}x{H}:fps={FPS}",
        f"eq=contrast=1.07:brightness={darken:.3f}:saturation=0.98",
        f"fps={FPS}", "setsar=1",
    ]
    if fade_in > 0:
        filters.append(f"fade=t=in:st=0:d={fade_in:.3f}")
    if fade_out > 0:
        filters.append(f"fade=t=out:st={max(0.0, duration - fade_out):.3f}:d={fade_out:.3f}")
    cmd = [
        FF, "-y", "-hide_banner", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS),
        "-i", str(source), "-t", f"{duration:.3f}", "-vf", ",".join(filters), "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-r", str(FPS), "-movflags", "+faststart", str(out),
    ]
    run(cmd)


def static_card_segment(source: Path, out: Path, duration: float) -> None:
    """Preserve the official logo artwork and palette; only fade the card in."""
    vf = f"fps={FPS},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.45"
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS),
         "-i", str(source), "-t", f"{duration:.3f}", "-vf", vf, "-an",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
         "-r", str(FPS), "-movflags", "+faststart", str(out)])


def brand_watermark() -> Image.Image:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # A restrained top scrim keeps the supplied emblem legible over real footage.
    grad = Image.new("L", (1, 190))
    for y in range(190):
        grad.putpixel((0, y), int(154 * (1 - y / 190) ** 1.45))
    scrim = Image.new("RGBA", (W, 190), rgba(B.C["bg_dark"], 255))
    layer.paste(scrim, (0, 0), grad.resize((W, 190)))
    d = ImageDraw.Draw(layer)
    emblem = B.logo(96, "emblem")
    layer.alpha_composite(emblem, (44, 27))
    B.text(d, (158, 63), "TerraNex", B.font("bold", 35),
           rgba(B.C["bg_cream"], 232), anchor="lm", direction="ltr")
    B.text(d, (W - 38, 62), "استثمار حيواني", B.font("medium", 26),
           rgba(B.C["gold"], 232), anchor="rm")
    return layer


def hook_layer() -> Image.Image:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = 90, 430, W - 90, 690
    d.rounded_rectangle((x0, y0, x1, y1), radius=28,
                        fill=rgba(B.C["bg_dark"], 188),
                        outline=rgba(B.C["gold"], 178), width=2)
    d.rounded_rectangle((W // 2 - 80, y0 + 17, W // 2 + 80, y0 + 23), radius=3,
                        fill=rgba(B.C["gold"], 235))
    B.text(d, (W // 2, 530), "الاستثمار أكبر من", B.font("black", 78),
           (255, 255, 255, 255), anchor="mm", stroke=2,
           stroke_fill=rgba(B.C["green_deep"], 255))
    B.text(d, (W // 2, 620), "مجرد فلوس.", B.font("black", 78),
           rgba(B.C["gold_hi"], 255), anchor="mm", stroke=2,
           stroke_fill=rgba(B.C["green_deep"], 255))
    return layer


def caption_layer(lines: list[str]) -> Image.Image:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    font = B.font("black", 54)
    line_h = 74
    box_h = len(lines) * line_h + 40
    cy = int(H * 0.695)
    y0 = cy - box_h // 2
    x0, x1 = 86, W - 86
    d.rounded_rectangle((x0, y0, x1, y0 + box_h), radius=20,
                        fill=rgba(B.C["bg_dark"], 174),
                        outline=rgba(B.C["gold_mid"], 145), width=2)
    for i, text in enumerate(lines):
        y = y0 + 20 + line_h * i + line_h // 2
        B.text(d, (W // 2, y), text, font, (255, 255, 255, 255), anchor="mm",
               stroke=3, stroke_fill=rgba(B.C["green_deep"], 255))
    return layer


def terranex_reveal_layer() -> Image.Image:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((235, 520, 845, 675), radius=22,
                        fill=rgba(B.C["bg_dark"], 142),
                        outline=rgba(B.C["gold"], 160), width=2)
    B.text(d, (W // 2, 600), "TERRANEX", B.font("black", 82),
           rgba(B.C["gold_hi"], 250), anchor="mm", direction="ltr",
           stroke=1, stroke_fill=rgba(B.C["bg_dark"], 255))
    return layer


def make_wide_farm_frame(source: Path, out: Path) -> None:
    original = Image.open(source).convert("RGB")
    # Blurred, darkened fill lets the real landscape photo remain fully visible in
    # its native wide aspect ratio inside the vertical 9:16 composition.
    bg = ImageOps.fit(original, (W, H), method=Image.Resampling.LANCZOS,
                      centering=(0.53, 0.50)).filter(ImageFilter.GaussianBlur(38))
    tint = Image.new("RGB", (W, H), B.hex2rgb(B.C["bg_dark"]))
    bg = Image.blend(bg, tint, 0.58).convert("RGBA")
    foreground = ImageOps.contain(original, (W - 54, 830), method=Image.Resampling.LANCZOS)
    y = (H - foreground.height) // 2
    x = (W - foreground.width) // 2
    # Subtle shadow and one logo-derived gold frame; the source photo itself is intact.
    shadow = Image.new("RGBA", (foreground.width + 36, foreground.height + 36), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((8, 8, shadow.width - 8, shadow.height - 8), radius=8,
                         fill=(0, 0, 0, 190))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    bg.alpha_composite(shadow, (x - 18, y - 18))
    bg.alpha_composite(foreground.convert("RGBA"), (x, y))
    d = ImageDraw.Draw(bg)
    d.rectangle((x, y, x + foreground.width - 1, y + foreground.height - 1),
                outline=rgba(B.C["gold"], 210), width=2)
    write_png(bg, out)


def make_endcard(out: Path) -> None:
    base = B.vgradient((W, H), [(0.0, B.C["bg_dark"]), (0.56, B.C["bg_mid"]), (1.0, B.C["bg_dark"])])
    base = B.glow(base, (W // 2, int(H * 0.41)), 440, B.C["green"], alpha=58)
    layer = base.convert("RGBA")
    d = ImageDraw.Draw(layer)
    logo = Image.open(ROOT / "public" / "logo-full.png").convert("RGBA")
    target_w = 490
    target_h = round(logo.height * target_w / logo.width)
    logo = logo.resize((target_w, target_h), Image.Resampling.LANCZOS)
    layer.alpha_composite(logo, ((W - target_w) // 2, 430))
    line_y = 1045
    d.rounded_rectangle((250, line_y, W - 250, line_y + 4), radius=2,
                        fill=rgba(B.C["gold"], 220))
    B.text(d, (W // 2, 1168), "استثمار يبدأ بالوعي.", B.font("black", 68),
           rgba(B.C["bg_cream"], 255), anchor="mm")
    write_png(layer, out)


def make_audio_bed(out: Path) -> None:
    sr = 48000
    count = int(sr * TOTAL)
    t = np.arange(count, dtype=np.float64) / sr
    bed = np.zeros(count, dtype=np.float64)
    sections = [
        (0.0, 5.0, [55.00, 73.42, 110.00, 146.83, 220.00]),
        (5.0, 11.0, [58.27, 116.54, 174.61, 233.08]),
        (11.0, 20.0, [65.41, 130.81, 196.00, 261.63]),
        (20.0, 30.0, [43.65, 87.31, 130.81, 174.61, 261.63]),
        (30.0, 34.0, [49.00, 98.00, 146.83, 196.00, 293.66]),
        (34.0, 40.0, [55.00, 110.00, 164.81, 220.00, 329.63]),
    ]
    for start, end, notes in sections:
        mask = (t >= start) & (t < end)
        local = t[mask] - start
        span = end - start
        attack = np.minimum(1.0, local / 1.25)
        release = np.minimum(1.0, np.maximum(0.0, span - local) / 1.0)
        env = np.minimum(attack, release)
        lfo = 0.84 + 0.16 * np.sin(2 * np.pi * 0.11 * local)
        chord = np.zeros_like(local)
        for j, freq in enumerate(notes):
            amp = 0.010 if j < 2 else 0.006
            chord += amp * np.sin(2 * np.pi * freq * local + j * 0.17)
            chord += amp * 0.18 * np.sin(2 * np.pi * (freq * 2.003) * local + j * 0.41)
        bed[mask] += chord * env * lfo

    # Original, non-library impact/whoosh accents at the opening, the money-to-calf
    # turn, brand reveal, and end-card. Fixed seed keeps the edit deterministic.
    rng = np.random.default_rng(20261206)
    for sec, strength, length in [(0.0, 0.24, 1.10), (5.0, 0.20, 0.85),
                                  (20.0, 0.10, 0.70), (34.0, 0.15, 1.10)]:
        n = int(sr * length)
        dt = np.arange(n, dtype=np.float64) / sr
        noise = rng.standard_normal(n)
        spectrum = np.fft.rfft(noise)
        hz = np.fft.rfftfreq(n, 1 / sr)
        spectrum *= 1.0 / np.sqrt(1.0 + (hz / 650.0) ** 2)
        filtered = np.fft.irfft(spectrum, n=n)
        filtered /= max(1e-8, np.max(np.abs(filtered)))
        env = np.exp(-dt * (5.5 if sec in (0.0, 34.0) else 8.0))
        env *= np.minimum(1.0, dt / 0.012)
        hit = strength * env * (0.72 * np.sin(2 * np.pi * (42.0 - 8.0 * dt) * dt) + 0.28 * filtered)
        lo = int(sec * sr)
        hi = min(count, lo + n)
        bed[lo:hi] += hit[:hi - lo]
        if sec == 34.0:
            chime = 0.035 * np.exp(-dt * 3.0) * (
                np.sin(2 * np.pi * 660.0 * dt) + 0.42 * np.sin(2 * np.pi * 990.0 * dt))
            bed[lo:hi] += chime[:hi - lo]

    # Gradual ending, no hard cut.
    fade = np.ones_like(t)
    tail = t > 37.0
    fade[tail] = np.maximum(0.0, (40.0 - t[tail]) / 3.0)
    bed *= fade
    bed = np.clip(bed, -0.95, 0.95)
    stereo = np.stack([bed, bed * 0.985], axis=1)
    pcm = np.int16(stereo * 32767)
    out.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def mix_voice_and_score(score: Path, out: Path) -> None:
    files = [VOICE / f"scene-{i:02d}.mp3" for i in range(1, 6)]
    if any(not p.is_file() for p in files):
        raise FileNotFoundError("Expected five generated Arabic narration clips in voice/.")
    starts = [0.45, 5.15, 11.30, 20.35, 30.25]
    durations = [media_duration(p) for p in files]
    fc: list[str] = []
    for i, (start, duration) in enumerate(zip(starts, durations)):
        ms = round(start * 1000)
        fc.append(
            f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"loudnorm=I=-22:TP=-3:LRA=7,afade=t=in:st=0:d=0.035,"
            f"afade=t=out:st={max(0, duration - 0.10):.3f}:d=0.10,adelay={ms}|{ms}[v{i}]"
        )
    labels = "".join(f"[v{i}]" for i in range(5))
    fc.append(f"{labels}amix=inputs=5:duration=longest:normalize=0[voice0]")
    fc.append("[voice0]apad=whole_dur=40[voice]")
    fc.append("[5:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=2.5[score]")
    fc.append("[score][voice]sidechaincompress=threshold=0.025:ratio=6:attack=8:release=300[duck]")
    fc.append("[voice][duck]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,"
              "loudnorm=I=-17:TP=-1.5:LRA=11,volume=1.20,"
              "aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:40[a]")
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    for p in files:
        cmd.extend(["-i", str(p)])
    cmd.extend(["-i", str(score), "-filter_complex", ";".join(fc), "-map", "[a]",
                "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", str(out)])
    run(cmd)


def timed_layers() -> list[tuple[Path, float, float]]:
    layers: list[tuple[Path, float, float]] = []
    watermark = ASSETS / "overlay-watermark.png"
    hook = ASSETS / "overlay-hook.png"
    brand = ASSETS / "overlay-brand-reveal.png"
    write_png(brand_watermark(), watermark)
    write_png(hook_layer(), hook)
    write_png(terranex_reveal_layer(), brand)
    layers.append((watermark, 0.0, 34.0))
    layers.append((hook, 0.55, 4.78))
    layers.append((brand, 22.1, 25.1))
    starts = [0.45, 5.15, 11.30, 20.35, 30.25]
    copy = [
        ["فاكر إن الاستثمار مجرد فلوس بتحطها؟"],
        ["الحقيقة إن الأهم…", "تعرف إنت بتحط فلوسك في إيه."],
        ["الثروة الحيوانية مجال له أصوله،", "وإدارته، وتفاصيله."],
        ["وتيرانكس بتعرفك على عالم الاستثمار", "الحيواني من أرض الواقع."],
        ["قبل ما تستثمر… افهم المجال،", "وشوف الواقع، واعرف التفاصيل."],
    ]
    for i, (start, lines) in enumerate(zip(starts, copy), 1):
        duration = media_duration(VOICE / f"scene-{i:02d}.mp3")
        path = ASSETS / f"overlay-caption-{i:02d}.png"
        write_png(caption_layer(lines), path)
        layers.append((path, max(0.0, start - 0.05), min(TOTAL, start + duration + 0.38)))
    return layers


def overlay_layers(base: Path, out: Path, layers: list[tuple[Path, float, float]]) -> None:
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(base)]
    for path, _, _ in layers:
        cmd.extend(["-loop", "1", "-framerate", str(FPS), "-i", str(path)])
    graph = [f"[0:v]setpts=PTS-STARTPTS,fps={FPS},settb=1/{FPS},setpts=N[v0]"]
    last = "v0"
    for i, (_, start, end) in enumerate(layers, 1):
        nxt = f"v{i}"
        overlay_in = f"ov{i}"
        graph.append(f"[{i}:v]setpts=PTS-STARTPTS,fps={FPS},settb=1/{FPS},setpts=N[{overlay_in}]")
        graph.append(f"[{last}][{overlay_in}]overlay=0:0:format=auto:eof_action=repeat:shortest=0:"
                     f"enable='between(t,{start:.3f},{end:.3f})'[{nxt}]")
        last = nxt
    graph.append(f"[{last}]fps={FPS},settb=1/{FPS},setpts=N,format=yuv420p[vout]")
    cmd.extend(["-filter_complex", ";".join(graph), "-map", "[vout]", "-an",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p",
                "-r", str(FPS), "-fps_mode", "cfr", "-t", f"{TOTAL:.3f}",
                "-movflags", "+faststart", str(out)])
    run(cmd)


def mux_audio(video: Path, audio: Path, out: Path) -> None:
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(video), "-i", str(audio),
         "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
         "-ar", "48000", "-ac", "2", "-t", f"{TOTAL:.3f}", "-movflags", "+faststart", str(out)])


def make_cover(out: Path) -> None:
    base = ASSETS / "cover-base.png"
    source = VIDEO / "gh-a51.mp4"
    vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
          "eq=contrast=1.07:brightness=-0.015:saturation=1.03:gamma=0.985,"
          "colorbalance=rs=0.012:gs=0.004:bs=-0.008:rm=-0.005:gm=0:bm=0.004,vignette=PI/6,fps=1,setsar=1")
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-ss", "1.80", "-i", str(source),
         "-frames:v", "1", "-vf", vf, str(base)])
    im = Image.open(base).convert("RGBA")
    # A branded dark footer for cover readability; frame remains actual uploaded cattle.
    footer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    grad = Image.new("L", (1, 720))
    for y in range(720):
        grad.putpixel((0, y), int(220 * (y / 719) ** 1.6))
    scrim = Image.new("RGBA", (W, 720), rgba(B.C["bg_dark"], 255))
    footer.paste(scrim, (0, H - 720), grad.resize((W, 720)))
    im.alpha_composite(footer)
    mark = B.logo(96, "emblem")
    im.alpha_composite(mark, (42, 48))
    d = ImageDraw.Draw(im)
    B.text(d, (158, 87), "TerraNex", B.font("bold", 39),
           rgba(B.C["bg_cream"], 245), anchor="lm", direction="ltr")
    d.rounded_rectangle((120, 1328, 960, 1334), radius=3,
                        fill=rgba(B.C["gold"], 240))
    B.text(d, (W // 2, 1453), "مش كل اللي بيتشاف", B.font("black", 78),
           (255, 255, 255, 255), anchor="mm", stroke=3,
           stroke_fill=rgba(B.C["green_deep"], 255))
    B.text(d, (W // 2, 1552), "هو اللي بيتحسب", B.font("black", 78),
           rgba(B.C["gold_hi"], 255), anchor="mm", stroke=3,
           stroke_fill=rgba(B.C["green_deep"], 255))
    out.parent.mkdir(parents=True, exist_ok=True)
    im.convert("RGB").save(out, "JPEG", quality=93, optimize=True, progressive=True)


def write_srt(path: Path) -> None:
    starts = [0.45, 5.15, 11.30, 20.35, 30.25]
    captions = [
        "فاكر إن الاستثمار مجرد فلوس بتحطها؟",
        "الحقيقة إن الأهم…\nتعرف إنت بتحط فلوسك في إيه.",
        "الثروة الحيوانية مجال له أصوله،\nوإدارته، وتفاصيله.",
        "وتيرانكس بتعرفك على عالم الاستثمار\nالحيواني من أرض الواقع.",
        "قبل ما تستثمر… افهم المجال،\nوشوف الواقع، واعرف التفاصيل.",
    ]
    def stamp(seconds: float) -> str:
        millis = round(seconds * 1000)
        hours, millis = divmod(millis, 3_600_000)
        minutes, millis = divmod(millis, 60_000)
        secs, millis = divmod(millis, 1000)
        return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"
    cues = []
    for start, caption, i in zip(starts, captions, range(1, 6)):
        duration = media_duration(VOICE / f"scene-{i:02d}.mp3")
        end = min(TOTAL, start + duration + 0.30)
        cues.append((stamp(start - 0.05), stamp(end), caption))
    text = "\n\n".join(f"{i}\n{start} --> {end}\n{caption}" for i, (start, end, caption) in enumerate(cues, 1)) + "\n"
    path.write_text(text, encoding="utf-8-sig")


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    DELIVERY.mkdir(parents=True, exist_ok=True)
    money = ASSETS / "money-insert.png"
    if not money.is_file():
        raise FileNotFoundError(f"Missing generated money insert: {money}")

    farm_wide = ASSETS / "farm-wide-vertical.png"
    make_wide_farm_frame(IMAGES / "gh-a59.jpg", farm_wide)
    endcard = ASSETS / "endcard.png"
    make_endcard(endcard)

    segments = [
        ("01-money", None, 5.00, "still-money"),
        ("02-calf-close", VIDEO / "gh-a51.mp4", 2.10, "video"),
        ("03-calf-pen", VIDEO / "gh-a48.mov", 3.90, "slow-calf"),
        ("04-cattle-feed", VIDEO / "gh-a47.mov", 3.00, "video"),
        ("05-sheep", VIDEO / "gh-a61.mov", 6.00, "slow-sheep"),
        ("06-farm-walk", VIDEO / "gh-a57.mp4", 4.80, "video"),
        ("07-farm-cattle", VIDEO / "gh-a50.mp4", 5.20, "video"),
        ("08-wide-farm", farm_wide, 4.00, "still-wide"),
        ("09-endcard", endcard, 6.00, "still-endcard"),
    ]
    clip_paths: list[Path] = []
    for name, source, duration, kind in segments:
        out = WORK / f"{name}.mp4"
        if kind == "still-money":
            still_segment(money, out, duration=duration, zoom_step=0.00024, fade_in=0.30, darken=-0.025)
        elif kind == "still-wide":
            still_segment(source, out, duration=duration, zoom_step=0.00018, fade_out=0.32, darken=-0.012)
        elif kind == "still-endcard":
            static_card_segment(source, out, duration=duration)
        elif kind == "slow-calf":
            video_segment(source, out, start=0.0, duration=duration, slow=1.47, pad_clone=0.08)
        elif kind == "slow-sheep":
            video_segment(source, out, start=0.0, duration=duration, slow=2.45, pad_clone=0.12)
        else:
            start = 1.38 if name == "02-calf-close" else (2.80 if name == "07-farm-cattle" else 0.0)
            fade_out = 0.22 if name == "07-farm-cattle" else 0.0
            video_segment(source, out, start=start, duration=duration,
                          fade_out=fade_out)
        clip_paths.append(out)

    # Do not stream-copy MP4 segments through the concat demuxer: their edit lists
    # and B-frame time bases can accumulate PTS gaps. Normalize every segment to a
    # fresh 30 fps, zero-based frame clock, then concatenate decoded frames.
    base = WORK / "base-40s.mp4"
    concat_cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    for clip in clip_paths:
        concat_cmd.extend(["-i", str(clip)])
    graph = [f"[{i}:v]settb=1/{FPS},setpts=N[v{i}]" for i in range(len(clip_paths))]
    graph.append("".join(f"[v{i}]" for i in range(len(clip_paths)))
                 + f"concat=n={len(clip_paths)}:v=1:a=0,format=yuv420p[v]")
    concat_cmd.extend([
        "-filter_complex", ";".join(graph), "-map", "[v]", "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-r", str(FPS), "-fps_mode", "cfr",
        "-t", f"{TOTAL:.3f}", "-movflags", "+faststart", str(base),
    ])
    run(concat_cmd)

    visual = WORK / "visual-40s.mp4"
    overlay_layers(base, visual, timed_layers())
    score = WORK / "original-cinematic-score.wav"
    audio = WORK / "narration-and-score.wav"
    make_audio_bed(score)
    mix_voice_and_score(score, audio)

    final = DELIVERY / VIDEO_NAME
    mux_audio(visual, audio, final)
    make_cover(DELIVERY / COVER_NAME)
    write_srt(DELIVERY / SRT_NAME)

    # Editing record is explicit about AI scope, source reuse, and review status.
    report = {
        "campaign_id": "AD09",
        "title": "مش كل اللي بيتشاف هو اللي بيتحسب",
        "duration_seconds": 40.0,
        "frame_size": [1080, 1920],
        "fps": 30,
        "platforms": ["Facebook Reels", "Instagram Reels", "TikTok"],
        "status": "awaiting_owner_review",
        "publish_approved": False,
        "voice": {
            "profile_id": "voice-01",
            "language": "ar-EG",
            "gender_constraint": "masculine (audition filter)",
            "selection": "user selected the auditioned candidate for AD09 on 2026-12-06",
            "approval_note": "Selection is campaign-scoped; does not replace the global TerraNex voice identity.",
            "sha256_by_scene": {
                f"scene-{i:02d}.mp3": hashlib.sha256((VOICE / f"scene-{i:02d}.mp3").read_bytes()).hexdigest()
                for i in range(1, 6)
            },
            "transcript_review": "pending owner listening to final rendered takes; source wording is in narration-ar-EG.txt",
            "policy_validation": "pending: voice-01 is not in the repository allowlist (voice-00 / owner-eng-abdallah; Charon is AD08-only)",
        },
        "music": {
            "source": "original locally synthesized cinematic bed and impacts; no third-party track",
            "mixing": "ducked under narration, target -17 LUFS integrated with stereo output",
        },
        "visual_policy": {
            "generated_visual": "generic cash insert only; no readable currency text or amount",
            "livestock_and_farm": "real uploaded assets only",
            "official_logo": "public/logo-full.png, used as supplied on the end card",
        },
        "sources": [
            {"asset_id": "gh-a51", "role": "calf close-up", "source": str((VIDEO / "gh-a51.mp4").relative_to(ROOT)), "publish_approved": False},
            {"asset_id": "gh-a48", "role": "calf / pen detail", "source": str((VIDEO / "gh-a48.mov").relative_to(ROOT)), "publish_approved": False},
            {"asset_id": "gh-a47", "role": "cattle feeding close-up", "source": str((VIDEO / "gh-a47.mov").relative_to(ROOT)), "publish_approved": False},
            {"asset_id": "gh-a61", "role": "sheep feeding, slow motion", "source": str((VIDEO / "gh-a61.mov").relative_to(ROOT)), "publish_approved": False, "reuse_note": "also referenced in AD-04-v3; this reuse is disclosed and requires a fresh owner decision"},
            {"asset_id": "gh-a57", "role": "farm walk / cattle", "source": str((VIDEO / "gh-a57.mp4").relative_to(ROOT)), "publish_approved": False},
            {"asset_id": "gh-a50", "role": "cattle feeding b-roll", "source": str((VIDEO / "gh-a50.mp4").relative_to(ROOT)), "publish_approved": False, "reuse_note": "also referenced in AD-04-v3; this reuse is disclosed and requires a fresh owner decision"},
            {"asset_id": "gh-a59", "role": "wide farm still", "source": str((IMAGES / "gh-a59.jpg").relative_to(ROOT)), "publish_approved": False},
        ],
        "deliverables": {
            "mp4": str(final.relative_to(ROOT)),
            "cover": str((DELIVERY / COVER_NAME).relative_to(ROOT)),
            "subtitles": str((DELIVERY / SRT_NAME).relative_to(ROOT)),
        },
    }
    (PROJECT / "render-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    voice_review = {
        "campaign_id": "AD09",
        "profile_id": "voice-01",
        "language": "ar-EG",
        "user_selected_after_audition": True,
        "selection_date": "2026-12-06",
        "scope": "this campaign only; not a change to the default TerraNex narrator",
        "approval_note": "User selected this masculine Egyptian Arabic candidate through the audition UI for AD09.",
        "audio_review": "pending owner listening to final rendered takes",
        "transcript_verification": "pending owner listening; script text matches the supplied brief",
        "project_policy_check": "pending: the existing global voice allowlist does not yet declare voice-01 for AD09",
        "clips": [
            {
                "file": f"voice/scene-{i:02d}.mp3",
                "transcript": text,
                "duration_seconds": round(media_duration(VOICE / f"scene-{i:02d}.mp3"), 3),
                "sha256": hashlib.sha256((VOICE / f"scene-{i:02d}.mp3").read_bytes()).hexdigest(),
            }
            for i, text in enumerate([
                "فاكر إن الاستثمار مجرد فلوس بتحطها؟",
                "الحقيقة إن الأهم… تعرف إنت بتحط فلوسك في إيه.",
                "الثروة الحيوانية مجال له أصوله، وإدارته، وتفاصيله.",
                "وتيرانكس بتعرفك على عالم الاستثمار الحيواني من أرض الواقع.",
                "قبل ما تستثمر… افهم المجال، وشوف الواقع، واعرف التفاصيل.",
            ], 1)
        ],
    }
    (PROJECT / "voice-review.json").write_text(json.dumps(voice_review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Rendered {final} ({final.stat().st_size} bytes)")
    print(f"Cover {DELIVERY / COVER_NAME}")
    print(f"Subtitles {DELIVERY / SRT_NAME}")


if __name__ == "__main__":
    main()
