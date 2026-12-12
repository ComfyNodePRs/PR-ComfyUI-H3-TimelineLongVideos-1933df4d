"""H3 Timeline Studio - Context KSampler (v3 node API).

One node per segment. Continuation segments pin the previous segment's latent
tail (video + audio) into the head of the target latent and protect it with a
two-stream hard-boundary noise mask (0=preserve / 1=generate, NestedTensor in
(video, audio) order - core PR #15375 path). The pinned head is trimmed from
the decoded output automatically.

Reference inputs mirror the official ReferenceToVideo: autogrow slots tagged
<Picture i> / <Video k> / <Audio j> in the prompt, plus optional first/last
frame pins (fl2va). Canvas size is decided by the chain start and inherited by
every continuation segment.
"""
import json
import math
import re
import os
import time

import comfy
import comfy.nested_tensor
import nodes
import node_helpers
import torch

from comfy_api.latest import io, InputImpl, Types
from fractions import Fraction

from comfy_extras.nodes_minimax_h3 import (
    CANVAS_MULTIPLE,
    FPS,
    REF_IMAGE_SHORT_EDGE,
    _empty_av_latent,
    _resize,
    adapt_canvas,
)

from . import grid, latent_store, av_writer, variants, seam
from .audio_utils import decode_audio, fit_audio, trim_edge_ramps


def _encode_ref_audio(audio_vae, audio):
    """编码参考音频。返回 (latent, t)；音频缺失/过短时返回 None（调用方降级）。

    注意 audio_vae 是 sd.VAE 包装：encode 期望 channel-last [B, L, C]，
    内部自行 movedim 成 [B, 2, L]（与 core nodes_minimax_h3 一致）。
    空波形会在 encoder 第一层卷积以 "padded input size (6) kernel (7)" 崩溃
    （0+2*3=6 < 7），必须在这里拦下。
    """
    import torchaudio

    waveform = audio["waveform"]  # [B, C, L]
    sr = int(audio["sample_rate"])
    vae_sr = int(getattr(audio_vae, "audio_sample_rate", 32000))
    if sr != vae_sr:
        waveform = torchaudio.functional.resample(waveform, sr, vae_sr)
    if waveform.ndim != 3 or waveform.shape[-1] < vae_sr // 2:
        got = (waveform.shape[-1] / vae_sr) if (waveform.ndim == 3 and waveform.shape[-1]) else 0
        print(f"[H3 Timeline Studio] 参考音频过短/为空（{got:.2f}s），已跳过该音频参考")
        return None
    z = audio_vae.encode(waveform[:1].movedim(1, -1))  # [1, 32, 2, T]
    return z, z.shape[-1]


def _streams(latent_dict):
    samples = latent_dict["samples"]
    if isinstance(samples, comfy.nested_tensor.NestedTensor):
        return samples.unbind()
    return samples[0], samples[1]


def _pack(latent_dict, video, audio):
    out = latent_dict.copy()
    out["samples"] = comfy.nested_tensor.NestedTensor((video.contiguous(), audio.contiguous()))
    out.pop("noise_mask", None)
    return out


