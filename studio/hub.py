"""Model hub and final assembler nodes."""
import json
import os
import time

import comfy
import comfy.nested_tensor
import folder_paths
import torch

from . import av_writer, grid, latent_store, variants, seam
from .audio_utils import SeamJoiner, decode_audio, edge_fade, fit_audio, trim_edge_ramps

OUTPUT_SUBFOLDER = "h3_studio"
FPS = grid.FPS


def _assemble_downstream(prompt):
    """扫 hidden PROMPT（API 格式 workflow），返回引用 H3StudioAssemble 输出的
    下游节点 [(id, class_type), ...]。输出悬空时 auto_save=False 才允许瞬间跳过。"""
    if not isinstance(prompt, dict):
        return []
    my_ids = {str(nid) for nid, n in prompt.items()
              if isinstance(n, dict) and n.get("class_type") == "H3StudioAssemble"}
    if not my_ids:
        return []
    out = []
    for nid, node in prompt.items():
        if not isinstance(node, dict) or str(nid) in my_ids:
            continue
        for v in (node.get("inputs") or {}).values():
            if isinstance(v, list) and len(v) == 2 and str(v[0]) in my_ids:
                out.append((str(nid), str(node.get("class_type", "?"))))
                break
    return out


def _assemble_has_downstream(prompt):
    return bool(_assemble_downstream(prompt))


def _timeline_auto_save_in_prompt(prompt):
    """从执行用的 prompt 里直接读时间轴节点的 auto_save（开关"失联"时的兜底）。

    开关值是时间轴节点上的 widget，只要画布里有这个节点，prompt 里就带着它
    —— 不必依赖 latent 传递，也就不会因为"线接错了"而让整个开关失效。
    """
    for n in (prompt or {}).values():
        if isinstance(n, dict) and n.get("class_type") == "H3StudioTimeline":
            return bool((n.get("inputs") or {}).get("auto_save", True))
    return None


_warned_flagless = False


def _resolve_auto_save(timeline_latent, prompt):
    """时间轴“生成后保存成片”的最终取值。

    优先级：latent 里带来的标记（正常接线）→ prompt 里时间轴节点的值（接线
    有问题也能生效）→ 图里没有时间轴节点时退回 True（沿用本节点自己的行为）。
    """
    global _warned_flagless
    if isinstance(timeline_latent, dict) and "h3ts_auto_save" in timeline_latent:
        return bool(timeline_latent.get("h3ts_auto_save"))
    fb = _timeline_auto_save_in_prompt(prompt)
    if fb is not None:
        if not _warned_flagless:
            _warned_flagless = True
            print("[H3 Timeline Studio] 汇总：latent 里没带时间轴开关（timeline_latent 大概"
                  f"没接在时间轴输出上），已直接读时间轴节点的 auto_save={fb}。"
                  "建议把时间轴输出接到汇总节点的 timeline_latent。")
        return fb
    return True


# 类名里带这些词的节点通常会自己往磁盘写视频/图片（含 VHS_VideoCombine、
# SaveVideo、SaveAnimatedWEBP 等）。本节点跳过后它们照样会存。
_SAVER_HINTS = ("savevideo", "saveimage", "saveanimated", "savewebm", "saveaudio",
                "videocombine", "save")


def _downstream_savers(prompt, max_hops=6):
    """从本节点输出出发，沿下游链路找"会自己写文件"的节点。

    本节点跳过后，下游的 SaveVideo / VHS_VideoCombine 之类仍会按自己的设置
    往磁盘写 —— 用户看到"开关关着却多出文件"时，这条信息是唯一能指名凶手
    的东西（日志里报一下，免得来查"是不是插件又偷偷保存了"）。
    """
    if not isinstance(prompt, dict):
        return []
    mine = {str(nid) for nid, n in prompt.items()
            if isinstance(n, dict) and n.get("class_type") == "H3StudioAssemble"}
    if not mine:
        return []
    frontier, seen, savers = set(mine), set(mine), []
    for _ in range(max_hops):
        nxt = set()
        for nid, node in prompt.items():
            if not isinstance(node, dict) or str(nid) in seen:
                continue
            feeds = [str(v[0]) for v in (node.get("inputs") or {}).values()
                     if isinstance(v, list) and len(v) == 2]
            if not any(d in frontier for d in feeds):
                continue
            ct = str(node.get("class_type", "?"))
            if any(h in ct.lower() for h in _SAVER_HINTS):
                savers.append((str(nid), ct))
            seen.add(str(nid))
            nxt.add(str(nid))
        if not nxt:
            break
        frontier = nxt
    return savers


