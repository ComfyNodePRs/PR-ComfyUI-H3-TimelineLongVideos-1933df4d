"""Structured media import node.

One node manages all reference media for a segment: images / videos / audios,
each section a list of paths (one per line). Paths may be absolute or relative
to the ComfyUI input directory. The primary output is a structured
H3_STUDIO_MEDIA dict consumed directly by the segment sampler; plain IMAGE /
AUDIO outputs are provided for wiring to other nodes.
"""
import os

import av
import numpy as np
import torch
from PIL import Image

import folder_paths
from comfy_api.latest import io

Media = io.Custom("H3_STUDIO_MEDIA")


def _resolve_path(line: str) -> str:
    p = line.strip().strip('"').strip("'")
    if not p or p.startswith("#"):
        return ""
    if os.path.isabs(p) and os.path.exists(p):
        return p
    annotated = folder_paths.get_annotated_filepath(p)
    if os.path.exists(annotated):
        return annotated
    raise FileNotFoundError(f"找不到媒体文件：{p}（相对路径相对 ComfyUI 的 input 目录）")


def _lines(text: str) -> list:
    out = []
    for x in (text or "").splitlines():
        p = _resolve_path(x)
        if p:
            out.append(p)
    return out


def _load_image(path: str) -> torch.Tensor:
    # PIL direct read (PyAV pipeline was tried but made the web UI laggy)
    from PIL import ImageOps
    img = Image.open(path)
    img = ImageOps.exif_transpose(img)
    if img.mode in ("I;16", "I;16L", "I;16B", "I"):
        # 16-bit depth: scale by the 16-bit full range (255/65535), matching
        # what the core/PyAV pipeline does - NOT peak normalization, which
        # would shift brightness. Verified against core LoadImage pixel-wise.
        arr16 = np.array(img).astype(np.float32)
        img = Image.fromarray(np.clip(arr16 * (255.0 / 65535.0), 0, 255).astype(np.uint8))
    img = img.convert("RGB")
    arr = np.array(img).astype(np.float32) / 255.0
    # batched [1,H,W,3] per ComfyUI IMAGE convention; downstream shape math
    # (h=shape[1], w=shape[2]) and _resize both assume the batch dim exists
    return torch.from_numpy(arr).unsqueeze(0)


def _decode_audio_track(path: str):
    """Decode the first audio track; returns ({'waveform','sample_rate'} | None)."""
    container = av.open(path)
    try:
        streams = container.streams.audio
        if not streams:
            return None
        stream = streams[0]
        resampler = av.AudioResampler(format="fltp", layout="stereo", rate=stream.rate)
        chunks = []
        for packet in container.demux(stream):
            for frame in packet.decode():
                for res in resampler.resample(frame):
                    chunks.append(res.to_ndarray())
        if not chunks:
            return None
        wav = np.concatenate(chunks, axis=1).astype(np.float32)  # [C, N]
        return {"waveform": torch.from_numpy(wav).unsqueeze(0), "sample_rate": int(stream.rate)}
    finally:
        container.close()


def _load_video(path: str):
    container = av.open(path)
    frames = []
    try:
        vstream = container.streams.video[0]
        for packet in container.demux(vstream):
            for frame in packet.decode():
                frames.append(frame.to_ndarray(format="rgb24"))
    finally:
        container.close()
    if not frames:
        raise ValueError(f"视频里没有可解码的帧：{path}")
    vid = torch.from_numpy(np.stack(frames)).to(torch.float32) / 255.0  # [N,H,W,3]
    audio = _decode_audio_track(path)
    return vid, audio


class H3StudioMediaImport:
    """图 / 视频 / 音频 结构化媒体导入：一个节点管理一段的全部参考素材。"""

    CATEGORY = "H3 Timeline Studio"
    FUNCTION = "execute"
    # per-slot outputs, positionally matched to the thumbnails:
    # 图片1..9, 视频1..3 (frames), 视频音轨1..3 (soundtrack of 视频N),
    # 音频1..3. Unused slots emit small placeholders.
    RETURN_TYPES = (("IMAGE",) * 9 + ("IMAGE",) * 3 + ("AUDIO",) * 3 + ("AUDIO",) * 3)
    RETURN_NAMES = (tuple(f"图片{i}" for i in range(1, 10))
                    + tuple(f"视频{i}" for i in range(1, 4))
                    + tuple(f"视频音轨{i}" for i in range(1, 4))
                    + tuple(f"音频{i}" for i in range(1, 4)))
    OUTPUT_NODE = True

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image_paths": ("STRING", {"multiline": True, "default": "",
                                           "tooltip": "图片路径，一行一个（绝对路径或 input 目录相对路径）"}),
                "video_paths": ("STRING", {"multiline": True, "default": "",
                                           "tooltip": "视频路径，一行一个。带音轨的视频会作为 <Video k> + <Audio j> 引用"}),
                "audio_paths": ("STRING", {"multiline": True, "default": "",
                                           "tooltip": "音频路径，一行一个，作为独立 <Audio j> 引用"}),
            },
        }

    def execute(self, image_paths, video_paths, audio_paths):
        images = [_load_image(p) for p in _lines(image_paths)]
        videos, audios = [], []
        for p in _lines(video_paths):
            vid, track = _load_video(p)
            videos.append({"frames": vid, "audio": track})
        for p in _lines(audio_paths):
            audios.append(_load_audio_file(p))

        # slot limits: outputs correspond 1:1 to these fixed slots
        if len(images) > 9:
            raise ValueError(f"图片最多 9 张（当前 {len(images)}）")
        if len(videos) > 3:
            raise ValueError(f"视频最多 3 个（当前 {len(videos)}）")
        if len(audios) > 3:
            raise ValueError(f"音频最多 3 个（当前 {len(audios)}）")

        media = {"images": images, "videos": videos, "audios": audios}
        empty_img = torch.zeros(1, 8, 8, 3)
        empty_audio = {"waveform": torch.zeros(1, 2, 1), "sample_rate": 32000}
        per_slot = ([images[i] if i < len(images) else empty_img for i in range(9)]
                    + [videos[i]["frames"] if i < len(videos) else empty_img for i in range(3)]
                    + [videos[i]["audio"] if i < len(videos) and videos[i]["audio"] is not None
                       else empty_audio for i in range(3)]
                    + [audios[i] if i < len(audios) else empty_audio for i in range(3)])
        ui = {"h3_studio_media": [{
            "images": len(images), "videos": len(videos), "audios": len(audios),
        }]}
        return {"ui": ui, "result": tuple(per_slot)}


def _load_audio_file(path: str):
    result = _decode_audio_track(path)
    if result is None:
        raise ValueError(f"音频文件里没有音轨：{path}")
    return result
