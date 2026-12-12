"""Shared H3 audio decode helper.

Core's audio VAE decode returns a raw [B, N, C] tensor (see
comfy_extras/nodes_audio.py vae_decode_audio); older builds returned an
{"waveform", "sample_rate"} dict. Handle both. Loudness normalization is
intentionally NOT applied here: normalizing each segment independently would
create loudness jumps at segment joins, which is exactly what the timeline
continuity tries to avoid.
"""
import torch


def decode_audio(audio_vae, audio_latent) -> dict:
    decoded = audio_vae.decode(audio_latent)
    if isinstance(decoded, dict):
        wav = decoded["waveform"]
        sr = int(decoded.get("sample_rate", 32000))
    else:
        wav = decoded.movedim(-1, 1) if decoded.ndim == 3 else decoded
        sr = int(getattr(audio_vae, "audio_sample_rate_output",
                         getattr(audio_vae, "audio_sample_rate", 32000)))
    return {"waveform": wav, "sample_rate": sr}


def fit_audio(wav, want: int, tag: str = ""):
    """把整段波形的时间轴精确映射到视频时长(样本数 want)。

    模型解码出的音频内容时长与视频帧数不成精确比例(固有偏差),
    之前用"截尾/补零"对齐:段首正确、段内按固有时速逐渐漂移(音频
    越到后面越落后)、段尾突变归零。整段线性重采样后段内任意时刻
    都按比例对齐;偏差比例通常在 1% 以内,音高变化不可感知。
    """
    import torch
    n = wav.shape[-1]
    if n == want or n <= 0 or want <= 0:
        return wav
    ratio = n / want
    if abs(ratio - 1.0) > 0.05:
        # 超过 5% 的偏差说明模型输出异常,重采样会明显变速变调——
        # 退回旧行为(截/补)并打出警告,便于排查
        print(f"[H3 Timeline Studio] {tag}音频时长偏差 {ratio:.3f}x(>5%),"
              "跳过重采样,按旧方式截/补")
        if n > want:
            return wav[..., :want]
        import torch.nn.functional as F
        return F.pad(wav, (0, want - n))
    orig_shape = tuple(wav.shape)
    out = torch.nn.functional.interpolate(
        wav.reshape(1, -1, n), size=want, mode="linear", align_corners=False)
    return out.reshape(*orig_shape[:-1], want)