class H3StudioModelHub:
    """模型加载总对接：四路模型在此汇合，统一分发给所有段。"""

    CATEGORY = "H3 Timeline Studio"
    FUNCTION = "execute"
    RETURN_TYPES = ("MODEL", "CLIP", "VAE", "VAE")
    RETURN_NAMES = ("model", "clip", "vae", "audio_vae")

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "vae": ("VAE",),
                "audio_vae": ("VAE",),
            },
        }

    def execute(self, model, clip, vae, audio_vae):
        return (model, clip, vae, audio_vae)


class H3StudioAssemble:
    """汇总拼接 · 保存视频：接在时间轴节点之后。按段序号读磁盘上所有段的
    latent，解码、去头、拼接成成片 mp4。"""

    CATEGORY = "H3 Timeline Studio"
    FUNCTION = "execute"
    RETURN_TYPES = ("IMAGE", "AUDIO", "LATENT", "LATENT", "VIDEO")
    RETURN_NAMES = ("视频帧", "音频", "视频latent", "音频latent", "video (音画合一)")
    OUTPUT_NODE = True

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        # 永远重跑：时间轴的"保存成片"按钮靠再次入队触发本节点，若命中执行
        # 缓存就会"点了保存但什么都没写"。auto_save 关着时这里只是瞬间返回，
        # 代价可以忽略。
        return float("nan")

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "vae": ("VAE",),
                "audio_vae": ("VAE",),
            },
            "optional": {
                "timeline_latent": ("LATENT", {"tooltip": "接时间轴节点的输出，只为保证执行顺序在所有段之后"}),
                "save_video": ("BOOLEAN", {"default": True, "label_on": "保存视频", "label_off": "不保存",
                                           "tooltip": "开关：是否写出 mp4 成片文件。"
                                                      "关：仍完整解码拼接并把帧/音频/latent 输出给下游节点"
                                                      "（保存交给下游节点），只是本节点不写文件；"
                                                      "开：写出成片 mp4 并在内嵌预览里播放。"
                                                      "省时间的快速跳过请用时间轴上的“生成后保存成片”开关。"}),
                "save_metadata": ("BOOLEAN", {"default": True, "label_on": "保存元数据", "label_off": "不保存",
                                               "tooltip": "开关：是否把 prompt / workflow 写进成片 mp4 的容器元数据。"
                                                          "开：前端拖入成片即可还原完整工作流；"
                                                          "关：成片不含 prompt/workflow（保留 encoder/fps 基本字段）。"}),
                "filename_prefix": ("STRING", {"default": "h3_studio/final"}),
                "crf": ("INT", {"default": 18, "min": 0, "max": 51, "step": 1,
                                 "tooltip": "视频质量：越小越清晰、文件越大（18 推荐，23 省空间）"}),
                "max_segments": ("INT", {"default": 32, "min": 1, "max": 64}),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
            },
        }

    def execute(self, vae, audio_vae, timeline_latent=None, save_video=True,
                save_metadata=True,
                filename_prefix="h3_studio/final",
                crf=18, max_segments=32, prompt=None, extra_pnginfo=None):
        """流式拼接：每段 解码 -> 写入 mp4 -> 释放，峰值资源 = 单段。

        本节点直接写出完整 mp4 成片（output/h3_studio/final_XXXXX_.mp4），
        前端在本节点内嵌视频预览，保存完即可播放。

        输出整片帧张量 [F,H,W,C] 和完整音频，可直接接 SaveVideo / VHS /
        剪辑等后续节点（长片帧张量会占内存，约 0.4GB/分钟@480p）。

        时间轴上的"生成后保存成片"未勾选时，通过 latent dict 的
        h3ts_auto_save=False 传到这里：立即返回，不解码不写盘。
        """
        # 两个开关语义不同：
        #   本节点 save_video = 是否“写出 mp4 成片文件”。关：仍完整解码、
        #     拼接并把帧/音频/latent 输出给下游节点（保存交给下游），只是
        #     不写本节点的 mp4 文件、无内嵌成片预览。
        #   时间轴的 h3ts_auto_save = 是否执行整个汇总管线。关：瞬间跳过
        #     （省去整片解码时间，只生成候选）。
        save_file = bool(save_video)
        auto_save = _resolve_auto_save(timeline_latent, prompt)
        if not auto_save:
            # 时间轴“生成后保存成片”=关：这次执行**完全不走汇总** —— 不解码、
            # 不拼接、不读磁盘 latent、不写任何文件，直接返回空数据。
            # （旧逻辑为了保证下游能拿到真实画面，仍会整片解码拼接，几段片就
            # 白等几分钟；用户要的是"生成时别跑汇总"，所以这里硬跳过。）
            downstream = _assemble_downstream(prompt)
            if downstream:
                names = "、".join(f"{t}(#{i})" for i, t in downstream)
                print("[H3 Timeline Studio] 汇总跳过：时间轴“生成后保存成片”=关，"
                      f"下游 {names} 本次拿不到画面。要出片请点时间轴上的“💾保存成片”"
                      "（或先断开下游再把开关打开）。")
                savers = _downstream_savers(prompt)
                if savers:
                    who = "、".join(f"{t}(#{i})" for i, t in savers)
                    print(f"[H3 Timeline Studio] 注意：下游里的 {who} 属于保存类节点，"
                          "会按它自己的设置写盘（不是本插件写的，文件名也不是 "
                          "h3_studio/final_*.mp4）；要彻底零文件请断开它们。")
            else:
                print("[H3 Timeline Studio] 汇总跳过：时间轴“生成后保存成片”=关，"
                      "只生成候选，不解码、不写盘。")
            return {"ui": {"h3_studio_final": []}, "result": (None, None, None, None, None)}

        import comfy.model_management

        seg_infos = []
        for idx in range(1, int(max_segments) + 1):
            if not variants.variant_list(idx):
                break
            sel = variants.selected_variant(idx)
            seg_infos.append((idx, sel, variants.latent_path(idx, sel)))
        if not seg_infos:
            raise RuntimeError("没有找到任何段 latent（先运行 Context KSampler 生成各段）")

        first_v = latent_store.load_av(seg_infos[0][2])[0]
        h_out, w_out = first_v.shape[-2] * 16, first_v.shape[-1] * 16
        del first_v

        audio_sr = int(getattr(audio_vae, "audio_sample_rate_output",
                               getattr(audio_vae, "audio_sample_rate", 32000)))
        if save_file:
            full_output, filename, counter, subfolder, _ = folder_paths.get_save_image_path(
                filename_prefix, folder_paths.get_output_directory(), h_out, w_out)
            file = f"{filename}_{counter:05}_.mp4"
            out_path = os.path.join(full_output, file)
        else:
            file, subfolder = None, None
            print("[H3 Timeline Studio] 保存开关关闭：完整解码拼接并输出给下游节点，不写出 mp4 成片文件")

        preview_dir = os.path.join(folder_paths.get_temp_directory(), OUTPUT_SUBFOLDER)
        # 成片容器元数据（VHS VideoCombine 同款）：prompt / workflow / 尾帧提示，
        # ComfyUI 前端拖入成片即可还原完整工作流
        file_metadata = {" encoder": "ComfyUI-H3-TimelineLongVideos", "fps": str(FPS)}
        if save_metadata:
            if prompt:
                file_metadata["prompt"] = json.dumps(prompt)
            if extra_pnginfo:
                for k, v in extra_pnginfo.items():
                    file_metadata[k] = v if isinstance(v, str) else json.dumps(v)
        writer = (av_writer.StreamingMp4Writer(out_path, FPS, sample_rate=audio_sr, crf=crf,
                                              metadata=file_metadata) if save_file else None)
        total_frames = 0
        sr = audio_sr
        wav_all = []
        frames_all = []
        # 接缝：等功率 2ms 微交叉淡化（取代"段尾淡出+段首淡入"的凹口做法）
        joiner = SeamJoiner(sr)
        seg_hw = None
        lat_v_list = []
        lat_a_list = []
        try:
            for seg_idx, sel, path in seg_infos:
                _t0 = time.perf_counter()
                # 重建该段非选中候选的预览（temp 在重启/清理后会丢失）。
                # 已有预览文件的直接跳过——逐候选解码 5GB VAE 换入换出非常慢
                for v in variants.variant_list(seg_idx):
                    if v == sel:
                        continue
                    if os.path.exists(variants.effective_preview_path(seg_idx, v)):
                        continue
                    try:
                        vv, va, vm = latent_store.load_av(variants.latent_path(seg_idx, v))
                        v_images = vae.decode(vv)
                        if v_images.ndim == 5:
                            v_images = v_images.reshape(-1, *v_images.shape[2:])
                        v_dec = decode_audio(audio_vae, va)
                        v_wav = v_dec["waveform"][0]
                        v_sr = v_dec["sample_rate"]
                        v_ctx = int(vm.get("context_frames") or 0)
                        if v_ctx:
                            # 与选中候选/分段节点用同一套接缝判据，保证三处帧数一致
                            extra = seam.trim_duplicate_seam_frame(v_images, v_ctx,
                                                                   f"重建段 {seg_idx} ")
                            v_images = v_images[v_ctx + extra:]
                            # ticks(40Hz) -> 波形采样点换算
                            v_wav = v_wav[..., int(round(grid.audio_ticks(v_ctx) * v_sr / grid.AUDIO_HZ)):]
                        nf = v_images.shape[0]
                        want = int(round(nf / FPS * v_sr))
                        v_wav = trim_edge_ramps(v_wav, v_sr)
                        v_wav = fit_audio(v_wav, want, f"重建段 {seg_idx}")
                        # 段预览写原始音频：接缝交叉淡化由时间轴拼接/成片汇总
                        # 统一处理（这里淡入淡出会在接缝留凹口 → "哒"）
                        av_writer.save_mp4(variants.effective_preview_path(seg_idx, v), v_images, FPS, v_wav, v_sr)
                        del vv, va, vm, v_images, v_dec, v_wav
                        comfy.model_management.soft_empty_cache()
                    except Exception as e:
                        print(f"[H3 Timeline Studio] 段 {seg_idx} 候选 {v} 预览重建失败：{e}")

                # 选中候选：解码 -> 直接进成片 -> 释放
                video, audio, meta = latent_store.load_av(path)
                # 分辨率一致性检查：各段必须同画布，否则最后的拼接会以
                # 难懂的 tensor 尺寸错误崩溃——这里提前给出明确指引
                hw = (video.shape[-2] * 16, video.shape[-1] * 16)
                if seg_hw is None:
                    seg_hw = hw
                elif hw != seg_hw:
                    raise RuntimeError(
                        f"段 {seg_idx} 的分辨率是 {hw[1]}×{hw[0]}，与段 "
                        f"{seg_infos[0][0]} 的 {seg_hw[1]}×{seg_hw[0]} 不一致，"
                        "无法拼接成片。请在时间轴上把分辨率不符的段 ↻ 重做"
                        "（续接段会自动继承首段画布）。")
                ctx = int(meta.get("context_frames") or 0)
                # 拼接用 latent：去头后收集（video [B,24,T,h,w] / audio [B,32,2,Ta]）
                lat_v = video[:, :, ctx:] if ctx else video
                lat_a = audio[..., grid.audio_ticks(ctx):] if ctx else audio
                lat_v_list.append(lat_v.cpu())
                lat_a_list.append(lat_a.cpu())
                images = vae.decode(video)
                if images.ndim == 5:
                    images = images.reshape(-1, *images.shape[2:])
                decoded = decode_audio(audio_vae, audio)
                sr = decoded["sample_rate"]
                wav = decoded["waveform"][0]
                if ctx:
                    extra = seam.trim_duplicate_seam_frame(images, ctx, f"汇总段 {seg_idx} ")
                    images = images[ctx + extra:]
                    # ticks(40Hz) -> 波形采样点换算
                    wav = wav[..., int(round(grid.audio_ticks(ctx) * sr / grid.AUDIO_HZ)):]
                new_frames = images.shape[0]
                want = int(round(new_frames / FPS * sr))
                # 整段重采样对齐(替代截/补):消除段内音频渐行漂移
                wav = trim_edge_ramps(wav, sr)
                wav = fit_audio(wav, want, f"汇总段 {seg_idx}")
                # 接缝处理交给 joiner：它扣住每段最后 2ms，与下一段开头做
                # 等功率交叉淡化。不要在这里做淡出/淡入（会在接缝留凹口，
                # 听感就是"哒"的一声）。
                if writer is not None:
                    writer.add_video(images)
                total_frames += new_frames
                frames_all.append(images.cpu())
                # 段预览文件写的是**未做接缝处理**的原始段音频：时间轴拼接
                # 会自己按帧数裁剪 + 交叉淡化，两处结果才能一致
                piece = joiner.push(wav)
                if piece is not None:
                    if not wav_all:
                        # 文件最开头：3ms 淡入，避免从满幅突然起音"啪"一下
                        piece = edge_fade(piece, sr, fade_in_ms=3.0)
                    if writer is not None:
                        writer.add_audio(piece, sr)
                    wav_all.append(piece.cpu())
                try:
                    av_writer.save_mp4(variants.preview_path(seg_idx, sel), images, FPS, wav, sr)
                except Exception as e:
                    print(f"[H3 Timeline Studio] 段 {seg_idx} 选中候选预览写入失败：{e}")
                print(f"[H3 TS 计时] 汇总: 段 {seg_idx} 处理完成 "
                      f"(+{time.perf_counter() - _t0:.1f}s)")
                del video, audio, meta, images, decoded, wav
                comfy.model_management.soft_empty_cache()
        finally:
            # 中断/取消时 writer 的残片已在 close 里清理；这里吞掉收尾异常，
            # 避免覆盖真正需要上报的原始错误
            tail = joiner.flush()
            if tail is not None and len(wav_all) > 0:
                # 文件最末尾：3ms 淡出，避免尾部突然截断"啪"一下
                tail = edge_fade(tail, sr, fade_out_ms=3.0)
                wav_all.append(tail.cpu())
                if writer is not None:
                    try:
                        writer.add_audio(tail, sr)
                    except Exception as e:
                        print(f"[H3 Timeline Studio] 收尾音频写入失败：{e}")
            if writer is not None:
                try:
                    writer.close()
                except Exception as e:
                    print(f"[H3 Timeline Studio] 成片收尾未完成（可忽略如果刚才取消了任务）：{e}")

        # 整片帧张量 [F,H,W,C] + 完整音频：可直接接 SaveVideo / VHS 等节点
        frames_out = torch.cat(frames_all, dim=0)
        wav_out = torch.cat(wav_all, dim=-1)
        audio_out = {"waveform": wav_out.unsqueeze(0), "sample_rate": sr}
        # 拼接后的视频/音频 latent 分开输出：
        #   视频latent {"samples": [B,24,T,h,w]} → 官方 VAE Decode
        #   音频latent {"samples": [B,32,2,Ta]} → 官方 VAE Decode Audio
        video_latent = {"samples": torch.cat(lat_v_list, dim=2)}
        audio_latent = {"samples": torch.cat(lat_a_list, dim=3)}
        # 标准 VIDEO 对象（音画合一，fps=24）：可直接接官方 SaveVideo
        from comfy_api.latest import InputImpl, Types
        from fractions import Fraction
        video_obj = InputImpl.VideoFromComponents(
            Types.VideoComponents(images=frames_out, audio=audio_out,
                                  frame_rate=Fraction(FPS)))
        if save_file:
            ui = {"h3_studio_final": [{
                "filename": file, "subfolder": subfolder, "type": "output",
                "frames": int(total_frames),
                "duration": round(total_frames / FPS, 3),
            }]}
        else:
            ui = {"h3_studio_final": []}
        return {"ui": ui, "result": (frames_out, audio_out, video_latent, audio_latent, video_obj)}
