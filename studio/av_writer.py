"""Minimal PyAV mp4 muxer for (frames, waveform) pairs.

Writes to a .tmp sibling and replaces so the timeline player never sees a
half-written segment file.

时间戳策略
----------
**不显式写 pts**：PyAV 会按编码器输出的顺序自动分配（视频 1 帧 = 1/fps，
音频按实际采样数推进），等价于 CFR。实测（PyAV 18.1）手动给 VideoFrame
写 pts + time_base 与 PyAV 内部计数冲突，多段流式写入时 movenc 会报
`pts (0) < dts (23552)` / EINVAL 而中断，所以这里交给 PyAV。

段边界的时间问题不在编码器，而在拼接：每段预览的 AAC 比画面长 1024 采样
（32ms priming），见 routes._quick_concat —— 那里按视频帧数逐段裁剪后再拼，
帧数与音画时长才严格对齐。
"""
import os

import av
import torch
from fractions import Fraction


def _rate(fps: float) -> Fraction:
    return Fraction(round(float(fps) * 1000), 1000)


def _add_video_stream(container, images, fps: float, crf) -> "av.VideoStream":
    stream = container.add_stream("h264", rate=_rate(fps))
    stream.width = int(images.shape[-2])
    stream.height = int(images.shape[-3])
    stream.pix_fmt = "yuv420p"
    stream.options = {"crf": str(crf)}
    return stream


def _add_audio_stream(container, sample_rate: int) -> "av.AudioStream":
    astream = container.add_stream("aac", rate=int(sample_rate))
    # 一律立体声：波形单声道时下面会 repeat 成双声道，声明与数据必须一致，
    # 否则编码器 layout 不匹配（旧代码单声道时预览会静音）
    astream.layout = "stereo"
    return astream


def _encode_video(stream, container, images, start_index: int = 0) -> int:
    """逐帧编码；返回下一帧的帧序号。"""
    idx = int(start_index)
    for frame in images:
        arr = torch.clamp(frame[..., :3] * 255, 0, 255).to(torch.uint8).cpu().numpy()
        vf = av.VideoFrame.from_ndarray(arr, format="rgb24")
        for packet in stream.encode(vf):
            container.mux(packet)
        idx += 1
    return idx


def _encode_audio(stream, container, waveform, sample_rate: int, start_sample: int = 0) -> int:
    """按 1 秒一块喂入；返回下一块的起始采样点。"""
    wav = waveform.detach().cpu().to(torch.float32)
    if wav.shape[0] == 1:
        wav = wav.repeat(2, 1)
    sr = int(sample_rate)
    pos = int(start_sample)
    for start in range(0, wav.shape[1], sr):
        block = wav[:, start:start + sr]
        if block.shape[1] == 0:
            break
        af = av.AudioFrame.from_ndarray(block.contiguous().numpy(),
                                        format="fltp", layout="stereo")
        af.sample_rate = sr
        pos += int(block.shape[1])
        for packet in stream.encode(af):
            container.mux(packet)
    return pos


def save_mp4(path: str, images: torch.Tensor, fps: float,
             waveform: torch.Tensor = None, sample_rate: int = None,
             metadata: dict = None) -> None:
    """images: [F,H,W,3] float 0..1; waveform: [C,N] float."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    # use_metadata_tags：movenc 默认只写白名单键（title 等），prompt/workflow
    # 这类任意键必须开这个 flag 才会写进 mdta atom（实测 PyAV 18）。
    # faststart：moov 挪到文件头，浏览器预览起播/seek 不用等文件尾部
    container = av.open(tmp, mode="w", format="mp4",
                        options={"movflags": "use_metadata_tags+faststart"})
    # 元数据必须在首次 mux（写 header）前塞进 container.metadata
    for k, v in (metadata or {}).items():
        try:
            container.metadata[k] = str(v)
        except Exception:
            pass
    stream = _add_video_stream(container, images, fps, 18)
    astream = _add_audio_stream(container, sample_rate) if (waveform is not None and sample_rate) else None

    _encode_video(stream, container, images)
    for packet in stream.encode():
        container.mux(packet)

    if astream is not None:
        _encode_audio(astream, container, waveform, sample_rate)
        for packet in astream.encode():
            container.mux(packet)

    container.close()
    try:
        os.replace(tmp, path)
    except OSError:
        os.remove(path)
        os.replace(tmp, path)


class StreamingMp4Writer:
    """Encodes segments into one mp4 as they arrive; peak memory = one segment."""

    def __init__(self, path: str, fps: float, sample_rate: int = None, crf: int = 18, metadata: dict = None):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.path = path
        self.tmp = path + ".tmp"
        self.fps = fps
        # use_metadata_tags：prompt/workflow 这类任意键必须开这个 flag 才会
        # 写进 mp4 的 mdta atom（movenc 默认只写 title 等白名单键）。
        # faststart：moov 前置，成片拖进浏览器/前端还原工作流时秒开
        self.container = av.open(self.tmp, mode="w", format="mp4",
                                 options={"movflags": "use_metadata_tags+faststart"})
        # mp4 容器元数据（prompt / workflow 等，VHS VideoCombine 同款字段）：
        # ComfyUI 前端靠它们把拖进来的视频还原成完整工作流。
        # 必须在首次 mux 前逐键塞进 container.metadata（写 header 时生效）。
        for k, v in (metadata or {}).items():
            try:
                self.container.metadata[k] = str(v)
            except Exception:
                pass
        self.vstream = None
        self.astream = None
        self.crf = str(int(crf))
        self._vframes = 0     # 已写入视频帧数（= 下一帧 pts）
        self._asamples = 0    # 已写入音频采样点数（= 下一块 pts 起点）
        # pyav writes the mp4 header on the FIRST mux; streams added after
        # that have no time_base and muxing them fails. The audio stream must
        # therefore exist before the first video packet is muxed.
        if sample_rate:
            self.astream = _add_audio_stream(self.container, sample_rate)

    def _video_stream(self, images):
        if self.vstream is None:
            self.vstream = _add_video_stream(self.container, images, self.fps, self.crf)
        return self.vstream

    def add_video(self, images: torch.Tensor) -> None:
        """images: [F,H,W,3] float 0..1."""
        stream = self._video_stream(images)
        self._vframes = _encode_video(stream, self.container, images, self._vframes)

    def add_audio(self, waveform: torch.Tensor, sample_rate: int) -> None:
        """waveform: [C,N] float."""
        if self.astream is None:
            raise RuntimeError("StreamingMp4Writer needs sample_rate in __init__ "
                               "(audio stream must exist before the first mux)")
        self._asamples = _encode_audio(self.astream, self.container, waveform,
                                       sample_rate, self._asamples)

    def close(self) -> str:
        """收尾写尾包并落盘。用户中断（InterruptProcessingException）或残片
        已被清理时静默放弃——取消流程不应该再抛文件错误。"""
        import comfy.model_management
        try:
            if self.vstream is not None:
                for packet in self.vstream.encode():
                    self.container.mux(packet)
            if self.astream is not None:
                for packet in self.astream.encode():
                    self.container.mux(packet)
            self.container.close()
            os.replace(self.tmp, self.path)
            return self.path
        except (comfy.model_management.InterruptProcessingException, FileNotFoundError, KeyboardInterrupt):
            # 中断场景：tmp 可能从未生成或已被清走。清理残片，安静退出。
            self.container = None
            for p in (self.tmp, self.path):
                try:
                    if os.path.exists(p):
                        os.remove(p)
                except OSError:
                    pass
            raise
