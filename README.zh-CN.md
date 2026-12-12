


https://github.com/user-attachments/assets/e4405781-df52-4022-afce-db7b17e4b80d

https://github.com/user-attachments/assets/6ba5f2c0-c336-4e65-83b9-cefad115f66b

https://github.com/user-attachments/assets/701ba2ce-a7d3-4e00-bae3-f4acddc09fbf

https://github.com/user-attachments/assets/8fc0c568-a07e-4b3f-9312-6f0a4805a253

# H3 长视频时间轴

[English](README.md) · **简体中文**

让 MiniMax H3 拍出一个长镜头：把一条片子拆成首尾相接的若干段，每一段都延续上一段的运动，
最后拼成一条声画完整、接缝不出错的 MP4。

<img width="2645" height="1857" alt="main" src="https://github.com/user-attachments/assets/600abec8-19e1-419d-a183-e293370ea349" />

![H3 时间轴枢纽面板](https://raw.githubusercontent.com/SamLiu1000/ComfyUI-H3-TimelineLongVideos/main/assets/timeline-hub-zh.png)

## `context_frames`

续接段会把上一段尾部当作硬上下文钉住。`context_frames` 就是钉住多少帧：
**39（默认，1.6 秒）· 90 · 141 · 192 · 243**，填其他值会按 39 处理。
数值越大，动作越稳，但接缝处重复的内容也越多。

输出固定 24fps，时长会自动吸附到模型的合法栅格（首段 `17k+5` 帧，续接段 `39+51j`）。
续接段的 `seconds` 指的是**新增内容**的时长，钉住的上下文另算在上面。

本项目未附带开源许可证，代码按"现状"提供，仅供个人使用，未授权再分发或商用；
需要授权请联系 `SamLiu1000`。