class H3StudioContextKSampler(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="H3StudioContextKSampler",
            display_name="H3 Timeline · Segment (Context KSampler)",
            category="H3 Timeline Studio",
            description=(
                "长视频分段采样：接上 context_latent 即自动续接（上一段尾部 39 帧硬保留，"
                "输出自动去头+音频对齐）。参考媒体用 <Picture i>/<Video k>/<Audio j> 在提示词中引用。"
            ),
            inputs=[
                io.Model.Input("model", optional=True,
                               tooltip="从模型总对接接入，或从上一段的 model 直通输出串联"),
                io.Clip.Input("clip", optional=True,
                              tooltip="从模型总对接接入，或从上一段的 clip 直通输出串联"),
                io.Vae.Input("vae", optional=True,
                             tooltip="从模型总对接接入，或从上一段的 vae 直通输出串联"),
                io.Vae.Input("audio_vae", optional=True,
                             tooltip="从模型总对接接入，或从上一段的 audio_vae 直通输出串联"),
                io.String.Input("prompt", multiline=True, dynamic_prompts=True,
                                tooltip="本段画面描述。参考媒体用 <Picture 1> / <Video 1> / <Audio 1> 标签引用"),
                io.String.Input("negative_prompt", multiline=True, default=""),
                io.Int.Input("segment_index", default=1, min=1, max=64, step=1,
                             tooltip="第几段。第 1 段为起点段；接上一段的 latent 输入即为续接段"),
                io.Float.Input("seconds", default=6.0, min=1.0, max=120.0, step=0.1,
                               tooltip="本段总时长（秒），自动吸附到 H3 合法网格"),
                io.Int.Input("width", default=1344, min=32, max=nodes.MAX_RESOLUTION, step=32,
                             tooltip="仅起点段生效；续接段自动继承上一段的分辨率"),
                io.Int.Input("height", default=768, min=32, max=nodes.MAX_RESOLUTION, step=32,
                             tooltip="仅起点段生效；续接段自动继承上一段的分辨率"),
                io.Int.Input("seed", default=0, min=0, max=0xFFFFFFFFFFFFFFFF,
                             control_after_generate=True),
                io.Int.Input("steps", default=30, min=1, max=200),
                io.Float.Input("cfg", default=6.0, min=0.0, max=100.0, step=0.1),
                io.Combo.Input("sampler_name", options=comfy.samplers.KSampler.SAMPLERS),
                io.Combo.Input("scheduler", options=comfy.samplers.KSampler.SCHEDULERS),
                io.Int.Input("context_frames", default=grid.CONTEXT_FRAMES, min=0, max=243,
                             tooltip="续接时钉住上一段尾部的帧数，0 关闭。合法档位是 H3 音画网格 "
                                     "39+51j：39/90/141/192/243（39=1.6s，90=3.7s，越大衔接越稳、"
                                     "每段重复内容越多），其他值会被视为 39"),
                io.Latent.Input("context_latent", optional=True,
                                tooltip="上一段的 latent 输出。接上即自动续接"),
                io.Image.Input("first_frame", optional=True,
                               tooltip="本段首帧（I2V）。续接段开头已被钉住，此输入被忽略"),
                io.Image.Input("last_frame", optional=True,
                               tooltip="本段末帧（fl2va），钉在本段最后一帧"),
                io.Autogrow.Input("ref_images", optional=True,
                    template=io.Autogrow.TemplatePrefix(
                        input=io.Image.Input("ref_image", tooltip="参考图"),
                        prefix="ref_image_", min=0, max=9)),
                io.Autogrow.Input("ref_videos", optional=True,
                    template=io.Autogrow.TemplatePrefix(
                        input=io.Image.Input("ref_video", tooltip="参考视频帧（24fps，≥5 帧）"),
                        prefix="ref_video_", min=0, max=3)),
                io.Autogrow.Input("ref_video_audios", optional=True,
                    template=io.Autogrow.TemplatePrefix(
                        input=io.Audio.Input("ref_video_audio", tooltip="对应序号参考视频的音轨"),
                        prefix="ref_video_audio_", min=0, max=3)),
                io.Autogrow.Input("ref_audios", optional=True,
                    template=io.Autogrow.TemplatePrefix(
                        input=io.Audio.Input("ref_audio", tooltip="独立参考音频"),
                        prefix="ref_audio_", min=0, max=3)),
            ],
            outputs=[
                io.Model.Output(display_name="model (直通)"),
                io.Clip.Output(display_name="clip (直通)"),
                io.Vae.Output(display_name="vae (直通)"),
                io.Vae.Output(display_name="audio_vae (直通)"),
                io.Latent.Output(display_name="latent (供下一段)"),
                io.Image.Output(display_name="视频帧"),
                io.Audio.Output(display_name="音频"),
                io.Video.Output(display_name="video (音画合一)"),
            ],
            # hidden 只取 extra_pnginfo（workflow）："prompt" 与本节点的画面
            # 描述输入同名会冲突；workflow JSON 里本就含完整 prompt，足够还原
            hidden=[io.Hidden.extra_pnginfo],
        )

    @classmethod
    def _merge_media(cls, ref_images, ref_videos, ref_video_audios, ref_audios, media):
        """Flatten autogrow slots + structured media dict into plain lists."""
        media = media or {}
        img_list = [v for v in (ref_images or {}).values() if v is not None]
        img_list += list(media.get("images") or [])

        video_pairs = []
        for name, frames in (ref_videos or {}).items():
            if frames is None:
                continue
            track = (ref_video_audios or {}).get("ref_video_audio_" + name.rsplit("_", 1)[-1])
            video_pairs.append((frames, track))
        for v in media.get("videos") or []:
            video_pairs.append((v["frames"], v.get("audio")))

        audio_list = [v for v in (ref_audios or {}).values() if v is not None]
        audio_list += list(media.get("audios") or [])
        return img_list, video_pairs, audio_list

    @classmethod
    def _conditioning(cls, clip, vae, audio_vae, prompt, negative_prompt,
                      img_list, video_pairs, audio_list,
                      first_frame, last_frame, width, height, total_frames):
        ref_items, ref_blocks = [], []

        for img in img_list:
            if img.ndim != 4:
                raise ValueError(
                    f"参考图必须是 [B,H,W,C] 的 IMAGE 张量，收到 {tuple(img.shape)}。"
                    "媒体导入节点的图片输出已带 batch 维；如果接的是别的节点，请用 Batch Image。")
            img = img[:1]
            h, w = img.shape[1], img.shape[2]
            scale = min(1.0, math.sqrt((width * height) / (w * h)))
            tw = max(CANVAS_MULTIPLE, round(w * scale / CANVAS_MULTIPLE) * CANVAS_MULTIPLE)
            th = max(CANVAS_MULTIPLE, round(h * scale / CANVAS_MULTIPLE) * CANVAS_MULTIPLE)
            # center-crop to preserve aspect instead of stretching
            resized = _resize(img, tw, th, "center")
            ref_items.append({"type": "image", "data": resized})
            if vae is not None:
                z = vae.encode(resized)
                ref_blocks.append({"kind": "image", "latent_h": th // 16, "latent_w": tw // 16, "latent": z})

        for video_frames, soundtrack in video_pairs:
            vh, vw = video_frames.shape[1], video_frames.shape[2]
            cw, ch = adapt_canvas(vw, vh)
            if vw * vh < cw * ch:
                cw = max(CANVAS_MULTIPLE, round(vw / CANVAS_MULTIPLE) * CANVAS_MULTIPLE)
                ch = max(CANVAS_MULTIPLE, round(vh / CANVAS_MULTIPLE) * CANVAS_MULTIPLE)
            frames = _resize(video_frames, cw, ch, "center")
            if frames.shape[0] > total_frames:
                frames = frames[:total_frames]
            n = frames.shape[0]
            if n < 5:
                raise ValueError("参考视频至少需要 5 帧（24fps 下约 0.2 秒）")
            while n % 17 != 5:
                n -= 1
            frames = frames[:n]
            if soundtrack is not None:
                ref_items.append({"type": "audio"})
            sample_idx = list(range(0, frames.shape[0], FPS // 2))
            ref_items.append({"type": "video", "data": frames[sample_idx],
                              "timestamps": [i / 2.0 for i in range(len(sample_idx))]})
            if vae is None:
                continue
            z = vae.encode(frames)
            audio_latent, ref_audio_t = (None, 0)
            if soundtrack is not None and audio_vae is not None:
                enc = _encode_ref_audio(audio_vae, soundtrack)
                if enc is not None:
                    audio_latent, ref_audio_t = enc
            ref_blocks.append({"kind": "video_audio" if ref_audio_t else "video",
                               "latent_t": z.shape[2], "latent_h": ch // 16, "latent_w": cw // 16,
                               "ref_audio_t": ref_audio_t, "latent": z, "audio_latent": audio_latent})

        for audio in audio_list:
            enc = _encode_ref_audio(audio_vae, audio) if audio_vae is not None else None
            if enc is None:
                # 音频缺失/过短：不作为 <Audio> 参考提交（也无需 ref_items 占位）
                continue
            ref_items.append({"type": "audio"})
            audio_latent, ref_audio_t = enc
            ref_blocks.append({"kind": "audio", "ref_audio_t": ref_audio_t, "audio_latent": audio_latent})

        keyframes = []
        if first_frame is not None:
            cw, ch = adapt_canvas(first_frame.shape[2], first_frame.shape[1])
            img = _resize(first_frame[:1], cw, ch, "center")
            keyframes.append({"resolved_frame_index": 0, "latent": vae.encode(img)})
        if last_frame is not None:
            cw, ch = adapt_canvas(last_frame.shape[2], last_frame.shape[1])
            img = _resize(last_frame[:1], cw, ch, "center")
            keyframes.append({"resolved_frame_index": total_frames - 1, "latent": vae.encode(img)})

        tokens = clip.tokenize(prompt, minimax_ref_items=ref_items if ref_items else None)
        cond = clip.encode_from_tokens_scheduled(tokens)
        if ref_blocks:
            cond = node_helpers.conditioning_set_values(cond, {"minimax_refs": ref_blocks})
        if keyframes:
            cond = node_helpers.conditioning_set_values(cond, {"minimax_keyframes": keyframes})
        neg = clip.encode_from_tokens_scheduled(clip.tokenize(negative_prompt or ""))
        return cond, neg

    @classmethod
    def execute(cls, model, clip, vae, audio_vae, prompt, negative_prompt, segment_index,
                seconds, width, height, seed, steps, cfg, sampler_name, scheduler,
                context_frames=grid.CONTEXT_FRAMES, context_latent=None,
                first_frame=None, last_frame=None, ref_images=None, ref_videos=None,
                ref_video_audios=None, ref_audios=None,
                extra_pnginfo=None, **kwargs) -> io.NodeOutput:
        # 旧工作流的裸名 autogrow 槽（ref_image_0 等，无组前缀）核心不归组、
        # 会原样透传进 kwargs；收进对应的组 dict，与正常 autogrow 输入合并。
        _bare_groups = {
            "ref_image": "ref_images", "ref_video": "ref_videos",
            "ref_video_audio": "ref_video_audios", "ref_audio": "ref_audios",
        }
        for _key, _val in kwargs.items():
            _m = re.match(r"^(ref_image|ref_video_audio|ref_video|ref_audio)_\d+$", _key)
            if not _m:
                continue
            _group = _bare_groups[_m.group(1)]
            _base = {"ref_images": ref_images, "ref_videos": ref_videos,
                     "ref_video_audios": ref_video_audios, "ref_audios": ref_audios}[_group]
            _merged = dict(_base or {})
            _merged[_key] = _val
            if _group == "ref_images":
                ref_images = _merged
            elif _group == "ref_videos":
                ref_videos = _merged
            elif _group == "ref_video_audios":
                ref_video_audios = _merged
            else:
                ref_audios = _merged

        if context_frames > 0:
            # 吸附到 H3 音画网格档位 39+51j：39/90/141/192/243…
            j = max(0, round((context_frames - 39) / 51))
            context_frames = 39 + 51 * j
        _t0 = time.perf_counter()
        _log = lambda msg, t0=_t0: print(
            f"[H3 TS 计时] 段 {segment_index}: {msg} (+{time.perf_counter() - t0:.1f}s, "
            f"累计 {time.perf_counter() - _t0:.1f}s)")
        # 单独重跑续接段（↻重做本段 / ⚡单段生成）时上一段被 bypass，
        # context_latent 输入会断供成 None。此时只要磁盘上有上一段的
        # 选中候选就仍按续接处理——否则本段会退化成独立首段：用节点
        # 默认分辨率生成一段与上一段毫无关系的视频。
        ctx_src = None
        if context_frames > 0 and int(segment_index) > 1:
            try:
                sel = variants.selected_variant(segment_index - 1)
                if sel is not None:
                    cand = variants.effective_latent_path(segment_index - 1, sel)
                    if os.path.exists(cand):
                        ctx_src = latent_store.load_av(cand)
            except Exception:
                ctx_src = None
        _log("上一段上下文已就绪" + ("（磁盘加载）" if ctx_src is not None else ""))
        continuation = (context_latent is not None or ctx_src is not None) and context_frames > 0
        missing = [n for n, v in (("model", model), ("clip", clip), ("vae", vae),
                                  ("audio_vae", audio_vae)) if v is None]
        if missing:
            raise ValueError(
                f"缺少模型输入：{', '.join(missing)}。从模型总对接接入本段（第 1 段），"
                "或把上一段对应名称的直通输出接过来（后续段）。")
        img_list, video_pairs, audio_list = cls._merge_media(
            ref_images, ref_videos, ref_video_audios, ref_audios, None)

        if continuation:
            # 上下文 = 上一段"选中"的候选（磁盘为准）。链式运行时上一段刚生成
            # 并自动选中最新候选，磁盘值与新输出一致；单独重跑某段时上一段
            # 被 bypass、连线断供，磁盘选中值是唯一（也是用户真正想要的）上下文。
            if ctx_src is not None:
                prev_v, prev_a, _prev_meta = ctx_src
            else:
                prev_v, prev_a = _streams(context_latent)
            prev_frames = grid.pixel_frames(prev_v.shape[2])
            if prev_frames < context_frames:
                raise ValueError(
                    f"上一段只有 {prev_frames} 帧，不足以钉住 {context_frames} 帧（segments 顺序错误？）")
            # 画布由链条起点决定：续接段一律继承上一段的分辨率
            width = prev_v.shape[-1] * 16
            height = prev_v.shape[-2] * 16
            # seconds 语义 = 本段【新内容】时长；钉住的上下文帧额外附加，
            # 否则续接段成片会比首段短（用户设 6s 只得到 6s-上下文 的内容）
            total_frames = grid.snap_continuation_length(
                (context_frames + seconds * FPS) / FPS)
            if total_frames - context_frames < 17:
                total_frames = grid.snap_continuation_length(
                    (context_frames + 17) / FPS)
        else:
            prev_v = prev_a = None
            total_frames = grid.snap_first_length(seconds)

        # 尺寸合法性：只拦截 0/非正数（无法构造 latent）。小分辨率（如 32×32）
        # 允许直接尝试，由模型自行决定是否支持，不做硬性下限拦截。
        if width <= 0 or height <= 0:
            raise ValueError(
                f"画布尺寸非法：{width}×{height}。请检查分辨率来源节点"
                f"（如 Resolution-and-Ratio 的 scale 百分比）。")
        latent, _ = _empty_av_latent(width, height, total_frames)
        tgt_v, tgt_a = _streams(latent)

        noise_mask = None
        if continuation:
            ctx_steps = grid.latent_steps_for_frames(context_frames)
            ctx_ticks = grid.audio_ticks(context_frames)
            tgt_v[:, :, :ctx_steps] = prev_v[:, :, -ctx_steps:].to(
                device=tgt_v.device, dtype=tgt_v.dtype)
            tgt_a[..., :ctx_ticks] = prev_a[..., -ctx_ticks:].to(
                device=tgt_a.device, dtype=tgt_a.dtype)
            video_mask = torch.ones_like(tgt_v[:, :1])
            video_mask[:, :, :ctx_steps] = 0.0
            audio_mask = torch.ones_like(tgt_a[:, :1])
            audio_mask[..., :ctx_ticks] = 0.0
            noise_mask = comfy.nested_tensor.NestedTensor((video_mask, audio_mask))
            new_frames = total_frames - context_frames
        else:
            new_frames = total_frames

        positive, negative = cls._conditioning(
            clip, vae, audio_vae, prompt, negative_prompt,
            img_list, video_pairs, audio_list,
            None if continuation else first_frame, last_frame,
            width, height, total_frames)

        work = latent.copy()
        if noise_mask is not None:
            work["noise_mask"] = noise_mask
        out_latent = nodes.common_ksampler(
            model, seed, steps, cfg, sampler_name, scheduler,
            positive, negative, work, denoise=1.0)[0]
        _log(f"采样完成（{steps} 步, total_frames={total_frames}, ctx={context_frames}）")
        out_latent.pop("noise_mask", None)
        out_v, out_a = _streams(out_latent)

        result = _pack(latent, out_v, out_a)

        images = vae.decode(out_v)
        if images.ndim == 5:
            # video VAE decodes [B,C,T,H,W] -> [B,T,H,W,C]; flatten to frames
            images = images.reshape(-1, *images.shape[2:])
        decoded = decode_audio(audio_vae, out_a)
        _log("VAE 解码完成")
        sr = decoded["sample_rate"]
        wav = decoded["waveform"][0]

        if continuation:
            # 接缝重复帧：模型常在钉住区之后先吐一张≈末帧的画面，成片里
            # 就是接缝处"顿一下"。判据与汇总拼接完全一致（同段同 latent），
            # 保证预览与成片的帧数/时长不打架。
            extra = seam.trim_duplicate_seam_frame(images, context_frames,
                                                   f"段 {segment_index} ")
            images = images[context_frames + extra:]
            # 音频去头：ticks(40Hz) 换算成波形采样点，不能拿 tick 数当采样点数裁
            cut = int(round(grid.audio_ticks(context_frames) * sr / grid.AUDIO_HZ))
            wav = wav[..., cut:]

        # 去头之后实际帧数才是拼接时长依据（丢帧时同步缩短，音画仍严格等长）
        new_frames = int(images.shape[0])

        # match_tail: pin audio to exactly new_frames/fps so segment concat never drifts
        want = int(round(new_frames / FPS * sr))
        # 先裁掉模型自带的段首/段尾淡入淡出斜坡，再重采样对齐到 want：
        # 不裁的话接缝处"前段淡出 + 后段淡入"叠加，电平掉到 -25dB 以下，
        # 听感就是接缝"哒"的一声
        wav = trim_edge_ramps(wav, sr)
        # 整段重采样对齐(替代截/补):消除段内音频渐行漂移
        wav = fit_audio(wav, want, f"段 {segment_index}")
        # 这里不做淡入淡出：段预览存原始音频，接缝的等功率交叉淡化由
        # 成片汇总 / 时间轴拼接统一做（此处淡出+下一段淡入会留下 8ms 凹口，
        # 听感就是接缝处"哒"的一下）

        # 写入下一个候选槽位（满 5 个会在这里抛错，阻止再生成）
        v_num = variants.next_variant_number(segment_index)
        latent_store.save_av(variants.latent_path(segment_index, v_num),
                             out_v.cpu(), out_a.cpu(), {
            "segment_index": int(segment_index), "total_frames": int(total_frames),
            "context_frames": int(context_frames) if continuation else 0,
            "new_frames": int(new_frames), "fps": FPS, "variant": int(v_num),
            "seed": int(seed),
        })
        variants.set_selected(segment_index, v_num)  # 生成后自动切换选中
        # 段预览的容器元数据：workflow（含完整 prompt）+ 段信息，
        # 拖进 ComfyUI 即可还原工作流、在播放器里也能看到来源段
        seg_metadata = {
            " encoder": "ComfyUI-H3-TimelineLongVideos", "fps": str(FPS),
            "segment": str(int(segment_index)), "variant": str(int(v_num)),
            "seed": str(int(seed)),
        }
        if extra_pnginfo:
            for k, v in extra_pnginfo.items():
                seg_metadata[k] = v if isinstance(v, str) else json.dumps(v)
        try:
            av_writer.save_mp4(variants.preview_path(segment_index, v_num),
                               images, FPS, wav, sr, metadata=seg_metadata)
        except Exception as e:
            # never fail the segment for a preview, but never hide the cause
            import traceback
            print(f"[H3 Timeline Studio] 段 {segment_index} 预览写入失败：{e}")
            traceback.print_exc()
        _log("候选已落盘 + 预览已写出")

        audio_out = {"waveform": wav.unsqueeze(0), "sample_rate": sr}
        # 标准 VIDEO 对象（音画合一，fps=24）：可直接接官方 SaveVideo
        video_obj = InputImpl.VideoFromComponents(
            Types.VideoComponents(images=images, audio=audio_out,
                                  frame_rate=Fraction(FPS)))
        return io.NodeOutput(model, clip, vae, audio_vae, result, images, audio_out, video_obj)
