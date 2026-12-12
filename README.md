https://github.com/user-attachments/assets/e4405781-df52-4022-afce-db7b17e4b80d

https://github.com/user-attachments/assets/6ba5f2c0-c336-4e65-83b9-cefad115f66b

https://github.com/user-attachments/assets/701ba2ce-a7d3-4e00-bae3-f4acddc09fbf

https://github.com/user-attachments/assets/8fc0c568-a07e-4b3f-9312-6f0a4805a253

# H3 Timeline Long Videos

**English** · [简体中文](README.zh-CN.md)

Make MiniMax H3 hold a long take: split a film into chained segments, each one continuing the
previous segment's motion, then stitch them into a single MP4 with clean audio.

<img width="2645" height="1857" alt="main" src="https://github.com/user-attachments/assets/600abec8-19e1-419d-a183-e293370ea349" />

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
