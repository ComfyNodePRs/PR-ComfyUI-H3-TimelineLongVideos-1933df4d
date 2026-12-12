# H3 Timeline Long Videos

**English** · [简体中文](README.zh-CN.md)

Make MiniMax H3 hold a long take: split a film into chained segments, each one continuing the
previous segment's motion, then stitch them into a single MP4 with clean audio.

![H3 Timeline Hub panel](https://raw.githubusercontent.com/SamLiu1000/ComfyUI-H3-TimelineLongVideos/main/assets/timeline-hub-en.png)

## `context_frames`

Continuation segments pin the tail of the previous segment as hard context.
`context_frames` = how many frames to pin: **39 (1.6 s, default) · 90 · 141 · 192 · 243**;
any other value falls back to 39. Bigger = steadier motion, more repeated content at the joint.

Output is fixed at 24 fps and lengths snap to the model's grid (first segment `17k+5` frames,
continuations `39+51j`). On a continuation, `seconds` means *new* content — the pinned context is
added on top.

No license is attached. The code is provided as is, for personal use; not licensed for
redistribution or commercial use. Contact `SamLiu1000` if you need permission.