def edge_fade(wav, sr: int, fade_in_ms: float = 0.0, fade_out_ms: float = 0.0):
    """段首/段尾极短淡入淡出（仅用于文件最外层，不要用于接缝）。

    注意：**接缝不要用它**。把段尾淡出到 0、段首从 0 淡入，会在接缝处留下
    一个几毫秒的幅度凹口——听感就是"哒"的一下（像顿了一下）。接缝请用
    SeamJoiner（等功率交叉淡化，无凹口）。"""
    import torch
    n = wav.shape[-1]
    if n <= 1:
        return wav
    out = wav
    fi = min(int(round(sr * fade_in_ms / 1000.0)), n // 2)
    fo = min(int(round(sr * fade_out_ms / 1000.0)), n // 2)
    if fi > 0:
        ramp = torch.linspace(0.0, 1.0, fi, dtype=out.dtype, device=out.device)
        out = out.clone()
        out[..., :fi] = out[..., :fi] * ramp
    if fo > 0:
        ramp = torch.linspace(1.0, 0.0, fo, dtype=out.dtype, device=out.device)
        if out is wav:
            out = out.clone()
        out[..., -fo:] = out[..., -fo:] * ramp
    return out


class SeamJoiner:
    """分段波形 → 连续波形的接缝拼接器（等功率微交叉淡化）。

    为什么不用"段尾淡出 + 段首淡入"：
      旧做法把段尾 4ms 淡到 0、下一段再从 0 淡入，接缝处 8ms 幅度基本为零，
      等于在连续的声音里挖了一个小坑。耳朵听到的是"哒"/"顿一下"，而且
      在音乐、环境声里特别明显。

    这里改成标准 DJ 做法：每段先扣住最后 n 个采样（pending），下一段到来
    时用 pending 和它的开头做 n 毫秒等功率（cos/sin）交叉淡化。接缝处
    幅度连续、没有凹口、也没有相位跳变的"咔"。

    代价：每个接缝丢 n 个采样（默认 2ms）。5 段累计约 8ms，相对 24fps 的
    一帧(41.7ms)可以忽略，画面与声音不会感到不同步。
    """

    def __init__(self, sample_rate: int, fade_ms: float = 2.0):
        import math
        import torch
        self.n = max(2, int(round(float(sample_rate) * float(fade_ms) / 1000.0)))
        t = torch.linspace(0.0, math.pi / 2.0, self.n, dtype=torch.float32)
        self.g_out = torch.cos(t)  # 1 -> 0
        self.g_in = torch.sin(t)   # 0 -> 1
        self.pending = None

    def push(self, wav):
        """喂入一段波形，返回可立即写出的部分（首段会少最后 n 个采样）。"""
        import torch
        n = self.n
        if wav.shape[-1] <= 2 * n:
            # 段太短（异常情况）：不做交叉，直接衔接，避免切没
            if self.pending is None:
                self.pending = wav
                return None
            out = torch.cat([self.pending, wav], dim=-1)
            self.pending = None
            return out
        if self.pending is None:
            self.pending = wav[..., -n:]
            return wav[..., :-n]
        head = wav[..., :n]
        g_out = self.g_out.to(wav.dtype).to(wav.device)
        g_in = self.g_in.to(wav.dtype).to(wav.device)
        mix = self.pending * g_out + head * g_in
        out = torch.cat([mix, wav[..., n:-n]], dim=-1)
        self.pending = wav[..., -n:]
        return out

    def flush(self):
        """收尾：吐出最后扣住的那 n 个采样。"""
        p = self.pending
        self.pending = None
        return p


def trim_edge_ramps(wav, sr: int, max_ms: float = 40.0, rel: float = 0.35):
    """裁掉段首/段尾的淡入淡出斜坡（模型把每段当"完整片段"生成，自带渐变）。

    实测：每段开头约 10~15ms、结尾约 10~15ms 是逐渐起落的声音。硬拼时
    前段正在淡出、后段正在淡入，接缝处电平掉 −25~−45dB，听感就是"哒"
    的一下（像顿了一下）。

    这里把"低于稳态电平 35% 的首尾 5ms 窗"裁掉（最多各 40ms），后面
    fit_audio 会把长度重新拉回 want —— 偏差 <1%，听不出变速。裁完段首
    段尾都是稳态电平，接缝才是真正的"平接"。
    """
    import torch
    n = wav.shape[-1]
    w = max(1, int(round(sr * 0.005)))
    m = n // w
    if m < 8:
        return wav
    amp = wav.abs().mean(dim=0) if wav.dim() > 1 else wav.abs()
    env = amp[: m * w].reshape(m, w).mean(dim=1)
    steady = float(torch.median(env[m // 4 : max(m // 4 + 1, m * 3 // 4)]))
    if steady <= 1e-6:
        return wav  # 整段几乎无声（纯静音段），不动
    thr = steady * float(rel)
    lim = max(1, int(round(max_ms / 5.0)))
    lim = min(lim, m // 2)
    head = 0
    while head < lim and float(env[head]) < thr:
        head += 1
    tail = 0
    while tail < lim and float(env[m - 1 - tail]) < thr:
        tail += 1
    cut_h, cut_t = head * w, tail * w
    if cut_h + cut_t <= 0 or cut_h + cut_t >= n // 2:
        return wav
    return wav[..., cut_h : n - cut_t]


def shift_audio(wav, sr: int, offset_ms: int, tag: str = ""):
    """按毫秒整体平移音频时间轴。

    正值 = 音频延后(当前音频领先画面时用);负值 = 音频提前
    (音频落后画面时用,如 -1000 = 音频提前 1 秒)。用于补偿模型
    生成内容本身的音画偏移——机器层面的拼接/换算已经精确对齐,
    内容级偏移只能手动校准。"""
    import torch.nn.functional as F
    n = wav.shape[-1]
    shift = int(round(sr * offset_ms / 1000))
    if shift == 0 or n <= 0:
        return wav
    if abs(shift) >= n:
        print(f"[H3 Timeline Studio] {tag}音频偏移 {offset_ms}ms 超过段长，已忽略")
        return wav
    if shift > 0:
        out = F.pad(wav, (shift, 0))[..., :n]
    else:
        out = F.pad(wav[..., -shift:], (0, shift))
    return out
