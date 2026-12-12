# H3 长视频时间轴

[English](README.md) · **简体中文**

让 MiniMax H3 拍出一个长镜头：把一条片子拆成首尾相接的若干段，每一段都延续上一段的运动，
最后拼成一条声画完整、接缝不出错的 MP4。

![H3 时间轴枢纽面板](https://raw.githubusercontent.com/SamLiu1000/ComfyUI-H3-TimelineLongVideos/main/assets/timeline-hub-zh.png)

## 节点

五个节点都在 **`H3 Timeline Studio`** 分类下。

- **模型总对接** — `MODEL` / `CLIP` / `VAE` / 音频 `VAE` 接一次，分发给所有段。
- **分段（上下文 KSampler）** — 一个节点就是一段。接上上一段的 `latent` 即自动续接，
  输出 latent、视频帧、音频、video。
- **时间轴枢纽** — 见上图的面板：跑生成、挑候选、单段重做、一键出片。
- **汇总拼接 & 保存视频** — 按段解码各自选中的候选、拼接，写出 `output/h3_studio/final_*.mp4`。
- **媒体导入** — 可选。把图片 / 视频 / 音频路径变成 9+3+3 个参考素材槽。

## `context_frames`

续接段会把上一段尾部当作硬上下文钉住。`context_frames` 就是钉住多少帧：
**39（默认，1.6 秒）· 90 · 141 · 192 · 243**，填其他值会按 39 处理。
数值越大，动作越稳，但接缝处重复的内容也越多。

输出固定 24fps，时长会自动吸附到模型的合法栅格（首段 `17k+5` 帧，续接段 `39+51j`）。
续接段的 `seconds` 指的是**新增内容**的时长，钉住的上下文另算在上面。

## 安装

```bash
comfy node install h3-timeline-long-videos     # 或在 ComfyUI Manager 里搜索
```

手动：克隆到 `ComfyUI/custom_nodes/` 后重启。要求 ComfyUI ≥ 0.30.0（带 MiniMax H3 支持）、
`av`、`imageio-ffmpeg`。

本项目未附带开源许可证，代码按"现状"提供，仅供个人使用，未授权再分发或商用；
需要授权请联系 `SamLiu1000`。
