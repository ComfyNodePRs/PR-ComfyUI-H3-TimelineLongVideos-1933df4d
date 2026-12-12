# H3 Timeline Long Videos

Make MiniMax H3 hold a long take: split a film into chained segments, each one continuing the
previous segment's motion, then stitch them into a single MP4 with clean audio.

![H3 Timeline Hub panel](https://raw.githubusercontent.com/SamLiu1000/ComfyUI-H3-TimelineLongVideos/main/assets/timeline-hub.png)

## Nodes

All five live in the **`H3 Timeline Studio`** category.

- **Model Hub** — load `MODEL` / `CLIP` / `VAE` / audio `VAE` once, fan them out to every segment.
- **Segment (Context KSampler)** — one segment per node. Feed it the previous segment's `latent`
  and it continues from there; outputs latent, frames, audio and video.
- **Timeline Hub** — the timeline panel above: run, pick candidates, rerun one column, save the cut.
- **Assemble & Save Video** — decodes the selected candidate of each segment, joins them, writes
  `output/h3_studio/final_*.mp4`.
- **Media Import** — optional. Turns image / video / audio paths into the 9+3+3 reference slots.

## `context_frames`

Continuation segments pin the tail of the previous segment as hard context.
`context_frames` = how many frames to pin: **39 (1.6 s, default) · 90 · 141 · 192 · 243**;
any other value falls back to 39. Bigger = steadier motion, more repeated content at the joint.

Output is fixed at 24 fps and lengths snap to the model's grid (first segment `17k+5` frames,
continuations `39+51j`). On a continuation, `seconds` means *new* content — the pinned context is
added on top.

## Install

```bash
comfy node install h3-timeline-long-videos     # or search in ComfyUI Manager
```

Manual: clone into `ComfyUI/custom_nodes/` and restart. Requires ComfyUI ≥ 0.30.0 (MiniMax H3
support), `av`, `imageio-ffmpeg`.

## 中文速览

- **模型总对接**：四个模型接一次，分发给所有段。
- **分段节点**：一列一段，接上一段 `latent` 即自动续接；`seconds` 是本段新增内容的时长。
- **时间轴枢纽**：面板本体就是时间轴，可单段重跑、挑候选、一键出片（见上图）。
- **汇总拼接**：按段流式解码拼接，峰值显存只等于一段，接缝已做去咔哒处理。
- **`context_frames`**：钉住上一段尾部的帧数（39/90/141/192/243），越大衔接越稳、重复内容越多。

No license is attached. The code is provided as is, for personal use; not licensed for
redistribution or commercial use. Contact `SamLiu1000` if you need permission.
