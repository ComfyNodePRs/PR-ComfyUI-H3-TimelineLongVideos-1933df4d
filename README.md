# H3 Timeline Long Videos

A timeline-based long-video studio for **MiniMax H3** in ComfyUI.

MiniMax H3 generates a handful of seconds per sampling pass. This node pack turns that into a
workflow you can actually direct: every segment is a column on a canvas timeline, each column
continues from the previous one through a pinned latent context, and the finished segments are
stitched into a single MP4 with seamless video **and** audio.

```
Model Hub ─┬─> Segment 1 ─┬─> Segment 2 ─┬─> Segment 3 ─┬─> Timeline Hub ─> Assemble & Save Video
           │   (latent)   │   (latent)   │   (latent)   │        (timeline canvas)
           └──────────────┴──────────────┴──────────────┘
```

## Features

- **Timeline canvas** – the `Timeline Hub` node *is* the timeline: segment thumbnails, per-segment
  duration, a scrubbable global preview, and buttons to rerun a single column, pick a candidate,
  or render the final cut without re-running the whole graph.
- **True continuation** – each `Segment` node pins the tail frames of the previous segment
  (39 / 90 / 141 / 192 / 243 frame presets) as a hard latent context, so motion, camera and
  style carry over instead of jump-cutting between independent clips.
- **Unlimited-ish length** – chain up to 24 segments per timeline; the timeline output feeds the
  assembler, which streams segment by segment, so peak VRAM stays at **one segment**, not the
  whole film.
- **Candidates per segment** – every run stores its latent + a preview MP4 in
  `output/h3_studio/` and `temp/h3_studio/`. Keep several takes per column, pick the one you like;
  the final cut always uses the selected candidate.
- **Audio that doesn't click** – H3 is an audio-video model, so seams are the hard part. This pack
  trims every segment by *video frame count* (not container duration), skips the AAC priming
  samples, removes the model's own 10–15 ms edge ramps and joins with an equal-power 2 ms
  crossfade. No "tick" at the joints, no duplicated frame.
- **Reference media with tags** – up to 9 images, 3 videos (with their soundtracks) and 3 audios
  per segment, referenced in the prompt as `<Picture 1>`, `<Video 1>`, `<Audio 1>`, … exactly like
  the core MiniMax H3 conditioning nodes expect.
- **Workflow recovery from the video** – prompt and workflow are embedded in the MP4 metadata
  (optional), so dragging the final video back into ComfyUI restores the graph.

## Nodes

| Node | Purpose |
| --- | --- |
| **H3 Timeline · Model Hub** | Collects `MODEL` / `CLIP` / `VAE` / audio `VAE` once and fans them out to every segment. |
| **H3 Timeline · Segment (Context KSampler)** | One column of the timeline. Samples one segment, optionally continuing from `context_latent`. Outputs the latent for the next segment plus decoded frames / audio / video. |
| **H3 Timeline · Timeline Hub** | The timeline UI. Autogrows `seg_1…seg_24` latent inputs (pass-through, no compute), orders execution, and carries the *Save after generate* switch. |
| **H3 Timeline · Assemble & Save Video** | Decodes the selected candidate of every segment, trims, joins, encodes a single MP4 (and outputs frames / audio / latents / video for downstream nodes). |
| **H3 Timeline · Media Import** | Optional helper that turns file paths into the 9 image / 3 video / 3 video-audio / 3 audio slots the segment node accepts. |

All nodes live in the **`H3 Timeline Studio`** category.

## Installation

**ComfyUI Manager** – search for `H3 Timeline Long Videos` and install.

**Comfy Registry (CLI)**

```bash
comfy node install h3-timeline-long-videos
```

