"""接缝平滑：识别并丢弃续接段开头那帧"重复帧"。

硬边界掩码续接（上一段尾部 39 帧钉进本段开头）时，模型常常在接缝后的
第一帧输出一张与上下文末帧几乎相同的画面（重新锚定），成片里就表现为
每次接缝"顿一下"——时间轴预览和汇总成片都会有这个特征。

判据必须同时满足两条，否则会误伤：
  1. 本帧 ≈ 钉住区末帧（几乎静止）
  2. 本帧 ≠ 下一帧（后面马上又有运动）
只有 1 不满足 2 说明是真正的静止镜头，丢帧会造成轻微变速，不能动。
"""
import torch

# 平均绝对差（像素域 0..1）。解码噪声通常在 1e-3 以下，真实运动 ≥ 1e-2
DUP_TOL = 0.0025
MOVE_TOL = 0.004


def _mean_abs_diff(a, b) -> float:
    # 1/4 降采样足够判定，又快（长段也只算 1~2 帧）
    a = a[..., ::4, ::4, :3].float()
    b = b[..., ::4, ::4, :3].float()
    return float((a - b).abs().mean())


def trim_duplicate_seam_frame(images, ctx: int, tag: str = "") -> int:
    """检查接缝首帧是否为重复帧，返回应额外丢弃的帧数（0 或 1）。

    images: 【未去头】的解码帧 [F,H,W,C]，ctx: 钉住的上下文帧数。
    调用方随后用 ctx + 返回值 作为切片起点。
    """
    if ctx <= 0 or images is None or images.shape[0] < ctx + 3:
        return 0
    d_dup = _mean_abs_diff(images[ctx - 1], images[ctx])
    d_move = _mean_abs_diff(images[ctx], images[ctx + 1])
    drop = d_dup <= DUP_TOL and d_move > max(MOVE_TOL, d_dup * 1.6)
    # 始终打印实测帧差：接缝到底是不是"重复帧停顿"，看这行数字就能判断
    print(f"[H3 Timeline Studio] {tag}接缝帧差 前{d_dup:.4f} / 后{d_move:.4f}"
          + ("→ 重复帧已丢弃" if drop else "→ 正常"))
    return 1 if drop else 0
