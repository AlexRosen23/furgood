#!/usr/bin/env python3
"""Builds the final demo video: screen track + synthetic narration (macOS `say`, Samantha) + burned-in captions.
    python3 video/build.py <out-dir> <durations.json> <audio-dir> <final.mp4>"""
import json, subprocess, sys
from pathlib import Path

out, dur, audio, final = Path(sys.argv[1]), json.load(open(sys.argv[2])), Path(sys.argv[3]), sys.argv[4]
tl = json.load(open(out / "timeline.json"))
start = {s["id"]: s["start"] for s in tl["timeline"]}
fmt = lambda t: f"{int(t // 3600)}:{int(t % 3600 // 60):02}:{int(t % 60):02}.{int(t * 100 % 100):02}"
ass = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1280", "PlayResY: 720", "WrapStyle: 0", "",
       "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Alignment, "
       "BorderStyle, Outline, Shadow, MarginL, MarginR, MarginV",
       "Style: Cap,Helvetica,30,&H00FFFFFF,&H00000000,&H80201A18,0,2,4,10,0,90,90,26", "",
       "[Events]", "Format: Layer, Start, End, Style, Text"]
for s in dur:
    a = start[s["id"]] + 0.2
    ass.append(f"Dialogue: 0,{fmt(a)},{fmt(a + s['dur'] + 0.4)},Cap,{s['cap']}")
(out / "captions.ass").write_text("\n".join(ass) + "\n")
inputs, mix = ["-i", str(out / "screen.webm")], []
for i, s in enumerate(dur, 1):
    inputs += ["-i", str(audio / f"{s['id']}.aiff")]
    ms = int((start[s["id"]] + 0.2) * 1000)
    mix.append(f"[{i}:a]adelay={ms}|{ms}[a{i}]")
amix = "".join(f"[a{i}]" for i in range(1, len(dur) + 1)) + f"amix=inputs={len(dur)}:normalize=0[aout]"
vf = f"[0:v]ass={out / 'captions.ass'}[vout]"
cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *inputs, "-filter_complex", ";".join(mix + [amix, vf]),
       "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
       "-r", "30", "-c:a", "aac", "-b:a", "160k", "-t", f"{tl['total']:.2f}", "-movflags", "+faststart", final]
subprocess.run(cmd, check=True)
print(final, subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", final],
                            capture_output=True, text=True).stdout.strip(), "s")