**Manual**

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/SamLiu1000/ComfyUI-H3-TimelineLongVideos.git
# restart ComfyUI
```

## Requirements

| Requirement | Notes |
| --- | --- |
| ComfyUI ≥ 0.30.0 | Must include MiniMax H3 support (`comfy_extras/nodes_minimax_h3.py`). Tested on 0.48.0. |
| MiniMax H3 models | Loaded through the standard ComfyUI loaders; see the official H3 templates. |
| `av` (PyAV) ≥ 12 | MP4 writing / reading. Installed by Manager / `comfy node install`. |
| `imageio-ffmpeg` | Only used for the fast lossless *seamless preview* (ffmpeg binary). |
| `torchaudio` | Optional. Only needed when a reference audio's sample rate differs from the VAE's and has to be resampled. |

> Do not pip-install `torch` / `torchaudio` yourself if your ComfyUI already has a CUDA build —
> install the matching wheel or skip it, since reference audio is optional.

## Quick start

1. Add **H3 Timeline · Model Hub** and wire your H3 `MODEL`, `CLIP`, video `VAE` and audio `VAE` into it.
2. Add a **Segment** node for column 1, connect the four model outputs, write a prompt, choose
   `seconds` and `width × height`, then queue.
3. Add column 2: connect `latent` from segment 1 into segment 2's `context_latent`. Keep
   `context_frames` at 39 (1.6 s of pinned tail) or raise it for harder continuity. `seconds` is the
   *new* content length — the pinned context is added on top, so a 6 s segment still adds 6 s.
4. Repeat, then connect every segment's `latent` into **Timeline Hub** (`seg_1`, `seg_2`, …).
5. Connect **Timeline Hub** → **Assemble & Save Video**, plus your `VAE` / audio `VAE`.
6. Queue once. Each column samples in order; the assembler writes
   `output/h3_studio/final_XXXXX_.mp4`.

### Reference media

Use `<Picture 1>` … `<Picture 9>`, `<Video 1>` … `<Video 3>` and `<Audio 1>` … `<Audio 3>` in the
prompt. Slots that are connected but unused are ignored.

## Timing rules (why your `seconds` gets snapped)

H3's video latent covers a repeating `(1, 4, 4, 4, 4)` frame cycle, and its audio latent runs at
40 Hz, so only certain lengths land on integer latent coordinates:

| Segment | Legal lengths | Example `seconds` → frames |
| --- | --- | --- |
| First | `17k + 5` frames (24 fps) | 6 s → 149 frames (6.21 s) |
| Continuation | `39 + 51j` frames | 6 s (+39 context) → 192 frames |

The nodes snap automatically and print the result. Output is always **24 fps**. `context_frames`
accepts 39 / 90 / 141 / 192 / 243; anything else is treated as 39.

## Where files go

```
ComfyUI/output/h3_studio/
  latents/        per-segment latents (one folder per segment / candidate)
  final_00001_.mp4
ComfyUI/temp/h3_studio/
  per-candidate preview MP4s + the seamless concat preview
```

Deleting `temp/h3_studio` is safe (previews are rebuilt); deleting `output/h3_studio/latents`
loses your candidates.

## Tips

- Keep `width`/`height` identical across a timeline — continuation segments inherit the first
  segment's canvas automatically, and the assembler refuses to join mixed resolutions.
- `crf` 18 is visually clean, 23 saves space. 30 s of 1344×768 at 18 is roughly 15–25 MB.
- Turn off **Save after generate** on the timeline while iterating: candidates are still produced,
  but the assembler is skipped entirely (no decoding, no files). Hit the save button on the
  timeline when you're happy.
- Long graphs: reuse one **Segment** node definition by cloning columns with ComfyUI's standard
  duplicate (Ctrl+C / Ctrl+V); the chain stays intact as long as `segment_index` is sequential.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `缺少模型输入` / “missing model inputs” | A continuation segment has no `model`/`clip`/`vae`/`audio_vae`. Chain the pass-through outputs, or wire the Model Hub to every column. |
| “分辨率不一致” / resolution mismatch | A segment was rendered at a different canvas. Rerun that column with ↻ on the timeline. |
| Assembly is slow the first time | Every candidate preview is regenerated once (VAE decode per candidate). Subsequent runs reuse them. |
| No audio in the final video | Your H3 audio `VAE` is not connected to the assembler, or the model produced silence. |

## 中文说明

**H3 长视频时间轴**：把 MiniMax H3 变成可剪辑的长片工作流。

- **模型总对接**：四个模型接一次，分发给所有段。
- **分段节点**：一列就是一段。接上上一段的 `latent` 即自动续接（钉住尾部 39/90/141/192/243 帧）；
  `seconds` 表示**本段新增内容**时长，钉住的上下文另算。参考素材用 `<Picture 1>` / `<Video 1>` / `<Audio 1>` 引用。
- **时间轴枢纽**：节点本体就是时间轴面板，段口自动增长（最多 24 段），可单段重跑、挑候选、
  无缝预览、一键出片。
- **汇总拼接**：按段流式解码拼接，峰值显存只等于一段；接缝按视频帧数裁剪 + 跳过 AAC priming +
  等功率 2ms 交叉，所以不出"哒"声、不多帧。成片写 `output/h3_studio/final_*.mp4`，
  可把 prompt/workflow 写进容器元数据（拖回前端即可还原工作流）。

要求：ComfyUI ≥ 0.30.0（含 MiniMax H3 支持）、`av`、`imageio-ffmpeg`。24fps 固定；首段帧数 `17k+5`，
续接段 `39+51j`，节点会自动吸附并打印实际帧数。

## License

No license is attached to this project. The code is provided as is, for personal use; it is not
licensed for redistribution, resale or use in commercial products. Contact the author
(`SamLiu1000`) if you need permission.

未附带任何开源许可证。代码按"现状"提供，仅供个人使用，未授权再分发、转售或用于商业产品；
需要授权请与作者联系。
