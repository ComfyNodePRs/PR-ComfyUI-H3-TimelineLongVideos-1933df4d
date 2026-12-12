"""Timeline UI node: a canvas node whose body IS the timeline panel.

It is also the visual hub of the graph (the green cross in the design mock):
each column's latent connects into one of its seg_N inputs (pass-through, no
compute), and its output feeds the assembler. The seg inputs are an Autogrow
group: only one slot shows at rest, and connecting the next segment always
reveals exactly one more - the group never runs out until 24.
"""
from comfy_api.latest import io

MAX_TIMELINE_SEGMENTS = 24


class H3StudioTimeline(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="H3StudioTimeline",
            display_name="H3 Timeline · Timeline Hub",
            category="H3 Timeline Studio",
            description="长片汇合枢纽：每列 latent 接进 seg_N（纯连线不计算），节点主体是时间轴，输出透传给汇总拼接。段口自动增长：永远比已接的多一个。",
            inputs=[
                io.Autogrow.Input("segs", optional=True,
                    template=io.Autogrow.TemplatePrefix(
                        input=io.Latent.Input("seg", tooltip="本段的 latent 输出"),
                        prefix="seg_", min=0, max=MAX_TIMELINE_SEGMENTS)),
                io.Boolean.Input("auto_save", default=True,
                    display_name="生成后保存成片",
                    tooltip="勾选：每轮生成结束后自动汇总解码并保存 mp4。"
                            "不勾选：这次生成完全不走汇总 —— 汇总节点会被直接跳过"
                            "（不进执行队列、不解码、不写任何文件），只生成候选；"
                            "需要出片时点时间轴上的“💾保存成片”，或勾上开关重跑。"),
            ],
            outputs=[io.Latent.Output(display_name="latent (全部段落，接汇总)")],
            is_output_node=True,
        )

    @classmethod
    def execute(cls, segs=None, auto_save=True) -> io.NodeOutput:
        # pass the newest connected segment through; this node only exists to
        # render the timeline and to enforce "runs after every column" ordering
        passthrough = None
        for v in (segs or {}).values():
            if v is not None:
                passthrough = v
        if isinstance(passthrough, dict):
            passthrough = dict(passthrough)
            passthrough["h3ts_auto_save"] = bool(auto_save)
        return io.NodeOutput(passthrough)
