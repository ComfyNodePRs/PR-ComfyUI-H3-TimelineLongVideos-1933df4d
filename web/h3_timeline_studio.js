/**
 * H3 Timeline Long Videos - designed module nodes.
 *
 * The segment node (H3StudioContextKSampler) renders like the design mock:
 * colored media-slot bands (图片×9 / 视频×3 / 音频×3) beside grouped input
 * sockets, a tall prompt editor, the sampler block, an inline video preview,
 * and a result/progress footer. The timeline and assembler complete the flow.
 */
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const H3TS_VERSION = "v9i-20261212-1430";
console.log("%c[H3 Timeline Long Videos] " + H3TS_VERSION + " 已加载", "color:#3fa65c;font-weight:bold");
window.__H3TS_VERSION = H3TS_VERSION;

const CSS_ID = "h3-timeline-studio-css";
const TIMELINE_NODE = "H3StudioTimeline";
const SAMPLER_NODE = "H3StudioContextKSampler";
const OUTPUT_SUBFOLDER = "h3_studio";

/* ============================ i18n (zh/en) ============================ */
// ComfyUI.Locale = zh(默认,节点后端自带中文) 原样显示;en 时把
// display_name / description / tooltip 按 EN 字典替换。key = 中文原文,
// 查不到的 key 原样回退(不会出现空白/乱码,杜绝遗漏翻译变空白)。
let __h3tsLocale = null;
function getComfyLocale() {
  if (__h3tsLocale) return __h3tsLocale;
  try {
    const v = app.ui?.settings?.getSettingValue?.("Comfy.Locale");
    if (v) __h3tsLocale = String(v).toLowerCase().startsWith("zh") ? "zh" : "en";
  } catch (e) {}
  if (!__h3tsLocale) {
    try {
      const st = JSON.parse(localStorage.getItem("Comfy.Settings") || "{}");
      const v = st["Comfy.Locale"];
      if (v) __h3tsLocale = String(v).toLowerCase().startsWith("zh") ? "zh" : "en";
    } catch (e) {}
  }
  if (!__h3tsLocale) {
    __h3tsLocale = (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  return __h3tsLocale;
}
function T(s) {
  if (getComfyLocale() !== "en") return s;
  return EN[s] || s;
}

// 带占位符的翻译：key 用 {0}{1}… 占位，中文原样替换、英文走字典
function TF(key, ...args) {
  const s = T(key);
  return s.replace(/\{(\d+)\}/g, (m, i) => args[Number(i)] ?? m);
}

const EN = {
  // 5 个节点的 display_name 已是英文（见 __init__.py / studio/*.py），
  // 字典里不再有名字条目，只翻译 socket 名、tooltip 和界面文案
  "生成后保存成片": "Auto-save after generation",
  "latent (全部段落，接汇总)": "latent (all segments → assembler)",
  "model (直通)": "model (passthrough)",
  "clip (直通)": "clip (passthrough)",
  "vae (直通)": "vae (passthrough)",
  "audio_vae (直通)": "audio_vae (passthrough)",
  "latent (供下一段)": "latent (for next segment)",
  "视频帧": "Video frames",
  "音频": "Audio",
  "video (音画合一)": "video (AV combined)",
  // 媒体导入 / 时间轴 / 汇总拼接已直接改成英文 display_name（见 __init__.py 与
  // studio/timeline_node.py），字典不再需要这几条名字
  "长视频分段采样：接上 context_latent 即自动续接（上一段尾部 39 帧硬保留，输出自动去头+音频对齐）。参考媒体用 <Picture i>/<Video k>/<Audio j> 在提示词中引用。":
    "Long-video segmented sampling: connect context_latent to auto-continue (the previous segment's last 39 frames are hard-pinned; output is auto-trimmed with audio aligned). Reference media via <Picture i>/<Video k>/<Audio j> tags in the prompt.",
  "长片汇合枢纽：每列 latent 接进 seg_N（纯连线不计算），节点主体是时间轴，输出透传给汇总拼接。段口自动增长：永远比已接的多一个。":
    "Long-film junction hub: each column's latent connects into seg_N (pure wiring, no compute); the node body is the timeline and its output feeds the assembler. Segment sockets auto-grow: always one more than connected.",
  "从模型总对接接入，或从上一段的 model 直通输出串联": "Connect from the Model Hub, or chain from the previous segment's model passthrough",
  "从模型总对接接入，或从上一段的 clip 直通输出串联": "Connect from the Model Hub, or chain from the previous segment's clip passthrough",
  "从模型总对接接入，或从上一段的 vae 直通输出串联": "Connect from the Model Hub, or chain from the previous segment's vae passthrough",
  "从模型总对接接入，或从上一段的 audio_vae 直通输出串联": "Connect from the Model Hub, or chain from the previous segment's audio_vae passthrough",
  "本段画面描述。参考媒体用 <Picture 1> / <Video 1> / <Audio 1> 标签引用": "Scene description for this segment. Reference media via <Picture 1>/<Video 1>/<Audio 1> tags",
  "第几段。第 1 段为起点段；接上一段的 latent 输入即为续接段": "Which segment. Segment 1 is the start; wiring the previous segment's latent output makes this a continuation segment",
  "本段总时长（秒），自动吸附到 H3 合法网格": "Duration of this segment in seconds, snapped to the legal H3 grid",
  "仅起点段生效；续接段自动继承上一段的分辨率": "Only applies to the start segment; continuation segments inherit the previous segment's resolution",
  "续接时钉住上一段尾部的帧数，0 关闭。合法档位是 H3 音画网格 39+51j：39/90/141/192/243（39=1.6s，90=3.7s，越大衔接越稳、每段重复内容越多），其他值会被视为 39":
    "Frames pinned from the previous segment's tail during continuation, 0 disables. Legal steps on the H3 AV grid 39+51j: 39/90/141/192/243 (39=1.6s, 90=3.7s; larger = steadier seams, more repeated content); other values are treated as 39",
  "上一段的 latent 输出。接上即自动续接": "Previous segment's latent output. Connecting it enables auto-continuation",
  "本段首帧（I2V）。续接段开头已被钉住，此输入被忽略": "First frame of this segment (I2V). Ignored for continuation segments (their head is already pinned)",
  "本段末帧（fl2va），钉在本段最后一帧": "Last frame of this segment (fl2va), pinned to the segment's final frame",
  "参考图": "Reference image",
  "参考视频帧（24fps，≥5 帧）": "Reference video frames (24fps, ≥5 frames)",
  "对应序号参考视频的音轨": "Audio track matching the reference video index",
  "独立参考音频": "Standalone reference audio",
  "本段的 latent 输出": "This segment's latent output",
  "勾选：每轮生成结束后自动汇总解码并保存 mp4。不勾选：只生成候选，汇总节点瞬间跳过（省去整片解码写盘时间），需要出片时再勾上重跑汇总即可。":
    "When checked, each generation round auto-assembles, decodes and saves the final mp4. When unchecked, only candidates are generated and the assembler skips instantly (saving whole-film decode time); re-check and rerun when you need the film.",
  "图片路径，一行一个（绝对路径或 input 目录相对路径）": "Image paths, one per line (absolute, or relative to the input directory)",
  "视频路径，一行一个。带音轨的视频会作为 <Video k> + <Audio j> 引用": "Video paths, one per line. Videos with audio are referenced as <Video k> + <Audio j>",
  "音频路径，一行一个，作为独立 <Audio j> 引用": "Audio paths, one per line, referenced as standalone <Audio j>",
  "接时间轴节点的输出，只为保证执行顺序在所有段之后": "Output of the timeline node; only to guarantee execution order after all segments",
  "开关：控制本节点是否解码拼接并写出 mp4 成片。关：瞬间跳过（省去整片解码写盘时间）；开：还会尊重时间轴上的“生成后保存成片”开关。":
    "Toggle: whether this node decodes & stitches and writes the final mp4. Off: skips instantly (saves whole-film decode time); On: also respects the timeline's auto-save switch.",
  "视频质量：越小越清晰、文件越大（18 推荐，23 省空间）": "Video quality: lower = clearer but larger files (18 recommended, 23 saves space)",
  "⚡生成": "⚡Generate",
  "💾只保存": "💾Save Only",
  "💾保存成片": "💾Save Final Video",
  "💾保存成片（按当前选择拼接）": "💾Save final video (stitch current selection)",
  "🔁刷新时间轴状态": "🔁Refresh timeline state",
  "⏳ 保存成片：按当前选择拼接（不重新生成）…": "⏳ Saving final video: stitching current selection (no re-generation)…",
  "✓ 成片已保存": "✓ Final video saved",
  "✗ 保存失败：看控制台报错": "✗ Save failed — see the console for errors",
  "已取消保存": "Save cancelled",
  "按各段当前选中的候选直接拼接保存 mp4：略过所有分段采样器，只跑汇总拼接。会把时间轴的“生成后保存成片”和汇总节点的“保存视频”临时打开，跑完自动恢复原值":
    "Stitch the currently selected candidates and save an mp4 right away: skips every segment sampler and only runs the assembler. Temporarily turns on the timeline's auto-save and the assembler's save switch, then restores them.",
  "＋加一段": "＋Add Segment",
  "－减一段": "－Remove Segment",
  "🧹清备选": "🧹Clean Up",
  "确认": "Approve",
  "已验收": "Approved",
  "▶/⏸ 用左侧窗口的播放键连续播放整条时间轴 · 点击/拖动轨道定位画面（暂停）· ↻重做本段 · 确认=通过验收并锁种子":
    "▶/⏸ Use the player on the left to play the whole timeline · click/drag the track to locate (pauses) · ↻ redo this segment · Approve = accept & lock seed",
  // ---- timeline panel & status messages ----
  "删除该媒体": "Delete this media",
  "媒体": "Media",
  "{0} —— 空槽位，点击选择文件，或把文件直接拖到节点上（对应输出接口 {1}）":
    "{0} — empty slot, click to pick a file or drop files onto the node (matches output socket {1})",
  "不支持的文件类型：{0}": "Unsupported file type: {0}",
  "上传失败：{0}": "Upload failed: {0}",
  "{0} 槽位已满（{1}/{2}）": "{0} slots are full ({1}/{2})",
  "图片": "Images", "视频": "Videos", "视频音轨": "Video audio", "音频": "Audio",
  "拖动调整顺序（槽位号 = 输出接口号）": "Drag to reorder (slot number = output socket number)",
  "拖动可调整顺序": "Drag to reorder",
  "画布上没有分段节点": "No segment nodes on the canvas",
  "至少要保留一个分段节点": "At least one segment node must remain",
  "已有生成任务在跑，等结束或取消后再减段": "A generation job is running — finish or cancel it before removing a segment",
  "减一段：移除段 {0} 的 KSampler 节点，并删除该段在磁盘上的全部候选（时间轴视频段同步移除，不可恢复）。继续？":
    "Remove segment: delete segment {0}'s KSampler node and ALL its candidates on disk (its timeline clip goes too, unrecoverable). Continue?",
  "删除段 {0} 数据失败：{1}": "Failed to delete segment {0} data: {1}",
  "段 {0} 的候选已满（{1}/{2}）——请先在时间轴上删除部分备选再生成": "Segment {0}'s candidates are full ({1}/{2}) — delete some alternates on the timeline before generating",
  "找不到 segment_index = {0} 的分段节点": "No segment node with segment_index = {0}",
  "⏸ 上一个任务已停止（清理残留状态）": "⏸ Previous job stopped (cleaning up stale state)",
  "已有生成任务在跑，请先取消或等待完成": "A generation job is running — cancel it or wait for it to finish",
  "删除段 {0} 并重新生成本段？\n（其 latent 与预览会被移除；因后续段的上下文来自本段，之后各段会跟着重跑）":
    "Delete segment {0} and regenerate it?\n(Its latent and preview are removed; later segments continue from this one, so they will be rerun too)",
  "删除失败：{0}": "Delete failed: {0}",
  "画布里还没有分段节点 —— 先放一个 H3 Timeline · Segment (Context KSampler)": "No segment nodes on the canvas — add an H3 Timeline · Segment (Context KSampler) node first",
  "克隆失败（节点无法复制）": "Clone failed (node cannot be copied)",
  "按各段启用开关生成候选：单开一段=连生成其数量个候选；多开=每段 1 个": "Generate candidates per each segment's enable switch: one segment = that many candidates in a row; several = 1 candidate each",
  "只跑汇总拼接写盘：临时 bypass 所有分段采样器，用各段当前选中的候选直接合成成片（不重新生成任何段）":
    "Run only the assembler to write the final file: temporarily bypasses all segment samplers and stitches each segment's selected candidate into the final film (no re-generation)",
  "复制最后一列（复制全部参数并自动接线），追加为下一段": "Duplicate the last column (all params, auto-wired) and append it as the next segment",
  "移除最后一列（段号最大）的 KSampler 节点。该段磁盘上的候选数据保留；要连数据一起清掉，先用本列的候选删除/清备选":
    "Remove the last column's (highest segment) KSampler node. Its candidates stay on disk; to purge data too, delete this column's candidates / use Clean Up first",
  "删除所有段里未选中的候选，以及没有缓存视频的候选（保留各段当前有视频的选中主轨道）":
    "Delete unselected candidates in all segments plus candidates without cached video (keeps each segment's selected main track that has video)",
  "没有可清理的备选": "No alternates to clean up",
  "删除 {0} 个备选？（未选中的 + 没有缓存视频的；\n各段有缓存视频的选中主轨道保留；所有\"确认\"状态会重置为未确认）":
    "Delete {0} alternates? (unselected + ones without cached video;\neach segment's selected main track with video is kept; all Approve states reset)",
  "🧹 已清理 {0}/{1} 个备选，验收状态已重置": "🧹 Cleaned {0}/{1} alternates; approval states reset",
  "段 {0}：{1} 帧 ({2}s)。点击定位到该列节点预览": "Segment {0}: {1} frames ({2}s). Click to jump to that column's node preview",
  "段 {0}：尚未生成（预估 {1}s）。点击在左侧播放窗定位预览。": "Segment {0}: not generated yet (est. {1}s). Click to preview in the left player.",
  "段 {0} 无预览 —— 跑一次汇总拼接可重建": "Segment {0} has no preview — run the assembler once to rebuild it",
  "没有可播放的预览 —— 先生成候选": "No playable preview — generate candidates first",
  "已启用": "Enabled", "已停用": "Disabled",
  "控制本轮队列是否运行这个 KSampler": "Whether this KSampler runs in the current queue round",
  "本轮连生成 {0} 个候选": "{0} candidates in a row this round",
  "确认=标记本段完成并锁定种子；再次点击取消验收并解锁回随机": "Approve = mark this segment done & lock its seed; click again to un-approve and unlock (back to random)",
  "种子已锁定：值不变、可复现。点击解锁": "Seed locked: value stays, reproducible. Click to unlock",
  "种子未锁定：每次生成自动换新。点击锁定当前种子": "Seed unlocked: fresh seed each generation. Click to lock the current seed",
  "种子已锁定（🔒）：解锁后可编辑": "Seed locked (🔒): unlock to edit",
  "输入种子并回车：下一次生成使用它一次，之后恢复自动随机": "Type a seed and press Enter: used once for the next generation, then back to auto-random",
  "本段单独再生成 1 个新候选（种子换新）": "Reroll this segment alone: 1 new candidate (new seed)",
  "从此段起（含）到最后一段，全部依次重做：\n后续段的上下文来自本段，本段换了候选后它们必须跟着重做才有衔接":
    "Redo from this segment (inclusive) to the last, one by one:\nlater segments continue from this one — after its candidate changes they must be redone to keep the seams",
  "上一轮留下的候选": "Candidate left from the previous round",
  "无预览": "No preview",
  "当前主轨道画面": "Current main-track view",
  "切换到候选 {0} 为主轨道画面": "Switch candidate {0} to be the main-track view",
  "切换选中失败": "Failed to switch selection",
  "删除该候选": "Delete this candidate",
  "删除段 {0} 的候选 v{1}？": "Delete segment {0}'s candidate v{1}?",
  "✓ 候选生成完成": "✓ Candidate generation finished",
  "⚙ 正在生成段 {0} 候选（{1}/{2}）…": "⚙ Generating segment {0} candidates ({1}/{2})…",
  "✗ 找不到段 {0} 的分段节点": "✗ No segment node for segment {0}",
  "✗ 段 {0} 候选已满（{1}/{2}）——先删除部分备选再生成": "✗ Segment {0}'s candidates are full ({1}/{2}) — delete some alternates first",
  "磁盘上还没有任何段候选，汇总可能报错。继续？": "No segment candidates on disk yet — the assembler may error. Continue?",
  "✓ 汇总保存完成": "✓ Assemble & save finished",
  "⏳ 只保存：正在汇总拼接（不重新生成）…": "⏳ Save only: assembling (no re-generation)…",
  "段 {0} 之后没有可重做的分段节点": "No segment nodes to redo after segment {0}",
  "段 {0} 的候选已满（{1}/{2}）——请先删除部分备选再重做": "Segment {0}'s candidates are full ({1}/{2}) — delete some alternates before redoing",
  "从段 {0} 起到段 {1} 共 {2} 段将依次重做（各生成 1 个新候选）。\n这些段的确认状态会被清除，已有候选保留可回退。继续？":
    "Redo segments {0} to {1} ({2} segments, each gets 1 new candidate).\nTheir approval states clear; existing candidates are kept as fallback. Continue?",
  "全部段已验收，直接汇总保存…": "All segments approved — assembling & saving directly…",
  "提示词 Prompt": "Prompt",
  "反向提示词 Negative": "Negative",
  "负面提示…": "Negative prompt…",
  "结果{0}": "Result {0}",
  "结果{0} · 待运行": "Result {0} · pending",
  "段 {0}": "Segment {0}",
  "成片预览": "Final preview",
  "⚙ 正在生成段 {0}…": "⚙ Generating segment {0}…",
  "⚙ 生成中…": "⚙ Generating…",
  "✓ 本次执行完成": "✓ Execution finished",
  "✗ 执行出错": "✗ Execution error",
  "⏸ 已中断": "⏸ Interrupted",
  "✗ 生成出错（候选已满会在分段节点上提示）": "✗ Generation error (full candidates are flagged on the segment node)",
  "图片1": "Image 1",
  "图片2": "Image 2",
  "图片3": "Image 3",
  "图片4": "Image 4",
  "图片5": "Image 5",
  "图片6": "Image 6",
  "图片7": "Image 7",
  "图片8": "Image 8",
  "图片9": "Image 9",
  "视频1": "Video 1", "视频音轨1": "Video audio 1", "音频1": "Audio 1",
  "视频2": "Video 2", "视频音轨2": "Video audio 2", "音频2": "Audio 2",
  "视频3": "Video 3", "视频音轨3": "Video audio 3", "音频3": "Audio 3",
  "段{0} · {1}": "Seg {0} · {1}",
  "⚙ 正在生成段 {0}… {1}%": "⚙ Generating segment {0}… {1}%",
  // ---- node schema (backend) ----
  "视频latent": "video latent",
  "音频latent": "audio latent",
  "保存视频": "Save video",
  "不保存": "Don't save",
  "勾选：每轮生成结束后自动汇总解码并保存 mp4。不勾选：只生成候选，汇总节点瞬间跳过（省去整片解码写盘时间），需要出片时再勾上重跑汇总即可。注意：若汇总拼接节点的输出接了下游节点（如 SaveVideo），关闭本开关不会让汇总跳过——它仍会完整执行，避免下游存出黑屏假视频。":
    "When checked, each generation round auto-assembles, decodes and saves the final mp4. When unchecked, only candidates are generated and the assembler skips instantly (saving whole-film decode time); re-check and rerun when you need the film. Note: if the assembler's output is wired to downstream nodes (e.g. SaveVideo), turning this off does NOT skip the assembler — it still runs fully, so downstream never saves a fake black-screen video.",
  "开关：是否写出 mp4 成片文件。关：仍完整解码拼接并把帧/音频/latent 输出给下游节点（保存交给下游节点），只是本节点不写文件；开：写出成片 mp4 并在内嵌预览里播放。省时间的快速跳过请用时间轴上的“生成后保存成片”开关。":
    "Whether this node writes the final mp4 file. Off: still fully decodes/stitches and outputs frames/audio/latents to downstream nodes (saving is left to them); On: writes the final mp4 and plays it in the embedded preview. For a fast skip use the timeline's auto-save switch.",
};


/* 旧标题 → 新标题。改过 display_name 后，老工作流里被显式存下来的 title
 * 仍是旧串（比如历史 EN 字典翻出来的名字），加载时按这张表就地升级。 */
const LEGACY_TITLES = {
  "H3 时间轴 · 模型加载总对接": "H3 Timeline · Model Hub",
  "H3 时间轴 · 分段节点（Context KSampler）": "H3 Timeline · Segment (Context KSampler)",
  "H3 时间轴 · Context KSampler（分段续接）": "H3 Timeline · Segment (Context KSampler)",
  "H3 Timeline Long Videos · 模型加载总对接": "H3 Timeline · Model Hub",
  "H3 Timeline Long Videos · Model Hub": "H3 Timeline · Model Hub",
  "H3 Timeline Long Videos · 分段节点（Context KSampler）": "H3 Timeline · Segment (Context KSampler)",
  "H3 Timeline Long Videos · Segment (Context KSampler)": "H3 Timeline · Segment (Context KSampler)",
  "H3 Timeline Long Videos · Context KSampler (Segmented)": "H3 Timeline · Segment (Context KSampler)",
  "H3 时间轴 · 媒体导入": "H3 Timeline · Media Import",
  "H3 时间轴 · 时间轴": "H3 Timeline · Timeline Hub",
  "H3 时间轴 · 时间轴枢纽": "H3 Timeline · Timeline Hub",
  "H3 Timeline Long Videos · Media Import": "H3 Timeline · Media Import",
  "H3 Timeline Long Videos · 媒体导入": "H3 Timeline · Media Import",
  "H3 Timeline Long Videos · Timeline Hub": "H3 Timeline · Timeline Hub",
  "H3 Timeline Long Videos · 时间轴": "H3 Timeline · Timeline Hub",
  "H3 时间轴 · 汇总拼接 · 保存视频": "H3 Timeline · Assemble & Save Video",
  "H3 Timeline Long Videos · 汇总拼接 · 保存视频": "H3 Timeline · Assemble & Save Video",
  "H3 Timeline Long Videos · Assemble & Save Video": "H3 Timeline · Assemble & Save Video",
};

function migrateLegacyTitle(node) {
  const t = node?.title;
  if (typeof t !== "string") return;
  const next = LEGACY_TITLES[t.trim()];
  if (!next || next === t) return;
  node.title = next;
  app.graph?.setDirtyCanvas(true, false);
}

/* media import node: three banded sections with live thumbnails (top images,
 * middle videos, bottom audios). Click a thumbnail to view/play it in an
 * overlay. Slots correspond positionally to the media output, max 9/3/3.
 * Thumbnails are drag-sortable inside their own section: the list order is
 * what the <Picture i>/<Video k>/<Audio j> tags address, so reordering is the
 * only way to re-target a tag without re-uploading. */
const MEDIA_SECTIONS = [
  { widget: "image_paths", label: T("图片"), max: 9, kind: "image", color: "#93b357", perRow: 3 },
  { widget: "video_paths", label: T("视频"), max: 3, kind: "video", color: "#5b8dd6", perRow: 3 },
  { widget: "audio_paths", label: T("音频"), max: 3, kind: "audio", color: "#c46a6a", perRow: 3 },
];

function countPaths(text) {
  return (text || "").split("\n").filter((l) => l.trim() && !l.trim().startsWith("#")).length;
}

let h3tsOverlay = null;

function mediaOverlayClose() {
  if (h3tsOverlay) {
    h3tsOverlay.remove();
    h3tsOverlay = null;
  }
}

function mediaOverlay(buildContent) {
  mediaOverlayClose();
  const ov = el("div", "h3ts-overlay", document.body);
  ov.onclick = () => mediaOverlayClose();
  const box = el("div", "h3ts-overlay-box", ov);
  box.onclick = (e) => e.stopPropagation();
  buildContent(box);
  h3tsOverlay = ov;
}

function previewURL(path) {
  const norm = (path || "").replace(/\\/g, "/");
  const params = new URLSearchParams({ timestamp: Date.now() });
  if (/^([a-zA-Z]:\/|\/)/.test(norm)) {
    // absolute path → custom preview route (extension-whitelisted)
    params.set("path", path);
    return api.apiURL("/h3_studio/media_preview?" + params.toString());
  }
  // input-relative path → core /view route (battle-tested, supports video Range)
  const parts = norm.split("/");
  const filename = parts.pop();
  params.set("filename", filename);
  params.set("subfolder", parts.join("/"));
  params.set("type", "input");
  return api.apiURL("/view?" + params.toString());
}

function parseMediaLines(text) {
  return (text || "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
}

/* 按"路径行序号"改原始文本：注释行/空行原地保留，只有真正的路径行参与
 * 排序和删除（后端 _resolve_path 同样跳过 # 行）。 */
function pathLineIndexes(text) {
  const out = [];
  (text || "").split("\n").forEach((l, i) => {
    const t = l.trim();
    if (t && !t.startsWith("#")) out.push(i);
  });
  return out;
}

function movePathLine(text, from, to) {
  const raw = (text || "").split("\n");
  const idx = pathLineIndexes(text);
  if (!(from >= 0) || from >= idx.length || !(to >= 0)) return text;
  const target = Math.max(0, Math.min(to, idx.length - 1));
  if (target === from) return text;
  const moved = raw.splice(idx[from], 1)[0];
  // 取出后路径行下标整体前移，重新定位插入点
  const idx2 = pathLineIndexes(raw.join("\n"));
  const at = target < idx2.length ? idx2[target] : raw.length;
  raw.splice(at, 0, moved);
  return raw.join("\n");
}

function removePathLine(text, index) {
  const raw = (text || "").split("\n");
  const idx = pathLineIndexes(text);
  if (index < 0 || index >= idx.length) return text;
  raw.splice(idx[index], 1);
  return raw.join("\n");
}

function makeThumb(path, kind, onClick, onDelete) {
  const t = el("div", "h3ts-thumb");
  if (kind === "image") {
    const img = el("img", "", t);
    img.src = previewURL(path);
    img.loading = "lazy";
  } else if (kind === "video") {
    const v = el("video", "", t);
    v.src = previewURL(path);
    v.muted = true;
    v.preload = "metadata";
    v.onmouseenter = () => v.play().catch(() => {});
    v.onmouseleave = () => { v.pause(); v.currentTime = 0; };
  } else {
    t.classList.add("h3ts-thumb-audio");
    const label = el("span", "", t);
    label.textContent = "♪ " + (path.split(/[\\/]/).pop() || "audio");
  }
  if (onDelete) {
    const del = el("button", "h3ts-thumb-del", t);
    del.textContent = "×";
    del.title = T("删除该媒体");
    del.draggable = false;
    del.onclick = (e) => { e.stopPropagation(); onDelete(); };
    // 从"×"上按下去时临时关掉缩略图的拖拽排序，免得想删却把卡片拖起来
    del.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      t.draggable = false;
    });
    const restoreDrag = () => {
      if (t.dataset.slotIndex !== undefined) t.draggable = true;
    };
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) {
      del.addEventListener(ev, restoreDrag);
    }
  }
  t.title = path;
  t.onclick = (e) => {
    e.stopPropagation();
    onClick();
  };
  return t;
}

function designMediaImportNode(node) {
  ensureCss();
  node.color = "#22303c";
  node.bgcolor = "#1b242e";
  node.size = [460, 880];
  node.min_size = [380, 700];

  const root = el("div", "h3ts-media-root");
  const mediaWidget = node.addDOMWidget("media_thumbs", T("媒体"), root, { serialize: false });
  // fixed graph-unit height: without computeSize the frontend treats this as
  // a flexible widget and redistributes it on every layout pass (the same
  // zoom/layout drift fixed on the segment node)
  const MEDIA_DOM_H = 780;
  mediaWidget.computeSize = () => [node.size[0], MEDIA_DOM_H];
  root.style.height = MEDIA_DOM_H + "px";
  root.style.overflow = "hidden";

  // the path widgets are data carriers only — drag&drop and the slot file
  // pickers write into them. Hide them from the UI entirely (values still
  // serialize with the workflow).
  for (const s of MEDIA_SECTIONS) {
    const w = node.widgets?.find((x) => x.name === s.widget);
    if (w) {
      w.draw = function () {};
      w.computeSize = () => [node.size[0], -4];
    }
  }

  // paint the whole body dark on the canvas layer (under the DOM widget) so
  // light-theme defaults can never show through as a white background
  const origDraw = node.onDrawBackground;
  node.onDrawBackground = function (ctx) {
    if (origDraw) origDraw.apply(this, arguments);
    ctx.save();
    ctx.fillStyle = "#1b242e";
    ctx.beginPath();
    ctx.roundRect(0, 0, this.size[0], this.size[1], 6);
    ctx.fill();
    ctx.restore();
  };

  // kind → 承载路径行的隐藏 widget 名（数据源；顺序即槽位顺序）
  const s2w = { image: "image_paths", video: "video_paths", audio: "audio_paths" };
  const slotWidget = (kind) => node.widgets?.find((x) => x.name === s2w[kind]);
  // 与缩略图渲染用同一套行解析：注释/空行不占槽位，# 行不会让下标错位
  const slotLines = (kind) => parseMediaLines(slotWidget(kind)?.value);

  // 内部拖拽排序的当前状态（null = 没有在拖缩略图）。文件上传的 drop
  // 处理靠它区分：拖着已导入的媒体 ≠ 从操作系统拖进新文件。
  const dragState = { kind: null, from: -1 };

  const sectionBodies = MEDIA_SECTIONS.map((s) => {
    const sec = el("div", "h3ts-media-section", root);
    sec.style.setProperty("--h3ts-accent", s.color);
    const head = el("div", "h3ts-media-head", sec);
    el("span", "h3ts-media-title", head).textContent = s.label;
    el("span", "h3ts-media-count", head).textContent = "0/" + s.max;
    if (s.max > 1) {
      const hint = el("span", "h3ts-media-drag-hint", head);
      hint.textContent = "⇅";
      hint.title = T("拖动调整顺序（槽位号 = 输出接口号）");
    }
    const grid = el("div", "h3ts-media-grid", sec);
    grid.style.gridTemplateColumns = `repeat(${s.perRow}, 110px)`;
    grid.style.gridAutoRows = "110px";
    grid.style.justifyContent = "center";
    return { s, head, grid };
  });

  const rebuild = () => {
    try {
      rebuildInner();
    } catch (e) {
      console.error("[H3 Timeline Long Videos] media thumbs rebuild failed:", e);
    }
  };

  const rebuildInner = () => {
    for (const { s, head, grid } of sectionBodies) {
      const w = node.widgets?.find((x) => x.name === s.widget);
      const paths = parseMediaLines(w?.value);
      grid.innerHTML = "";
      head.querySelector(".h3ts-media-count").textContent = `${paths.length}/${s.max}`;
      for (let i = 0; i < s.max; i++) {
        // every slot carries its ordinal badge, matching the output socket
        // names 图片1..9 / 视频1..3 / 音频1..3
        const slotName = `${s.label}${i + 1}`;
        if (i < paths.length) {
          const path = paths[i];
          const thumb = makeThumb(path, s.kind, () => {
            mediaOverlay((box) => {
              if (s.kind === "image") {
                const img = el("img", "h3ts-overlay-img", box);
                img.src = previewURL(path);
              } else if (s.kind === "video") {
                const v = el("video", "h3ts-overlay-video", box);
                v.src = previewURL(path);
                v.controls = true;
                v.autoplay = true;
              } else {
                const a = el("audio", "", box);
                a.src = previewURL(path);
                a.controls = true;
                a.autoplay = true;
                el("div", "h3ts-overlay-caption", box).textContent = path;
              }
            });
          }, () => {
            // delete: drop path i from the widget and rebuild（下标与缩略图
            // 同一套解析，注释行不会让删错对象）
            w.value = removePathLine(w.value, i);
            rebuild();
          });
          const badge = el("span", "h3ts-slot-badge", thumb);
          badge.textContent = slotName;
          // 拖动排序：槽位号 = 输出接口号，顺序一变 <Picture i>/<Video k>/
          // <Audio j> 指向的素材就跟着变（提示词里的标签不自动改写）
          thumb.dataset.slotKind = s.kind;
          thumb.dataset.slotIndex = String(i);
          thumb.draggable = true;
          thumb.title = path + " · " + T("拖动可调整顺序");
          const grip = el("span", "h3ts-drag-grip", thumb);
          grip.textContent = "⠿";
          grid.appendChild(thumb);
        } else {
          const empty = el("div", "h3ts-thumb h3ts-thumb-empty", grid);
          empty.title = TF("{0} —— 空槽位，点击选择文件，或把文件直接拖到节点上（对应输出接口 {1}）", slotName, slotName);
          empty.dataset.slotKind = s.kind;
          empty.dataset.slotIndex = String(i);
          empty.classList.add("h3ts-thumb-empty-clickable");
          const badge = el("span", "h3ts-slot-badge h3ts-slot-badge-empty", empty);
          badge.textContent = slotName;
          empty.onclick = (e) => {
            e.stopPropagation();
            pickers[s.kind]?.click();
          };
        }
      }
    }
  };

  for (const s of MEDIA_SECTIONS) {
    const w = node.widgets?.find((x) => x.name === s.widget);
    if (w) {
      const oc = w.callback;
      w.callback = function () {
        const r = oc ? oc.apply(this, arguments) : undefined;
        rebuild();
        return r;
      };
    }
  }
  rebuild();

  // ---- 拖动排序：同一分区内拖动缩略图改顺序 ----
  // 路径行的顺序 = 槽位顺序 = 输出接口顺序，所以重排就是改 widget 里的行序。
  // 只在本分区内允许（图片不能拖进视频区），跨区靠删除 + 重新导入。
  const clearDropMarks = () => {
    for (const { grid } of sectionBodies) {
      for (const c of grid.children) c.classList.remove("h3ts-drop-on");
    }
  };

  const moveSlot = (kind, from, to) => {
    const w = slotWidget(kind);
    if (!w) return false;
    const count = slotLines(kind).length;
    if (!(from >= 0) || from >= count || !Number.isFinite(to)) return false;
    // 落到未占用的空槽 = 移到末尾（槽位号必须连续，不能留空）
    const target = Math.max(0, Math.min(to, count - 1));
    if (target === from) return false;
    w.value = movePathLine(w.value, from, target);
    // 走 widget 回调：原生回调 + 缩略图重建都会跑到
    if (typeof w.callback === "function") w.callback(w.value, null, w);
    else rebuild();
    app.graph?.setDirtyCanvas(true, true);
    return true;
  };

  for (const { s, grid } of sectionBodies) {
    grid.addEventListener("dragstart", (e) => {
      const cell = e.target?.closest?.(".h3ts-thumb");
      if (!cell || !cell.draggable || !e.dataTransfer) return;
      const from = Number(cell.dataset.slotIndex);
      if (!Number.isFinite(from)) return;
      dragState.kind = s.kind;
      dragState.from = from;
      cell.classList.add("h3ts-drag-src");
      e.dataTransfer.effectAllowed = "move";
      // 只写自定义类型：Firefox 必须 setData 才认这次拖拽，而写 text/plain
      // 会让画布或文本框顺手接走这串路径
      e.dataTransfer.setData("application/x-h3ts-slot", `${s.kind}:${from}`);
    });
    grid.addEventListener("dragend", () => {
      dragState.kind = null;
      dragState.from = -1;
      clearDropMarks();
      for (const c of grid.children) c.classList.remove("h3ts-drag-src");
    });
    grid.addEventListener("dragover", (e) => {
      if (dragState.kind !== s.kind) return; // 只接受同分区的拖拽
      const cell = e.target?.closest?.(".h3ts-thumb");
      if (!cell) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (!cell.classList.contains("h3ts-drop-on")) {
        clearDropMarks();
        cell.classList.add("h3ts-drop-on");
      }
    });
    grid.addEventListener("dragleave", (e) => {
      const cell = e.target?.closest?.(".h3ts-thumb");
      if (!cell) return;
      // 在格子内部子元素之间移动时不必熄灭高亮，否则会闪
      if (e.relatedTarget && cell.contains(e.relatedTarget)) return;
      cell.classList.remove("h3ts-drop-on");
    });
    grid.addEventListener("drop", (e) => {
      if (dragState.kind !== s.kind) return;
      const cell = e.target?.closest?.(".h3ts-thumb");
      if (!cell) return;
      e.preventDefault();
      e.stopPropagation();
      const to = Number(cell.dataset.slotIndex);
      const from = dragState.from;
      dragState.kind = null;
      dragState.from = -1;
      clearDropMarks();
      moveSlot(s.kind, from, to);
    });
  }

  // ---- drag & drop + click-to-browse upload ----
  const KIND_BY_EXT = {
    png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image", bmp: "image",
    mp4: "video", mov: "video", webm: "video", mkv: "video", avi: "video",
    wav: "audio", mp3: "audio", flac: "audio", m4a: "audio", ogg: "audio",
  };
  const kindOf = (name) => KIND_BY_EXT[(name.split(".").pop() || "").toLowerCase()];

  const appendPaths = async (files) => {
    for (const file of files) {
      const kind = kindOf(file.name);
      if (!kind) { alert(TF("不支持的文件类型：{0}", file.name)); continue; }
      const fd = new FormData();
      fd.append("file", file, file.name);
      try {
        const r = await api.fetchApi("/h3_studio/upload_media", { method: "POST", body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { alert(TF("上传失败：{0}", j.error || r.status)); continue; }
        for (const f of j.files || []) {
          const w = node.widgets?.find((x) => x.name === s2w[f.kind]);
          if (!w) continue;
          const lines = (w.value || "").split("\n").filter((l) => l.trim());
          if (lines.length >= MEDIA_SECTIONS.find((x) => x.kind === f.kind).max) {
            alert(TF("{0} 槽位已满（{1}/{2}）", f.kind, lines.length, lines.length));
            continue;
          }
          w.value = lines.concat([f.path]).join("\n");
        }
      } catch (e) {
        alert(TF("上传失败：{0}", e));
      }
    }
    rebuild();
  };

  // hidden file inputs: clicking an empty slot browses for that kind
  const pickers = {};
  for (const s of MEDIA_SECTIONS) {
    const inp = el("input");
    inp.type = "file";
    inp.multiple = true;
    inp.accept = Object.entries(KIND_BY_EXT).filter(([, k]) => k === s.kind).map(([e]) => "." + e).join(",");
    inp.style.display = "none";
    inp.onchange = () => { appendPaths([...inp.files]); inp.value = ""; };
    document.body.appendChild(inp);
    pickers[s.kind] = inp;
  }

  root.addEventListener("dragover", (e) => {
    if (dragState.kind) return; // 拖的是已导入的缩略图，不是新文件
    e.preventDefault();
    root.classList.add("h3ts-dragover");
  });
  root.addEventListener("dragleave", () => root.classList.remove("h3ts-dragover"));
  root.addEventListener("drop", (e) => {
    if (dragState.kind) {
      // 内部排序拖到了分区外：忽略，什么都别加
      e.preventDefault();
      root.classList.remove("h3ts-dragover");
      return;
    }
    e.preventDefault();
    root.classList.remove("h3ts-dragover");
    appendPaths([...(e.dataTransfer?.files || [])]);
  });
  const origConfigure = node.onConfigure;
  node.onConfigure = function () {
    const r = origConfigure ? origConfigure.apply(this, arguments) : undefined;
    setTimeout(rebuild, 0);
    setTimeout(rebuild, 400);
    return r;
  };
  for (const t of ["pointerdown", "mousedown", "dblclick", "contextmenu", "wheel"]) {
    root.addEventListener(t, (e) => e.stopPropagation());
  }
}

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_ID;
  link.rel = "stylesheet";
  link.href = new URL("h3_timeline_studio.css?v=" + Date.now(), import.meta.url).href;
  document.head.appendChild(link);
}

function findSamplerNode(segmentIndex) {
  for (const n of app.graph?._nodes || []) {
    if (n.type !== SAMPLER_NODE) continue;
    const w = n.widgets?.find((x) => x.name === "segment_index");
    if (w && Number(w.value) === Number(segmentIndex)) return n;
  }
  return null;
}

function nextSegmentIndex() {
  let mx = 0;
  for (const n of app.graph?._nodes || []) {
    if (n.type !== SAMPLER_NODE) continue;
    const w = n.widgets?.find((x) => x.name === "segment_index");
    if (w) mx = Math.max(mx, Number(w.value) || 0);
  }
  return mx + 1;
}

/**
 * Heal widgets whose value is null/undefined. This happens when a workflow
 * saved under an older node schema is loaded after the schema changed: the
 * widgets_values array desyncs and the server rejects the whole queue with
 * "int() argument must be ... not 'NoneType'".
 */
const WIDGET_DEFAULTS = {
  prompt: "", negative_prompt: "",
  segment_index: 1, seconds: 6.0, width: 1344, height: 768,
  seed: Math.floor(Math.random() * 0xffffffff), steps: 30, cfg: 6.0, context_frames: 39,
  sampler_name: "euler", scheduler: "normal",
  image_paths: "", video_paths: "", audio_paths: "",
  filename_prefix: "h3_studio/final", max_segments: 32,
  crf: 18, save_video: true, save_metadata: true,
  // 时间轴节点的"生成后保存成片"。必须在这里登记：旧工作流里这个 widget
  // 可能是 null/空串（新增 widget 后 widgets_values 整体错位），不修就会被
  // 后端当成默认 True —— 用户明明关了开关，视频照样自动保存。
  auto_save: true,
};

// 文本类 widget：空串是合法值，不参与空值修复
const TEXT_WIDGETS = new Set(["prompt", "negative_prompt", "filename_prefix",
  "image_paths", "video_paths", "audio_paths"]);

function healWidgets(node) {
  let healed = false;
  for (const w of node.widgets || []) {
    const def = WIDGET_DEFAULTS[w.name];
    // 空串对数值/开关 widget 也是坏值（校验会报 "invalid literal for int(): ''"）；
    // max_segments 出过 0（低于 min=1）——数值下限类坏值一并兜底
    let bad = w.value === null || w.value === undefined ||
      (w.value === "" && !TEXT_WIDGETS.has(w.name)) ||
      (w.name === "max_segments" && !(Number(w.value) >= 1));
    // 类型不符也判坏：节点定义新增/插入 widget 后，旧工作流的
    // widgets_values 会整体错位一格（布尔开关收到字符串 → 队列被
    // 校验直接拒绝），按默认值重置
    if (!bad && def !== undefined) {
      const wantType = typeof def;
      if (wantType === "boolean") bad = typeof w.value !== "boolean";
      else if (wantType === "number") bad = typeof w.value !== "number";
      else bad = typeof w.value !== "string";
    }
    if (bad && def !== undefined) {
      w.value = def;
      if (w.inputEl) {
        // 布尔控件是 checkbox：只改 .value 不会让勾选状态跟着变，
        // 界面上会显示"已关闭"而实际值是 true（反之亦然）
        if ("checked" in w.inputEl) w.inputEl.checked = !!w.value;
        else w.inputEl.value = String(w.value);
      }
      healed = true;
    }
  }
  if (healed) {
    console.warn("[H3 Timeline Long Videos] repaired null widgets on", node.title || node.type);
    app.graph?.setDirtyCanvas(true, false);
  }
  return healed;
}

function markBatchStart() {
  // 本轮生成的时间戳：候选预览 mtime 早于它 = 上一轮遗留（前端标红）
  StateHub.batchStart = Date.now();
  localStorage.setItem("h3studio_batch_start", String(StateHub.batchStart));
}

// 与后端 variants.MAX_VARIANTS 一致：每段最多 5 个候选
const MAX_VARIANTS = 5;

// 该段候选是否已满（依据轮询到的磁盘状态）。满了必须先删备选——
// 否则采样 2 分钟后在后端才报错，白烧一次 GPU
function variantFull(seg) {
  const s = StateHub.segments.find((x) => Number(x.segment) === Number(seg));
  return !!s && (s.variants || []).length >= MAX_VARIANTS;
}

// 减一段：移除段号最大的 KSampler 节点，并同步删除该段在磁盘上的
// 全部候选（latent+预览+状态）——时间轴上的视频段一并消失
async function removeLastColumn() {
  const samplers = [...samplerNodesByIndex().values()]
    .sort((a, b) => (b.widgets.find((w) => w.name === "segment_index")?.value || 0) -
                    (a.widgets.find((w) => w.name === "segment_index")?.value || 0));
  if (!samplers.length) { alert(T("画布上没有分段节点")); return; }
  if (samplers.length === 1) { alert(T("至少要保留一个分段节点")); return; }
  const last = samplers[0];
  const seg = Number(last.widgets.find((w) => w.name === "segment_index")?.value);
  if (StateHub.chain) { alert(T("已有生成任务在跑，等结束或取消后再减段")); return; }
  if (!confirm(TF("减一段：移除段 {0} 的 KSampler 节点，并删除该段在磁盘上的全部候选（时间轴视频段同步移除，不可恢复）。继续？", seg))) return;
  try {
    const r = await api.fetchApi("/h3_studio/delete_segment", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ segment: seg }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      alert(TF("删除段 {0} 数据失败：{1}", seg, j.error || r.status));
      return;
    }
  } catch (e) {
    alert(TF("删除段 {0} 数据失败：{1}", seg, e));
    return;
  }
  // 该段的验收/种子状态一并清掉
  StateHub.approved.delete(seg);
  delete StateHub.seedMode[seg];
  localStorage.setItem("h3studio_approved", JSON.stringify([...StateHub.approved]));
  localStorage.setItem("h3studio_seedmode", JSON.stringify(StateHub.seedMode));
  app.graph.remove(last);
  app.canvas?.setDirty(true, true);
  StateHub.refreshNow?.();
}

async function rerollSegment(segmentIndex) {
  // ↻ = 本段单独再生成 1 个新候选（其它段 bypass，磁盘候选保留）
  if (!(await checkChainOrStale())) return;
  if (variantFull(segmentIndex)) {
    alert(TF("段 {0} 的候选已满（{1}/{2}）——请先在时间轴上删除部分备选再生成", segmentIndex, MAX_VARIANTS, MAX_VARIANTS));
    return;
  }
  if (!findSamplerNode(segmentIndex)) {
    alert(TF("找不到 segment_index = {0} 的分段节点", segmentIndex));
    return;
  }
  markBatchStart();
  StateHub.chain = { steps: [segmentIndex], i: 0 };
  runChainStep();
}

// 后端队列是否完全空闲（无正在执行、无排队任务）
async function backendIdle() {
  try {
    const r = await api.fetchApi("/queue");
    const q = await r.json();
    const arr = (x) => (Array.isArray(x) ? x.length : 0);
    return !arr(q?.queue_running) && !arr(q?.queue_pending);
  } catch (e) {
    return false; // 查不到就当作忙，不做清理
  }
}

// chain 活跃时的入口守卫：后端实际空闲 = 取消落在了链步空档、
// interrupted 事件没发出来，chain 残留 —— 静默清掉放行；
// 后端真在跑才提示。返回 true 表示可以继续。
async function checkChainOrStale() {
  if (!StateHub.chain) return true;
  if (await backendIdle()) {
    StateHub.chain = null;
    applyEnabledToGraph();
    StateHub.timeline?.setStatus(T("⏸ 上一个任务已停止（清理残留状态）"));
    setTimeout(() => StateHub.timeline?.setStatus(""), 4000);
    return true;
  }
  alert(T("已有生成任务在跑，请先取消或等待完成"));
  return false;
}

async function deleteSegment(segmentIndex) {
  if (!confirm(TF("删除段 {0} 并重新生成本段？\n（其 latent 与预览会被移除；因后续段的上下文来自本段，之后各段会跟着重跑）", segmentIndex))) return;
  try {
    const r = await api.fetchApi("/h3_studio/delete_segment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ segment: Number(segmentIndex) }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      alert(TF("删除失败：{0}", j.error || r.status));
      return;
    }
  } catch (e) {
    alert(TF("删除失败：{0}", e));
    return;
  }
  StateHub.approved.delete(Number(segmentIndex));
  localStorage.setItem("h3studio_approved", JSON.stringify([...StateHub.approved]));
  StateHub.staleFrom = Number(segmentIndex);
  localStorage.setItem("h3studio_stale_from", String(StateHub.staleFrom));
  StateHub.refreshNow?.();
  // deleted → immediately re-run this column with a fresh seed
  rerollSegment(segmentIndex);
}

/**
 * 把某一段加入"启用"集合并立刻取消 bypass（mode 0）。
 *
 * 启用表是**允许列表**：不在集合里的段会被 applyEnabledToGraph() 直接置成
 * mode=4（BYPASS），而那个函数挂在 2.5s 轮询上 —— 所以新克隆出来的列
 * 只要段号还没进集合，就会出现"刚加一段，过一两秒自己变成灰色绕过"；
 * 克隆还会连带继承源节点的 mode（源被 bypass 时新列一落地就是 4）。
 * 新增/克隆的段一律默认启用并落盘。
 */
function enableSegment(idx) {
  const n = Number(idx);
  if (!Number.isFinite(n)) return;
  if (!StateHub.enabled.has(n)) {
    StateHub.enabled.add(n);
    localStorage.setItem("h3studio_enabled", JSON.stringify([...StateHub.enabled]));
  }
  const node = findSamplerNode(n);
  if (node && node.mode !== 0) node.mode = 0; // 0 = ALWAYS
  app.graph?.setDirtyCanvas(true, false);
}

/**
 * The big green "+": clone the rightmost (highest segment_index) sampler
 * column, copy every widget value, re-wire model/clip/vae/audio_vae from the
 * same sources, wire context_latent from the cloned column's latent output,
 * bump segment_index and randomize the seed.
 */
function cloneColumn(fromNode) {
  const samplers = (app.graph?._nodes || [])
    .filter((n) => n.type === SAMPLER_NODE)
    .map((n) => ({ n, i: Number(n.widgets?.find((x) => x.name === "segment_index")?.value ?? 0) }))
    .sort((a, b) => a.i - b.i);
  const src = fromNode || samplers[samplers.length - 1]?.n;
  if (!src) {
    alert(T("画布里还没有分段节点 —— 先放一个 H3 Timeline · Segment (Context KSampler)"));
    return;
  }
  const copy = src.clone();
  if (!copy) {
    alert(T("克隆失败（节点无法复制）"));
    return;
  }
  copy.pos = [src.pos[0] + (src.size[0] || 360) + 60, src.pos[1]];
  copy.id = undefined; // let the graph assign a fresh id
  // clone 会继承源节点的 pinned(锁定)标志：源节点一旦被 P 键/菜单 pin,
  // 之后克隆的所有列都拖不动。flags.pinned 只能删 flags 里的键——
  // copy.pinned 是只读 getter,直接赋值会抛 TypeError(加一段失效的根源)
  if (copy.flags) delete copy.flags.pinned;
  app.graph.add(copy);

  // chain the shared model streams from the previous column's passthrough
  // outputs; fall back to the original sources if the passthrough is absent
  for (const name of ["model", "clip", "vae", "audio_vae"]) {
    const outIdx = src.outputs.findIndex((o) => o.type !== "LATENT" && (
      o.name === name || o.name.startsWith(name + " ")));
    const srcInput = src.inputs?.find((x) => x.name === name);
    if (outIdx >= 0 && srcInput?.link != null) {
      src.connect(outIdx, copy, name);
      continue;
    }
    const inp = srcInput;
    if (!inp || inp.link == null) continue;
    const link = app.graph.links[inp.link];
    if (!link) continue;
    const originNode = app.graph?.getNodeById?.(link.origin_id);
    originNode?.connect(link.origin_slot, copy, name);
  }
  const idxW = copy.widgets?.find((x) => x.name === "segment_index");
  // 必须先改段号再接线：时间轴槽位按 新段号-1 计算。旧值会让接线指向
  // 上一段已占用的槽（link != null → 跳过连接），新列就悬空了
  if (idxW) idxW.value = nextSegmentIndex();
  // 新列默认启用（否则 2.5s 轮询里的 applyEnabledToGraph 会把它 bypass）
  if (idxW) enableSegment(idxW.value);
  // continuation: previous column's latent output feeds this one
  const latentOut = src.outputs.findIndex((o) => o.type === "LATENT" || /latent/i.test(o.name));
  src.connect(latentOut >= 0 ? latentOut : 0, copy, "context_latent");

  // wire the new column into the timeline hub (the green cross). Core's
  // autogrow owns these sockets: it keeps one free slot numbered after the
  // last connected one, and prunes manually-added slots it doesn't recognize
  // (slot names used to be derived from the segment index → connected to a
  // phantom slot that core then renamed/removed → "加一段失效").
  // The backend only passes the last seg through, so ANY free slot works.
  const hub = (app.graph?._nodes || []).find((n) => n.type === TIMELINE_NODE);
  if (hub) {
    let hubInput = hub.inputs.find((x) => /^segs\./.test(x.name) && x.link == null);
    if (!hubInput) {
      const existing = hub.inputs.map((x) => x.name.match(/^(segs\.)?seg_(\d+)$/))
        .filter(Boolean);
      const prefix = existing.length ? existing[0][1] : "segs.";
      const maxN = existing.length ? Math.max(...existing.map((m) => Number(m[2]))) : -1;
      hubInput = hub.addInput(`${prefix}seg_${maxN + 1}`, "LATENT");
    }
    if (hubInput && hubInput.link == null) {
      copy.connect(latentOut >= 0 ? latentOut : 0, hub, hubInput.name);
    }
  }

  const seedW = copy.widgets?.find((x) => x.name === "seed");
  if (seedW) seedW.value = Math.floor(Math.random() * 0xffffffff);
  copy.setDirtyCanvas(true, true);
  app.graph.setDirtyCanvas(true, true);
  return copy;
}

/* ============================ timeline node ============================ */

/**
 * The backend's autogrow template expands to seg_0..seg_23 sockets, but the
 * design wants "always exactly one more than currently connected": keep every
 * connected seg_N socket plus a single free one numbered maxConnected+1, and
 * prune/create sockets to match.
 */
/**
 * core 的 Autogrow 输入组会把模板展开成 "组名.子名_N" 的全部槽位
 * （ref_images.ref_image_1..9 等），视觉噪音很大。修剪成"已连接的 +
 * 一个空槽"——与时间轴 seg_N 口同样的策略。
 */
const AUTOGROW_MAX = { ref_images: 9, ref_videos: 3, ref_video_audios: 3, ref_audios: 3 };

function normalizeTimelineSlots(hub) {
  // 时间轴 seg 槽位规整：历史 bug 留下的编号空洞（seg_0,1,4,5...）纯属
  // 视觉噪音——后端只透传，编号无意义。把已接槽按顺序重命名为连续
  // 编号、空槽排最后；重命名不动连接对象本身，连线保持不断。
  // 幂等：已规整时零操作。核心 Autogrow 按 name 前缀解析，连续编号合法。
  if (!hub?.inputs) return;
  const segInps = hub.inputs.filter((i) => /^segs\./.test(i.name));
  const linked = segInps.filter((i) => i.link != null);
  const free = segInps.filter((i) => i.link == null);
  [...linked, ...free].forEach((inp, i) => {
    const name = "segs.seg_" + i;
    if (inp.name !== name) inp.name = name;
  });
}

function pruneAutogrowInputs(node) {
  if (node?.type !== SAMPLER_NODE) return;
  // 清理旧版 schema 残留的 "media" 聚合输入槽（现已按槽位输出，不再使用）
  const mediaIdx = node.inputs.findIndex((i) => i.name === "media" && i.link == null);
  if (mediaIdx >= 0) node.removeInput(mediaIdx);
  // 旧版 schema / 历史工作流留下的裸名槽（ref_image_0，无组前缀）：核心
  // 的 Autogrow 建口时用的是裸名，执行时按组前缀解析，所以统一升成组名。
  //
  // 以前这里把"未连接的裸槽"直接删掉，副作用很致命：核心每组**只建 1 个**口
  // （min=0 → 按 (min||1) 建），删掉之后这组就一个口都不剩 —— ref_audios /
  // ref_video_audios 只要用户没连过，就再也找不到音频入口（想连也没口可连）。
  // 现在改成只重命名、不删除，交给下面的组内修剪统一保留"已连 + 1 个空槽"。
  const bareGroup = {
    ref_image: "ref_images", ref_video: "ref_videos",
    ref_video_audio: "ref_video_audios", ref_audio: "ref_audios",
  };
  for (const inp of node.inputs) {
    const m = /^(ref_image|ref_video_audio|ref_video|ref_audio)_(\d+)$/.exec(inp.name);
    if (m) inp.name = `${bareGroup[m[1]]}.${m[1]}_${m[2]}`;
  }
  const groups = new Map(); // group -> [{inp, idx, n}]
  node.inputs.forEach((inp, idx) => {
    const m = /^(\w+)\.(\w+)_(\d+)$/.exec(inp.name);
    if (!m || !(m[1] in AUTOGROW_MAX)) return;
    if (!groups.has(m[1])) groups.set(m[1], []);
    groups.get(m[1]).push({ inp, idx, n: Number(m[3]) });
  });
  for (const [group, slots] of groups) {
    const maxN = AUTOGROW_MAX[group];
    const connected = slots.filter((s) => s.inp.link != null).map((s) => s.n);
    const nextN = Math.min(maxN, Math.max(-1, ...connected) + 1);
    // 只动不符合期望的槽：保留编号 nextN 的空槽（下一个连接点），
    // 删除其它未连接槽。已稳定的组零操作，避免与核心的补槽逻辑互相抖动。
    const type = slots[0].inp.type;
    const prefix = group + "." + slots[0].inp.name.split(".")[1].replace(/_\d+$/, "") + "_";
    for (const s of [...slots].sort((a, b) => b.idx - a.idx)) {
      if (s.inp.link == null && s.n !== nextN) node.removeInput(s.idx);
    }
    if (nextN < maxN && !slots.some((s) => s.n === nextN && s.inp.link == null)) {
      node.addInput(`${prefix}${nextN}`, type);
    }
  }
  // 兜底：四组各自至少留一个空槽。核心只在节点创建时按 (min||1) 建一个口，
  // 一旦被历史逻辑删掉、或从别的工作流恢复时缺组，这里补回来 —— 保证
  // 「图片 / 视频 / 视频音轨 / 音频」四个入口永远可见。
  const GROUP_TYPE = {
    ref_images: "IMAGE", ref_videos: "IMAGE",
    ref_video_audios: "AUDIO", ref_audios: "AUDIO",
  };
  const GROUP_SUB = {
    ref_images: "ref_image", ref_videos: "ref_video",
    ref_video_audios: "ref_video_audio", ref_audios: "ref_audio",
  };
  for (const g of Object.keys(GROUP_TYPE)) {
    if (node.inputs.some((i) => i.name.startsWith(g + "."))) continue;
    node.addInput(`${g}.${GROUP_SUB[g]}_0`, GROUP_TYPE[g]);
  }
}

function syncTimelineInputs(node) {
  if (node?.type !== TIMELINE_NODE) return;
  // sockets may be "seg_N" or core-autogrow "segs.seg_N"; keep whichever style
  const parsed = node.inputs
    .map((inp, idx) => ({ inp, idx, m: /^(?:segs\.)?seg_(\d+)$/.exec(inp.name) }))
    .filter((x) => x.m);
  const connected = parsed.filter((x) => x.inp.link != null).map((x) => Number(x.m[1]));
  const prefix = parsed.length
    ? node.inputs[parsed[0].idx].name.match(/^(segs\.)?/)[1] || "" : "segs.";
  const maxN = connected.length ? Math.max(...connected) : -1;
  const wantName = `${prefix}seg_${maxN + 1}`;
  for (const { inp, idx, m } of parsed) {
    if (inp.link != null) continue; // never touch connected sockets
    if (inp.name !== wantName) node.removeInput(idx);
  }
  if (!node.inputs.some((x) => x.name === wantName)) {
    node.addInput(wantName, "LATENT");
  }
}

class Timeline {
  constructor(root) {
    this.root = root;
    this.segments = [];
    this.blockMap = new Map();
    this.playhead = 0;
    this.playing = false;
    this.current = null;
    this.vids = [];
    this.vi = 0;
    // 渲染缓存：轮询每 2.5s 推一次快照，数据没变就完全不重建 DOM
    this._renderSig = null;
    // 拖动刮擦中：此期间播放器的 timeupdate 不能反向改写播放头，否则
    // 指针被视频的旧位置往回拽（"拖着不走/来回跳"）
    this.scrubbing = false;
    // seek 合并：只保留最新目标，同一时刻最多一个 seek 在飞
    this._seekWant = null;
    this._qcInflight = false;   // quick_concat 请求去重（拖动时别连环打）
    this.vgMap = new Map();     // segment -> 候选轨分组
    this.vcardMap = new Map();  // "segment:variant" -> 候选卡片（含缩略图 video）
    this.buildUI();
  }

  buildUI() {
    this.root.innerHTML = "";
    this.blockMap = new Map();
    // root 被清空，所有缓存的 DOM 引用一起作废（下一帧 render 会重建）
    this._renderSig = null;
    this.vgMap = new Map();
    this.vcardMap = new Map();

    // 横向行：左播放窗 + 右列（根容器是纵向 flex，必须有这一层包裹）
    const bar = el("div", "h3ts-bar", this.root);
    // 左侧常驻播放窗：播放完整时间轴（选中候选拼接），可拖动指针预览
    this.viewer = el("div", "h3ts-viewer", bar);
    for (let i = 0; i < 2; i++) {
      const v = el("video", "h3ts-player", this.viewer);
      v.playsInline = true;
      v.controls = true;
      // auto = 预载完整数据（metadata 只拉头部，跨段切换时才现缓冲 → 中段卡顿）
      v.preload = "auto";
      // ended 前必先触发 pause（把 playing 清 false），这里强制恢复再续播
      v.onended = () => {
        this.playing = true;
        if (this.finalMode) {
          // 成片/拼接单流放完：若还有"可播但不在拼接文件里"的段（拼接文件是
          // 旧签名生成的、新段刚生成），必须重新取拼接源接着播 —— 旧代码在
          // finalMode 直接 return，表现就是"卡在第一段结尾不动"
          if (this.hasPlayableOutsideConcat()) {
            this.playFromPlayhead(true);
            return;
          }
          this.playing = false;
          if (this.segments.some((s) => !s.preview_exists)) {
            this.setStatus(T("已播到可播内容结尾：后面还有段没有预览（生成或跑一次汇总后再播）"), false);
          }
          return;
        }
        this.advance();
      };
      // 用户可能用 video 原生播放键直接播放（绕过 playFromPlayhead），
      // 开始播放时把内部状态对齐到该 video 的段，否则指针与续播全部失灵
      v.onplay = () => {
        if (v !== this.video) return;
        this.playing = true;
        const s = this.segments.find((x) => Number(x.segment) === Number(v.dataset.seg));
        if (s) this.current = s;
        // 成片模式：原生播放键不经过 playFromPlayhead，缓存里的拼接文件
        // 可能已经过期（新段/换候选），这里主动换源，否则永远播旧文件
        if (this.finalMode) { this.refreshConcatIfStale(); return; }
        this.prepareNext(); // 原生播放键开播也要预载下一段
      };
      v.ontimeupdate = () => { if (v === this.video) this.syncPlayheadFromVideo(); };
      // seek 合并：一次 seek 结束才发下一个（见 seekVideo）
      v.addEventListener("seeked", () => { if (v === this.video) this._flushSeek(v); });
      this.vids.push(v);
    }
    this.vi = 0;
    Object.defineProperty(this, "video", { get: () => this.vids[this.vi] });
    // 双缓冲：只显示当前播放/定位的那个 video，另一个必须隐藏，
    // 否则上层空 video 会把画面盖住（"内容出现在播放窗口背后"）
    this.showVideo = (v) => {
      for (const x of this.vids) x.classList.toggle("h3ts-hidden", x !== v);
    };
    this.showVideo(this.vids[0]);

    // 右列：控制行 / 顶部控件条 / 轨道 / 候选轨道 / 提示
    const right = el("div", "h3ts-right", bar);
    this.controls = el("div", "h3ts-controls", right);
    // 播放直接用左侧窗口 video 的原生播放键；控制行不再放播放按钮
    const genBtn = el("button", "h3ts-btn h3ts-gen", this.controls);
    genBtn.textContent = T("⚡生成");
    genBtn.title = T("按各段启用开关生成候选：单开一段=连生成其数量个候选；多开=每段 1 个");
    genBtn.onclick = () => startGenerate();
    // 保存成片：显式按钮。不重新采样，只把各段当前选中候选拼成 mp4 落盘。
    // 与"生成后保存成片"开关解耦——开关关着也能一键出片（点击时临时把
    // 开关置 true 再入队，跑完自动恢复用户原来的设置）。
    const saveBtn = el("button", "h3ts-btn h3ts-save", this.controls);
    saveBtn.textContent = T("💾保存成片");
    saveBtn.title = T("按各段当前选中的候选直接拼接保存 mp4：略过所有分段采样器，只跑汇总拼接。"
      + "会把时间轴的“生成后保存成片”和汇总节点的“保存视频”临时打开，跑完自动恢复原值");
    saveBtn.onclick = () => queueFinalOnly();
    const addBtn = el("button", "h3ts-btn h3ts-add", this.controls);
    addBtn.textContent = T("＋加一段");
    addBtn.title = T("复制最后一列（复制全部参数并自动接线），追加为下一段");
    addBtn.onclick = () => cloneColumn();
    const delBtn = el("button", "h3ts-btn", this.controls);
    delBtn.textContent = T("－减一段");
    delBtn.title = T("移除最后一列（段号最大）的 KSampler 节点。"
      + "该段磁盘上的候选数据保留；要连数据一起清掉，先用本列的候选删除/清备选");
    delBtn.onclick = () => removeLastColumn();
    const clearBtn = el("button", "h3ts-btn", this.controls);
    clearBtn.textContent = T("🧹清备选");
    clearBtn.title = T("删除所有段里未选中的候选，以及没有缓存视频的候选（保留各段当前有视频的选中主轨道）");
    clearBtn.onclick = async () => {
      const jobs = [];
      for (const s of this.segments) {
        for (const v of s.variants || []) {
          // 选中的且确有缓存视频的保留（主轨道画面）；其余全清
          if (v.selected && v.preview_exists) continue;
          jobs.push({ segment: s.segment, variant: v.variant });
        }
      }
      if (!jobs.length) { this.setStatus(T("没有可清理的备选")); return; }
      if (!confirm(TF("删除 {0} 个备选？（未选中的 + 没有缓存视频的；\n各段有缓存视频的选中主轨道保留；所有\"确认\"状态会重置为未确认）", jobs.length))) return;
      let ok = 0;
      for (const j of jobs) {
        const r = await api.fetchApi("/h3_studio/delete_variant", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(j),
        });
        if (r.ok) ok++;
      }
      // 验收状态一并重置：清完备选通常意味着要开始新一轮迭代
      StateHub.approved.clear();
      localStorage.setItem("h3studio_approved", JSON.stringify([...StateHub.approved]));
      this.setStatus(TF("🧹 已清理 {0}/{1} 个备选，验收状态已重置", ok, jobs.length));
      this.render();
      StateHub.refreshNow?.();
    };
    this.timeLabel = el("span", "h3ts-time", this.controls);
    this.status = el("span", "h3ts-status", this.controls);
    this.setStatus("");

    this.topLane = el("div", "h3ts-toplane", right);

    this.trackWrap = el("div", "h3ts-track-wrap", right);
    this.track = el("div", "h3ts-track", this.trackWrap);
    this.blocks = el("div", "h3ts-blocks", this.track);
    this.head = el("div", "h3ts-head", this.track);

    this.botLane = el("div", "h3ts-toplane h3ts-botlane", right);

    this.variantsLane = el("div", "h3ts-variants", right);

    this.hint = el("div", "h3ts-hint", right);
    this.hint.textContent = T("▶/⏸ 用左侧窗口的播放键连续播放整条时间轴 · 点击/拖动轨道定位画面（暂停）· ↻重做本段 · 确认=通过验收并锁种子")
      + "  ·  UI " + H3TS_VERSION;
  }

  setStatus(text, busy) {
    if (!this.status) return;
    this.status.textContent = text;
    this.status.classList.toggle("h3ts-busy", !!busy);
  }

  totalDuration() { return this.segments.reduce((s, x) => s + (x.duration || 0), 0); }

  segmentAt(t) {
    let acc = 0;
    for (const s of this.segments) {
      if (t < acc + s.duration || s === this.segments[this.segments.length - 1]) return { seg: s, offset: t - acc };
      acc += s.duration;
    }
    return null;
  }

  isStale(s) { return Number(s.segment) >= StateHub.staleFrom; }

  // 渲染签名：把"决定 DOM 长什么样"的全部输入压成一个串。
  // 轮询每 2.5s 都会调 render()，以前无条件重建全部色块/轨道/候选卡片，
  // 候选缩略图是 <video>，一重建就要重新建解码器 + 重新拉流 —— 播放中
  // 每 2.5s 抖一下，正是"时间轴播放不流畅"的来源。签名没变就直接跳过。
  renderSig() {
    const seedWidgets = [...samplerNodesByIndex()]
      .map(([i, n]) => `${i}=${n.widgets?.find((w) => w.name === "seed")?.value}`)
      .join(",");
    const segs = this.segments.map((s) => [
      s.segment, s.selected, s.mtime || 0, s.preview_exists ? 1 : 0,
      s.duration || 0, s.frames || 0, s.context_frames || 0,
      (s.variants || []).map((v) => `${v.variant}${v.selected ? "*" : ""}${v.preview_exists ? "+" : "-"}${v.mtime || 0}`).join("_"),
    ].join(":")).join("|");
    return [
      segs,
      [...StateHub.approved].sort((a, b) => a - b).join(","),
      [...StateHub.enabled].sort((a, b) => a - b).join(","),
      Object.entries(StateHub.seedMode).map(([k, v]) => `${k}:${v}`).join(","),
      Object.entries(StateHub.seeds).map(([k, v]) => `${k}=${v}`).join(","),
      StateHub.batchStart, seedWidgets,
    ].join("#");
  }

  render() {
    const sig = this.renderSig();
    if (sig === this._renderSig) { this.updateHead(); return; }
    this._renderSig = sig;
    const wanted = new Set(this.segments.map((x) => x.segment));
    for (const [idx, b] of [...this.blockMap]) {
      if (!wanted.has(idx)) { b.remove(); this.blockMap.delete(idx); }
    }
    const total = Math.max(this.totalDuration(), 0.001);
    for (const s of this.segments) {
      let b = this.blockMap.get(s.segment);
      if (!b) {
        b = el("div", "h3ts-block", this.blocks);
        b.appendChild(el("span", "h3ts-block-label", b));
        // 确认/种子/重做按钮已移至色块下方的底部条（renderBotLane），
        // 色块本身只负责：点击 → 左侧播放窗定位预览
        b.onclick = () => this.previewAt(s, 0);
        this.blockMap.set(s.segment, b);
      }
      const approved = StateHub.approved.has(s.segment);
      const stale = this.isStale(s);
      const enabled = StateHub.enabled.has(s.segment);
      b.className = "h3ts-block " + (stale ? "h3ts-stale" : approved ? "h3ts-ok" : "h3ts-pending") + (s.preview_exists ? "" : " h3ts-nopreview");
      b.style.width = `${Math.max(6, ((s.duration || 0) / total) * 100)}%`;
      const durTxt = s.preview_exists
        ? `${(s.duration || 0).toFixed(1)}s`
        : `≈${(s.duration || 0).toFixed(1)}s`;
      b.querySelector(".h3ts-block-label").textContent =
        `${TF("段{0} · {1}", s.segment, durTxt)}${stale ? " ⚠" : approved ? " ✓" : ""}`;
      b.title = s.preview_exists
        ? TF("段 {0}：{1} 帧 ({2}s)。点击定位到该列节点预览", s.segment, s.frames, s.duration)
        : TF("段 {0}：尚未生成（预估 {1}s）。点击在左侧播放窗定位预览。", s.segment, s.duration);
    }
    if (!this.segments.length && !this.blocks.children.length) {
      el("div", "h3ts-empty", this.blocks).textContent =
        "暂无段落 —— 画布上有分段节点后就会显示在这里";
    }
    this.renderTopLane(total);
    this.renderBotLane(total);
    this.renderVariantLane(total);
    this.updateHead();
  }

  // 定位：暂停态把画面载入左侧播放窗。不再自动选中画布节点——
  // 弹出的分段节点会浮在时间轴上方遮挡预览画面
  // ---- 无缝单文件预览：把各段当前选中候选即时无损拼接成单文件
  // （后端 -c copy，秒级，永远与当前选择一致）播放/定位直接用单流，
  // 消除逐段切换的接缝停顿。任一段无预览 → 回退逐段模式。
  finalMode = false;

  // 当前时间轴的数据签名：判断缓存的拼接单流文件是否过期
  clientSig() {
    return this.segments
      .map((s) => `${s.segment}:${s.selected}:${s.mtime || 0}:${s.preview_exists ? 1 : 0}`)
      .join("|");
  }

  // 拼接流里没有、但已经有预览的段（= 拼接文件过期，需要重拼才能播到）
  hasPlayableOutsideConcat() {
    if (!this._qc) return this.segments.some((s) => s.preview_exists);
    const mapped = new Set((this._qc.clip?.mapped || []).map((m) => Number(m.segment)));
    return this.segments.some((s) => s.preview_exists && !mapped.has(Number(s.segment)));
  }

  // 播放中发现拼接源过期：重取拼接并从当前播放头继续（原生播放键路径）
  async refreshConcatIfStale() {
    if (!this.finalMode) return;
    if (this._qc && this._qc.sig === this.clientSig()) return;
    const g = Math.max(0, this.playhead);
    const qc = await this.quickSource(true);
    if (!qc) return;
    this.playSingleAt(qc, this.qcTimeAt(g), true, g);
    this.video.play().catch(() => {});
  }

  async quickSource(force = false) {
    // 不再要求"所有段都有预览"：后端只拼有预览的段并返回每段的流内位置
    // (mapped)。以前任意一段未生成（画布上多放了空分段节点也一样）就整体
    // 静默回退逐段模式 —— 逐段双缓冲切换的接缝停顿非常明显，这就是"查看
    // 接缝卡顿"的主因。sig 保存前端自己的串接串（旧代码存后端 md5 却拿
    // 前端串比较，永不相等 → 每次都白打一轮请求）。
    const sig = this.clientSig();
    // 正在播放成片时不重拼：生成候选后 sig 频繁变化，边播边换源会撞上
    // 后端清理旧拼接文件（保留窗口只有 2 个），正在播放的 URL 404 中断。
    // 暂停/定位态才允许刷新到新拼接。force=true 供"播到旧拼接结尾/用户
    // 重新开播"这类必须换新的场景使用。
    if (!force && this._qc && this._qc.sig !== sig && !this.video.paused && this.finalMode) {
      return this._qc.clip;
    }
    if (this._qc && this._qc.sig === sig) return this._qc.clip;
    // 拖动时每个 pointermove 都可能走到这里：请求去重，别让后端连环重拼
    if (this._qcInflight) return this._qc ? this._qc.clip : null;
    this._qcInflight = true;
    try {
      const r = await api.fetchApi("/h3_studio/quick_concat");
      const j = await r.json();
      if (j.error) { this._qc = null; console.warn("[H3 TS] quick_concat:", j.error); return null; }
      this._qc = { sig, clip: j };
      return j;
    } catch (e) {
      console.warn("[H3 TS] quick_concat request failed:", e);
      return null;
    } finally {
      this._qcInflight = false;
    }
  }

  // 全局时间轴位置 -> 拼接流内位置。落点在无预览段（拼接流里没有它）时，
  // 定位到它之前最后一段的结尾继续；最后一参数为齐整边界。
  qcTimeAt(globalT) {
    const mapped = this._qc?.clip?.mapped;
    if (!mapped?.length) return Math.max(0, globalT);
    let acc = 0;
    for (const m of mapped) {
      if (globalT < acc + m.duration || m === mapped[mapped.length - 1]) {
        return m.offset + Math.max(0, Math.min(globalT - acc, m.duration - 0.05));
      }
      acc += m.duration;
    }
    return Math.max(0, globalT);
  }

  // 拼接流内位置 -> 全局时间轴位置（播放头同步用）。无预览段不在流里，
  // 流时间轴比全局轴"短"，必须逆映射播放头才不会在空洞段跑偏。
  qcGlobalAt(streamT) {
    const mapped = this._qc?.clip?.mapped;
    if (!mapped?.length) return streamT;
    for (const m of mapped) {
      if (streamT < m.offset + m.duration || m === mapped[mapped.length - 1]) {
        return m.global + Math.max(0, streamT - m.offset);
      }
    }
    return streamT;
  }

  globalOffsetOf(s) {
    let acc = 0;
    for (const x of this.segments) {
      if (x === s) break;
      acc += x.duration || 0;
    }
    return acc;
  }

  // ---- seek 合并（拖动刮擦的关键） ----
  // 指针每秒能发 60~120 个事件，若每个都写 video.currentTime，浏览器会排一
  // 队 seek：每个 seek 都要从上一个 I 帧解码到目标帧，队列越拖越长，画面
  // 始终落后指针好几秒（松手后还在"追帧"）。这里只记"最新想去的位置"，
  // 同一时刻只放一个 seek 出去，seeked 回来再补最新的那个 —— 中间的位置
  // 直接丢掉（反正用户已经划过去了）。
  seekVideo(v, t) {
    if (!v) return;
    this._seekWant = { v, t: Math.max(0, Number(t) || 0) };
    if (v.seeking) return;      // 已有一个 seek 在飞，交给 seeked 回调补
    this._applySeek(v);
  }

  _applySeek(v) {
    const w = this._seekWant;
    if (!w || w.v !== v) return;
    this._seekWant = null;
    if (Math.abs((v.currentTime || 0) - w.t) < 0.02) return; // 已在目标帧
    try { v.currentTime = w.t; } catch (e) {}
  }

  _flushSeek(v) {
    if (this._seekWant && this._seekWant.v === v) this._applySeek(v);
  }

  playSingleAt(clip, t = 0, autoplay = false, globalT = null) {
    if (!clip) return;
    const v = this.video;
    this.finalMode = true;
    const key = "single:" + clip.filename + ":" + Math.round(clip.mtime || 0);
    if (v.dataset.key !== key) {
      v.src = api.apiURL("/view?" + new URLSearchParams({
        filename: clip.filename, subfolder: clip.subfolder || "h3_studio",
        type: clip.type || "temp", timestamp: Math.round((clip.mtime || 0) * 1000),
      }).toString());
      v.dataset.key = key;
      delete v.dataset.seg;
    }
    this.showVideo(v);
    if (!autoplay) v.pause();
    const target = Math.max(0, Math.min(t, (clip.duration || 1e9) - 0.05));
    const seek = () => this.seekVideo(v, target);
    if (v.readyState >= 1) seek();
    else v.addEventListener("loadedmetadata", seek, { once: true });
    this.current = null;
    // t 是拼接流内位置；有段映射时全局播放头由调用方以 globalT 给出
    if (!autoplay) { this.playhead = globalT == null ? Math.max(0, t) : Math.max(0, globalT); this.updateHead(); }
  }

  async previewAt(s, offset = 0) {
    if (!s) return;
    // 切换候选后传入的可能是旧轮询快照的段对象——按段号取最新数据
    s = this.segments.find((x) => Number(x.segment) === Number(s.segment)) || s;
    if (!s.preview_exists) {
      this.setStatus(TF("段 {0} 无预览 —— 跑一次汇总拼接可重建", s.segment), false);
      return;
    }
    // 单文件拼接可用：直接在单流里定位（无缝，含点击定位）
    // 缓存里的拼接文件没包含本段（新生成的段/刚换的候选）时必须强制重拼，
    // 否则定位会被 clamp 到旧拼接的结尾，看着就是"点了第二段还停在第一段结尾"
    const qc = await this.quickSource(this.hasPlayableOutsideConcat());
    if (qc) {
      const g = this.globalOffsetOf(s) + (offset || 0);
      this.playSingleAt(qc, this.qcTimeAt(g), false, g);
      return;
    }
    this.finalMode = false;
    const v = this.video;
    // 用 段+选中文件名 判断是否换源：同段切换候选也要重新加载
    const key = `${s.segment}:${s.filename}`;
    if (v.dataset.key !== key) {
      v.src = this.videoSrc(s);
      v.dataset.seg = String(s.segment);
      v.dataset.key = key;
    }
    this.showVideo(v);
    v.pause();
    const seek = () => { try { v.currentTime = Math.min(offset || 0, s.duration); } catch (e) {} };
    if (v.readyState >= 1) seek(); else v.addEventListener("loadedmetadata", seek, { once: true });
    this.current = s;
    this.playing = false;
    let acc = 0;
    for (const x of this.segments) { if (x === s) break; acc += x.duration; }
    this.playhead = acc + (offset || 0);
    this.updateHead();
  }

  // 连续播放：从播放头开始（跳过无预览的段），按选中候选跨段播放
  async playFromPlayhead(force = false) {
    // 即时拼接单文件：单流播放，天然无缝
    const qc = await this.quickSource(force);
    if (qc) {
      const g = Math.max(0, this.playhead);
      this.playSingleAt(qc, this.qcTimeAt(g), true, g);
      this.video.play().then(() => { this.playing = true; }).catch(() => {});
      return;
    }
    // 从播放头所在段起找第一个有预览的段
    let at = this.segmentAt(this.playhead);
    const startIdx = at ? this.segments.indexOf(at.seg) : 0;
    for (let i = Math.max(startIdx, 0); i < this.segments.length; i++) {
      if (this.segments[i].preview_exists) { at = { seg: this.segments[i], offset: 0 }; break; }
    }
    if (!at || !at.seg.preview_exists) {
      this.setStatus(T("没有可播放的预览 —— 先生成候选"));
      return;
    }
    this.playSegment(at.seg, at.offset);
  }

  playSegment(s, offset = 0) {
    if (!s || !s.preview_exists) return;
    this.finalMode = false; // 从单流切回逐段时必须复位，否则段尾即停
    this.current = s;
    const v = this.video;
    if (Number(v.dataset.seg) !== Number(s.segment)) {
      v.src = this.videoSrc(s);
      v.dataset.seg = String(s.segment);
    }
    this.showVideo(v);
    const seek = () => { try { v.currentTime = Math.min(offset || 0, s.duration); } catch (e) {} };
    if (offset > 0) {
      if (v.readyState >= 1) seek(); else v.addEventListener("loadedmetadata", seek, { once: true });
    }
    v.play().then(() => {
      this.playing = true;
      this.prepareNext();
    }).catch(() => {});
  }

  // 下一个有预览的段（跳过未生成的）；按段号定位
  nextPlayable(fromSeg) {
    const idx = this.indexOfSeg(fromSeg);
    for (let i = idx + 1; i < this.segments.length; i++) {
      if (this.segments[i].preview_exists) return this.segments[i];
    }
    return null;
  }

  prepareNext() {
    if (this.finalMode) return; // 成片单流无需预载下一段
    const next = this.nextPlayable(this.current);
    if (!next) return;
    const nv = this.vids[1 - this.vi];
    if (Number(nv.dataset.seg) !== Number(next.segment)) {
      nv.src = this.videoSrc(next);
      nv.dataset.seg = String(next.segment);
      nv.load();
    }
  }

  advance() {
    if (this.finalMode) { this.playing = false; return; } // 成片单流，无跨段
    if (!this.playing) return;
    // 兜底：原生播放键开播时 current 可能还是 null（成片模式里被清空过），
    // 按 video 上的段号找回来，否则 advance 直接返回 → 停在本段结尾
    if (!this.current) {
      this.current = this.segments.find(
        (x) => Number(x.segment) === Number(this.video.dataset.seg)) || null;
    }
    if (!this.current) { this.playing = false; return; }
    const next = this.nextPlayable(this.current);
    if (!next) { this.playing = false; return; }
    this.vi = 1 - this.vi;
    this.current = next;
    const v = this.video;
    // 兜底：若预载没发生（原生键开播路径），当场补 src
    if (Number(v.dataset.seg) !== Number(next.segment) || !v.src) {
      v.src = this.videoSrc(next);
      v.dataset.seg = String(next.segment);
    }
    v.currentTime = 0;
    // 新段真正出画面后才隐藏旧段，消除跨段切换的黑帧间隙
    v.play().then(() => { this.showVideo(v); this.prepareNext(); }).catch(() => {});
  }

  // 拖动刮擦：指针所指位置实时播放（有声）。跨段自动切换候选预览
  scrubAt(s, offset) {
    if (!s || !s.preview_exists) return;
    // 单文件拼接缓存命中：拖动直接在单流里定位（无缝）；
    // 未命中时回退逐段并后台预热拼接，下次拖动即无缝
    if (this._qc) {
      // 缓存里的拼接文件没包含本段时不能拿它定位（会被 clamp 回旧结尾，
      // 表现就是"拖到第二段还是显示第一段结尾"）：先重拼，本轮走逐段
      const covered = (this._qc.clip?.mapped || [])
        .some((m) => Number(m.segment) === Number(s.segment));
      if (covered) {
        const g = this.globalOffsetOf(s) + (offset || 0);
        this.playhead = Math.max(0, g);
        this.playSingleAt(this._qc.clip, this.qcTimeAt(this.playhead), !this.video.paused, this.playhead);
        return;
      }
      this.quickSource(true);
    } else {
      this.quickSource();
    }
    this.current = s;
    const v = this.video;
    if (Number(v.dataset.seg) !== Number(s.segment)) {
      v.src = this.videoSrc(s);
      v.dataset.seg = String(s.segment);
    }
    this.showVideo(v);
    const t = Math.min(offset || 0, s.duration);
    // 刚换 src 时 readyState 不足，直接设 currentTime 会被浏览器静默忽略——
    // 必须等 loadedmetadata 再补定位，否则松手后播放位置和指针脱节
    const seek = () => this.seekVideo(v, t);
    if (v.readyState >= 1) seek();
    else v.addEventListener("loadedmetadata", seek, { once: true });
    // 拖动中不播放：播放会和 seek 抢解码器，画面反而更跟不上指针；
    // 暂停态下每次 seek 只解一帧，跟手得多（松手后本来就停在暂停态）
    if (!this.scrubbing && v.paused) v.play().catch(() => {});
  }

  // 按段号找索引（不依赖对象引用——segments 数组会被轮询重建）
  indexOfSeg(seg) {
    return this.segments.findIndex((x) => Number(x.segment) === Number(seg.segment));
  }

  syncPlayheadFromVideo() {
    // 拖动刮擦期间不许反向同步：视频还在追帧（位置落后指针），
    // 让 timeupdate 改写播放头就会把指针往回拽，手感就是"拖着不走"
    if (this.scrubbing) return;
    // 成片单流模式：播放头 = 流 currentTime 逆映射回全局轴（无预览段
    // 不在拼接流里，流轴比全局轴短）
    if (this.finalMode) {
      this.playhead = Math.min(this.qcGlobalAt(this.video.currentTime || 0), this.totalDuration());
      this.updateHead();
      return;
    }
    // 兜底：原生播放键开播时 current 可能尚未对齐，按 video 上的段号找
    const cur = this.current ||
      this.segments.find((x) => Number(x.segment) === Number(this.video.dataset.seg));
    if (!cur) return;
    const idx = this.indexOfSeg(cur);
    if (idx < 0) return;
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += this.segments[i].duration;
    this.playhead = acc + (this.video.currentTime || 0);
    this.updateHead();
  }

  videoSrc(s) {
    const params = new URLSearchParams({
      filename: s.filename, subfolder: s.subfolder || "h3_studio",
      type: s.type || "temp",
      // 用 mtime 做缓存指纹：文件没变就命中浏览器 HTTP 缓存（同段回看/
      // 来回切换零网络延迟）；文件重写后 mtime 变化自动失效。
      // 之前用 Date.now() 导致每次都完整重拉，是跨段卡顿的来源之一
      timestamp: s.mtime ? Math.round(s.mtime * 1000) : 0,
    });
    return api.apiURL("/view?" + params.toString());
  }

  renderTopLane(total) {
    if (!this.topLane) return;
    this.topLane.innerHTML = "";
    const t = Math.max(this.totalDuration(), 0.001);
    let acc = 0;
    for (const s of this.segments) {
      const w = ((s.duration || 0) / t) * 100;
      const enabled = StateHub.enabled.has(s.segment);
      const solo = StateHub.enabledList().length === 1 && enabled;
      const g = el("div", "h3ts-tg", this.topLane);
      g.style.left = `${(acc / t) * 100}%`;
      g.style.width = `${w}%`;
      const mk = (cls, txt, title, fn) => {
        const btn = el("button", cls, g);
        btn.textContent = txt;
        btn.title = title;
        btn.onclick = (e) => { e.stopPropagation(); fn(); };
        return btn;
      };
      mk("h3ts-enable" + (enabled ? " h3ts-on" : ""),
        enabled ? T("已启用") : T("已停用"), T("控制本轮队列是否运行这个 KSampler"),
        () => {
          if (StateHub.enabled.has(s.segment)) StateHub.enabled.delete(s.segment);
          else StateHub.enabled.add(s.segment);
          localStorage.setItem("h3studio_enabled", JSON.stringify([...StateHub.enabled]));
          applyEnabledToGraph();
          this.render();
        });
      if (enabled && solo) {
          const cur = StateHub.soloCount[s.segment] || 1;
          for (let c = 1; c <= 5; c++) {
            mk("h3ts-count" + (c === cur ? " h3ts-count-on" : ""), "×" + c,
              TF("本轮连生成 {0} 个候选", c), () => {
                StateHub.soloCount[s.segment] = c;
                localStorage.setItem("h3studio_solo", JSON.stringify(StateHub.soloCount));
                this.render();
              });
          }
      }
      acc += s.duration;
    }
  }

  // 色块底部条：确认(✓) / 种子(🔒/🎲+值) / 重做(↻)，与色块按位置对齐
  renderBotLane(total) {
    if (!this.botLane) return;
    this.botLane.innerHTML = "";
    const t = Math.max(this.totalDuration(), 0.001);
    let acc = 0;
    for (const s of this.segments) {
      const w = ((s.duration || 0) / t) * 100;
      const approved = StateHub.approved.has(s.segment);
      const mode = StateHub.seedMode[s.segment] || "random";
      const g = el("div", "h3ts-tg", this.botLane);
      g.style.left = `${(acc / t) * 100}%`;
      g.style.width = `${w}%`;
      const mk = (cls, txt, title, fn) => {
        const btn = el("button", cls, g);
        btn.textContent = txt;
        btn.title = title;
        btn.onclick = (e) => { e.stopPropagation(); fn(); };
        return btn;
      };
      mk("h3ts-approve2" + (approved ? " h3ts-ok" : ""), approved ? T("已验收") : T("确认"),
        T("确认=标记本段完成并锁定种子；再次点击取消验收并解锁回随机"),
        () => {
          if (StateHub.approved.has(s.segment)) {
            StateHub.approved.delete(s.segment);
            // 取消验收 = 这段要重新调：种子解锁回随机
            StateHub.seedMode[s.segment] = "random";
          } else {
            StateHub.approved.add(s.segment);
            StateHub.seedMode[s.segment] = "fixed";
            // 锁定种子一律以选中候选的真实生成 seed（磁盘 meta）为准：
            // 它就是上次执行实际用的值，"保存"时 prompt 不变 → 缓存命中，
            // 直接跳到汇总。记忆值/widget 当前值都可能是错的——核心的
            // control_after_generate 随机化会把 widget 改成 2^52 量级的
            // 巨大值，与候选真实 seed 脱节，导致保存时全段重采样。
            const vv = (s.variants || []).find((x) => x.selected) || (s.variants || []).at(-1);
            if (vv?.seed) {
              StateHub.seeds[s.segment] = vv.seed;
              const nn = findSamplerNode(s.segment);
              const sw = nn?.widgets?.find((x) => x.name === "seed");
              if (sw) {
                sw.value = vv.seed;
                if (sw.inputEl) sw.inputEl.value = String(vv.seed);
              }
            } else if (StateHub.seeds[s.segment] === undefined) {
              const nn = findSamplerNode(s.segment);
              const sw = nn?.widgets?.find((x) => x.name === "seed");
              if (sw && sw.value != null) StateHub.seeds[s.segment] = sw.value;
            }
          }
          localStorage.setItem("h3studio_approved", JSON.stringify([...StateHub.approved]));
          localStorage.setItem("h3studio_seedmode", JSON.stringify(StateHub.seedMode));
          localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
          applySeedLockToGraph();
          this.render();
        });
      mk("h3ts-seedmode" + (mode === "fixed" ? " h3ts-seedmode-fixed" : ""),
        "🎲",
        "掷骰子：立即换一个随机种子（随机模式下生成时也会自动换）",
        () => {
          const v = Math.floor(Math.random() * 0xffffffff);
          StateHub.seeds[s.segment] = v;
          delete StateHub.manualSeeds[s.segment];
          localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
          const nn = findSamplerNode(s.segment);
          const sw = nn?.widgets?.find((x) => x.name === "seed");
          if (sw) {
            sw.value = v;
            if (sw.inputEl) sw.inputEl.value = String(v);
          }
          this.render();
        });
      mk("h3ts-lock" + (mode === "fixed" ? " h3ts-seedmode-fixed" : ""),
        mode === "fixed" ? "🔒" : "🔓",
        mode === "fixed" ? T("种子已锁定：值不变、可复现。点击解锁")
                         : T("种子未锁定：每次生成自动换新。点击锁定当前种子"),
        () => {
          const next = mode === "fixed" ? "random" : "fixed";
          StateHub.seedMode[s.segment] = next;
          if (next === "fixed") {
            // 锁定时记住当前值：上次实际生成记录 > 节点当前值
            if (StateHub.seeds[s.segment] === undefined) {
              const nn = findSamplerNode(s.segment);
              const sw = nn?.widgets?.find((x) => x.name === "seed");
              if (sw && sw.value != null) StateHub.seeds[s.segment] = sw.value;
            }
            localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
          }
          localStorage.setItem("h3studio_seedmode", JSON.stringify(StateHub.seedMode));
          applySeedLockToGraph();
          this.render();
        });
      // 种子输入框常驻：固定模式灰色禁用；随机模式可输入（下一次生成用一次）
      {
        const sv = el("input", "h3ts-seedval" + (mode === "fixed" ? " h3ts-seed-locked" : ""), g);
        const nn = findSamplerNode(s.segment);
        const sw = nn?.widgets?.find((x) => x.name === "seed");
        sv.value = String(StateHub.seeds[s.segment] ?? StateHub.manualSeeds[s.segment] ?? sw?.value ?? "");
        sv.onclick = (e) => e.stopPropagation();
        if (mode === "fixed") {
          sv.disabled = true;
          sv.title = T("种子已锁定（🔒）：解锁后可编辑");
        } else {
          sv.title = T("输入种子并回车：下一次生成使用它一次，之后恢复自动随机");
          sv.onchange = () => {
            const v = parseInt(sv.value, 10);
            if (Number.isFinite(v)) {
              StateHub.manualSeeds[s.segment] = v;
              if (sw) {
                sw.value = v;
                if (sw.inputEl) sw.inputEl.value = String(v);
              }
            }
          };
        }
      }
      mk("h3ts-reroll2", "↻", T("本段单独再生成 1 个新候选（种子换新）"),
        () => rerollSegment(s.segment));
      mk("h3ts-reroll2", "⏭", T("从此段起（含）到最后一段，全部依次重做：\n"
        + "后续段的上下文来自本段，本段换了候选后它们必须跟着重做才有衔接"),
        () => cascadeReroll(s.segment));
      acc += s.duration;
    }
  }

  renderVariantLane(total) {
    if (!this.variantsLane) return;
    const t = Math.max(this.totalDuration(), 0.001);
    const liveKeys = new Set();
    let acc = 0;
    for (const s of this.segments) {
      const w = ((s.duration || 0) / t) * 100;
      // 候选轨分组/卡片全部复用：以前每次都 innerHTML 清空重建，候选缩略图
      // 是 <video>，重建 = 重新建解码器 + 重新拉流，播放中每次轮询都抖一下
      let g = this.vgMap.get(s.segment);
      if (!g) { g = el("div", "h3ts-vg", this.variantsLane); this.vgMap.set(s.segment, g); }
      g.style.left = `${(acc / t) * 100}%`;
      g.style.width = `${w}%`;
      for (const v of s.variants || []) {
        const key = `${s.segment}:${v.variant}`;
        liveKeys.add(key);
        let c = this.vcardMap.get(key);
        // 预览"有/无"变化时卡片结构会变（占位 ↔ <video>），直接重建这一张
        if (c && !!c.th !== !!(v.preview_exists && v.preview_file)) {
          c.card.remove();
          this.vcardMap.delete(key);
          c = undefined;
        }
        if (!c) {
          const card = el("div", "h3ts-vcard", g);
          let th = null;
          if (v.preview_exists && v.preview_file) {
            // 候选缩略图：temp/h3_studio 下的 mp4 首帧（/view 支持 Range）
            th = el("video", "h3ts-vthumb", card);
            th.muted = true; th.preload = "metadata"; th.playsInline = true;
          } else {
            const ph = el("span", "h3ts-vthumb h3ts-vph", card);
            ph.textContent = T("无预览");
          }
          const selBtn = el("button", "h3ts-vsel", card);
          const del = el("span", "h3ts-vchip-del", card);
          del.textContent = "×";
          del.title = T("删除该候选");
          c = { card, th, selBtn, del };
          this.vcardMap.set(key, c);
        }
        const { card, th, selBtn, del } = c;
        // 缩略图 src 只在文件真的变了才换：mtime 做缓存指纹。旧代码把
        // Date.now() 塞进 timestamp，每次都当新文件整段重拉
        if (th && th.dataset.mtime !== String(v.mtime || 0)) {
          th.dataset.mtime = String(v.mtime || 0);
          th.src = api.apiURL("/view?" + new URLSearchParams({
            filename: v.preview_file, subfolder: OUTPUT_SUBFOLDER,
            type: "temp", timestamp: Math.round((v.mtime || 0) * 1000),
          }).toString());
        }
        // 上一轮遗留的候选（生成于本轮开始之前）标红提示
        const isOld = StateHub.batchStart > 0 && (v.mtime || 0) * 1000 < StateHub.batchStart;
        card.className = "h3ts-vcard"
          + (v.selected ? " h3ts-vcard-sel" : "")
          + (isOld ? " h3ts-vcard-old" : "");
        card.title = isOld ? T("上一轮留下的候选") : "";
        selBtn.textContent = v.selected ? "✓" : String(v.variant);
        selBtn.title = v.selected ? T("当前主轨道画面") : TF("切换到候选 {0} 为主轨道画面", v.variant);
        const doSelect = async () => {
          if (v.selected) { this.previewAt(s, 0); return; }
          const r = await api.fetchApi("/h3_studio/select_variant", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ segment: s.segment, variant: v.variant }),
          });
          if (r.ok) {
            await StateHub.refreshNow?.(); // 等最新选中信息到位再预览
            this.previewAt(s, 0);
          } else alert(T("切换选中失败"));
        };
        selBtn.onclick = (e) => { e.stopPropagation(); doSelect(); };
        card.onclick = doSelect;
        del.onclick = async (e) => {
          e.stopPropagation();
          if (!confirm(TF("删除段 {0} 的候选 v{1}？", s.segment, v.variant))) return;
          const r = await api.fetchApi("/h3_studio/delete_variant", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ segment: s.segment, variant: v.variant }),
          });
          if (r.ok) StateHub.refreshNow?.();
        };
      }
      // 本段已删除的候选：移除对应卡片
      const prefix = `${s.segment}:`;
      for (const [key, c] of [...this.vcardMap]) {
        if (!key.startsWith(prefix) || liveKeys.has(key)) continue;
        c.card.remove();
        this.vcardMap.delete(key);
      }
      acc += s.duration;
    }
    // 已不存在的段：移除分组
    for (const [seg, g] of [...this.vgMap]) {
      if (this.segments.some((x) => Number(x.segment) === Number(seg))) continue;
      g.remove();
      this.vgMap.delete(seg);
    }
  }

  updateHead() {
    const total = Math.max(this.totalDuration(), 0.001);
    this.head.style.left = `${Math.min(100, (this.playhead / total) * 100)}%`;
    this.timeLabel.textContent = `${this.playhead.toFixed(1)}s / ${this.totalDuration().toFixed(1)}s`;
  }

  setSegments(segments) {
    this.segments = segments;
    this.render();
  }
}

/* ============================ shared state ============================ */

const StateHub = {
  segments: [],
  listeners: [],
  approved: new Set(JSON.parse(localStorage.getItem("h3studio_approved") || "[]")),
  staleFrom: Number(localStorage.getItem("h3studio_stale_from") || Infinity),
  refreshNow: null,
  // 每段的启用开关（控制本轮队列跑哪些 KSampler）；默认只启用第 1 段
  enabled: (() => {
    const raw = localStorage.getItem("h3studio_enabled");
    return raw === null ? new Set([1]) : new Set(JSON.parse(raw));
  })(),
  soloCount: JSON.parse(localStorage.getItem("h3studio_solo") || "{}"),
  // 本轮生成开始的时间戳（ms）；早于它的候选是上一轮遗留，标红显示
  batchStart: Number(localStorage.getItem("h3studio_batch_start") || 0),
  // 每段种子模式：random=每次生成换种子；fixed=锁定种子（可复现）
  seedMode: JSON.parse(localStorage.getItem("h3studio_seedmode") || "{}"),
  // 历史遗留的 0 种子（旧版空值修复的产物）视为无效，加载时清除
  seeds: (() => {
    const s = JSON.parse(localStorage.getItem("h3studio_seeds") || "{}");
    for (const k of Object.keys(s)) {
      if (s[k] === 0 || s[k] === null || s[k] === undefined) delete s[k];
    }
    return s;
  })(),
  // 随机模式下手动输入的种子：下一次生成使用一次，用后即删
  manualSeeds: {},
  chain: null, // {steps:[segIdx,...], i:0}
  enabledList() {
    const known = new Set(this.segments.map((s) => s.segment));
    return [...this.enabled].filter((x) => known.has(x)).sort((a, b) => a - b);
  },
  start() {
    const refresh = async () => {
      if (document.hidden) return; // no polling in a background tab
      try {
        const r = await api.fetchApi("/h3_studio/state");
        if (r.ok) {
          const data = await r.json();
          const disk = data.segments || [];
          // 段落 = 画布上全部分段节点 ∪ 磁盘已有段。未生成的段也显示，
          // 用户才能在生成前做启用/数量选择
          const byIdx = new Map(disk.map((x) => [x.segment, x]));
          for (const n of (app?.graph?._nodes || [])) {
            if (n.type !== SAMPLER_NODE) continue;
            const iw = n.widgets?.find((x) => x.name === "segment_index");
            const idx = iw ? Number(iw.value) : null;
            if (idx == null || byIdx.has(idx)) continue;
            const sec = Number(n.widgets?.find((x) => x.name === "seconds")?.value) || 6;
            byIdx.set(idx, {
              segment: idx, variants: [], selected: null,
              frames: 0, duration: sec, context_frames: 0,
              preview_exists: false, filename: "", subfolder: "h3_studio",
              type: "temp", mtime: 0,
            });
          }
          this.segments = [...byIdx.values()].sort((a, b) => a.segment - b.segment);
          // segments 数组每轮重建；播放器里记着的"当前段"是旧对象引用，
          // 必须按段号重新映射，否则指针计算累加全长（指针跑飞）、
          // 续播找不到当前段（从头循环第一段）
          const tl = StateHub.timeline;
          if (tl?.current) {
            tl.current = this.segments.find(
              (x) => Number(x.segment) === Number(tl.current.segment)) || null;
          }
          this.listeners.forEach((fn) => fn(this.segments));
            applyEnabledToGraph();
            applySeedLockToGraph();
          // autogrow 参考槽位修剪：核心会随保存/加载重新展开多余的空槽，
          // 跟随轮询幂等修剪（切工作流标签后 graph 也会被覆盖到）
          for (const n of app?.graph?._nodes || []) {
            if (n.type === SAMPLER_NODE) pruneAutogrowInputs(n);
            if (n.type === TIMELINE_NODE) normalizeTimelineSlots(n);
            // 坏值自愈挂进轮询：工作流 loadGraph 不走 onNodeCreated，
            // 只在 setup 时修一次会漏掉后加载/切换标签的节点
            if ([SAMPLER_NODE, "H3StudioMediaImport", TIMELINE_NODE, "H3StudioAssemble"].includes(n.type)) {
              healWidgets(n);
            }
          }
          window.__h3tsLastPrune = Date.now();
        }
      } catch (e) { /* server not ready */ }
    };
    this.refreshNow = refresh;
    setInterval(refresh, 2500);
    // chain 残留自愈：取消落在链步空档（上一步刚完、下一步 700ms 后才入队）
    // 时后端无任务可中断，不发 execution_interrupted，chain 会卡死所有生成
    // 入口。后端持续空闲且 5s 内没有新入队 → 判定残留，自动清理。
    setInterval(async () => {
      if (!StateHub.chain || document.hidden) return;
      if (Date.now() - (StateHub.__lastQueueAt || 0) < 5000) return;
      if (await backendIdle()) {
        StateHub.chain = null;
        applyEnabledToGraph();
        StateHub.timeline?.setStatus(T("⏸ 上一个任务已停止（清理残留状态）"));
        setTimeout(() => StateHub.timeline?.setStatus(""), 4000);
      }
    }, 4000);
    for (const ev of ["execution_success", "execution_error", "execution_interrupted"]) {
      api.addEventListener(ev, () => setTimeout(refresh, 500));
    }
    refresh();
  },
};

/* ========================= generation control ========================= */

function samplerNodesByIndex() {
  const map = new Map();
  for (const n of app.graph?._nodes || []) {
    if (n.type !== SAMPLER_NODE) continue;
    const w = n.widgets?.find((x) => x.name === "segment_index");
    if (w) map.set(Number(w.value), n);
  }
  return map;
}

// 启用开关同步到画布：未启用的 KSampler 整体 bypass（mode 4），
// bypass 的节点不会执行，其磁盘候选保持原样
function applyEnabledToGraph() {
  const enabled = new Set(StateHub.enabledList());
  for (const [idx, node] of samplerNodesByIndex()) {
    const want = enabled.has(idx) ? 0 : 4; // 0=ALWAYS 4=BYPASS
    if (node.mode !== want) node.mode = want;
  }
  app.graph?.setDirtyCanvas(true, false);
}

// KSampler 节点上的 seed 控件与时间轴锁定状态同步：🔒固定=置灰不可编辑
function applySeedLockToGraph() {
  for (const [idx, node] of samplerNodesByIndex()) {
    const sw = node.widgets?.find((w) => w.name === "seed");
    const fixed = StateHub.seedMode[idx] === "fixed";
    if (sw && sw.disabled !== fixed) sw.disabled = fixed;
  }
  app.graph?.setDirtyCanvas(true, false);
}

function runChainStep() {
  const ch = StateHub.chain;
  if (!ch) return;
  if (ch.i >= ch.steps.length) {
    StateHub.chain = null;
    StateHub.timeline?.setStatus(T("✓ 候选生成完成"));
    StateHub.refreshNow?.();
    return;
  }
  const seg = ch.steps[ch.i];
  StateHub.timeline?.setStatus(TF("⚙ 正在生成段 {0} 候选（{1}/{2}）…", seg, ch.i + 1, ch.steps.length), true);
  if (ch.bypassBelow !== undefined) {
    // 级联重做（⏭）：起始段之前全部 bypass——否则整图排队会从第 1 段
    // 开始重跑。每步重新应用（applyEnabledToGraph 会按开关恢复启用态，
    // 必须覆盖回去）；链条终态的 applyEnabledToGraph 负责最终恢复
    for (const [idx, n] of samplerNodesByIndex()) {
      const want = idx >= ch.bypassBelow ? 0 : 4;
      if (n.mode !== want) n.mode = want;
    }
    app.graph?.setDirtyCanvas(true, false);
  } else if (ch.steps.length === 1) {
    // 单段模式才 bypass 其它段；多段链式必须保持整图不动——
    // mode 反复改写会让所有段的执行缓存失效，固定种子也会被强制重跑
    applySoloBypass(seg);
  } else {
    applyEnabledToGraph();
  }
  const gn = findSamplerNode(seg);
  if (!gn) {
    StateHub.chain = null;
    StateHub.timeline?.setStatus(TF("✗ 找不到段 {0} 的分段节点", seg));
    return;
  }
  if (variantFull(seg)) {
    // 排队前拦截：候选满时后端要等采样+解码跑完才报错，白烧一次 GPU
    StateHub.chain = null;
    applyEnabledToGraph();
    StateHub.timeline?.setStatus(TF("✗ 段 {0} 候选已满（{1}/{2}）——先删除部分备选再生成", seg, MAX_VARIANTS, MAX_VARIANTS), true);
    return;
  }
  if (gn.h3tsHealSeed) gn.h3tsHealSeed();
  const sw = gn.widgets.find((w) => w.name === "seed");
  // ⚡生成/↻重做是显式的"要新候选"请求：一律换新种子。固定种子若在这里
  // 生效，连生成 ×N 会产出 N 个完全相同的候选（且与上一轮重复）——
  // 固定种子只在原生 Run 里生效（queuePrompt 兜底会写回记忆值保缓存命中）。
  if (StateHub.manualSeeds?.[seg] !== undefined) {
    sw.value = StateHub.manualSeeds[seg];
    delete StateHub.manualSeeds[seg];
  } else {
    sw.value = Math.floor(Math.random() * 0xffffffff);
  }
  if (sw.inputEl) sw.inputEl.value = String(sw.value);
  StateHub.seeds[seg] = sw.value;
  localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
  StateHub.__lastQueueAt = Date.now(); // 供空闲自愈判断"刚入队"
  app.queuePrompt(0, 1);
}

// 单步执行期间只让当前段启用，其它全部 bypass；
// 结束后按启用开关恢复。
function applySoloBypass(seg) {
  for (const [idx, node] of samplerNodesByIndex()) {
    const want = idx === seg ? 0 : 4;
    if (node.mode !== want) node.mode = want;
  }
  app.graph?.setDirtyCanvas(true, false);
}

// 已验收段的 seed 对齐磁盘选中候选的真实生成 seed。已验收段靠
// "prompt 与上次执行一致 → 缓存命中"来跳过采样；核心的
// control_after_generate 随机化会改写 widget seed，一旦脱节，
// 点保存就会全段重采样（表象 = "保存却从头开始生成"）
function alignApprovedSeeds() {
  for (const s of StateHub.segments) {
    if (!StateHub.approved.has(s.segment)) continue;
    const vv = (s.variants || []).find((x) => x.selected);
    if (!vv?.seed) continue;
    StateHub.seeds[s.segment] = vv.seed;
    const gn = findSamplerNode(s.segment);
    const sw = gn?.widgets?.find((x) => x.name === "seed");
    if (sw && Number(sw.value) !== Number(vv.seed)) {
      sw.value = vv.seed;
      if (sw.inputEl) sw.inputEl.value = String(vv.seed);
    }
  }
  localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
}

// 时间轴"生成后保存成片"开关是否真的管得到这次执行：
//   后端靠 latent dict 里的 h3ts_auto_save 判断，而这个标记只有"汇总节点的
//   timeline_latent 接在时间轴输出上"时才会带过去。接错（接了某一段的
//   latent / 没接）时后端拿不到标记，只能按汇总节点自己的 save_video 走
//   —— 表现就是"时间轴上勾掉了，生成完还是自动出了成片"。
function timelineAutoSaveWiring() {
  const tl = (app.graph?._nodes || []).find((n) => n.type === TIMELINE_NODE);
  const asm = (app.graph?._nodes || []).find((n) => n.type === "H3StudioAssemble");
  if (!tl || !asm) return null;
  const w = findNodeWidget(tl, "auto_save");
  const inp = (asm.inputs || []).find((i) => i.name === "timeline_latent");
  const link = inp && inp.link != null ? app.graph?.links?.[inp.link] : null;
  const src = link ? app.graph?.getNodeById?.(link.origin_id) : null;
  return {
    value: !!w?.value,
    wired: !!src && src.type === TIMELINE_NODE,
    hasAssembler: true,
  };
}

let _h3tsWiringWarned = false;
function warnIfAutoSaveNotWired() {
  const st = timelineAutoSaveWiring();
  if (!st || _h3tsWiringWarned) return st;
  if (!st.wired) {
    _h3tsWiringWarned = true;
    console.warn("[H3 Timeline Long Videos] 汇总节点的 timeline_latent 没接在时间轴输出上。"
      + "开关仍然有效（后端会直接读 prompt 里时间轴节点的值兜底），但建议把时间轴输出"
      + "接到汇总输入：接线后开关是靠 latent 传递的，语义更明确。");
    StateHub.timeline?.setStatus(
      T("⚠ 汇总节点没接时间轴输出（开关仍生效，但建议接上）"), true);
    setTimeout(() => StateHub.timeline?.setStatus(""), 8000);
  }
  return st;
}

// “生成后保存成片 = 关”时，这次生成**整条汇总尾巴都不进执行图**：
//   汇总节点 + 它下游的所有节点（CreateVideo / SaveVideo / VHS…）一起 bypass。
//   只 bypass 汇总是不够的 —— 下游因为拿不到输入会让整个 prompt 校验失败；
//   而只让后端"瞬间返回"又白占一次调度。整条尾巴跳过才是"这次不走汇总"。
// 图里还有时间轴/媒体导入这些输出节点，所以 bypass 掉汇总不会导致
// "prompt 没有输出节点"被队列拒绝。
// 入队后立刻还原（graphToPrompt 在 queuePrompt 内部同步跑完）。
let _h3tsAsmBypass = null;

function _linkById(lid) {
  const links = app.graph?.links;
  return typeof links?.get === "function" ? links.get(lid) : links?.[lid];
}

// 汇总节点下游的所有节点（BFS，跨层：汇总 → CreateVideo → SaveVideo）
function _downstreamNodes(node) {
  const out = [], seen = new Set(), queue = [node];
  while (queue.length) {
    const cur = queue.shift();
    for (const o of cur.outputs || []) {
      for (const lid of o.links || []) {
        const link = _linkById(lid);
        if (!link) continue;
        const t = app.graph?.getNodeById?.(link.target_id);
        if (!t || seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
        queue.push(t);
      }
    }
  }
  return out;
}

function restoreAsmAutoBypass() {
  const h = _h3tsAsmBypass;
  _h3tsAsmBypass = null;
  if (!h || !h.entries?.length) return;
  let touched = false;
  for (const { node, prev } of h.entries) {
    if (!node || node.removed) continue;
    if (node.mode === 4) { node.mode = prev; touched = true; }
  }
  if (touched) app.graph?.setDirtyCanvas(true, false);
}

function bypassAssemblerForThisRun() {
  restoreAsmAutoBypass(); // 上一轮万一没还原，先收干净
  const st = timelineAutoSaveWiring();
  if (!st || st.value) return 0;               // 开关开着 / 没有时间轴 → 不动
  const asm = (app.graph?._nodes || []).find((n) => n.type === "H3StudioAssemble");
  if (!asm) return 0;
  // 已经 BYPASS(4)/NEVER(2) 的节点不再动，避免覆盖用户自己的设置
  const targets = [asm, ..._downstreamNodes(asm)].filter((n) => n && n.mode !== 4 && n.mode !== 2);
  if (!targets.length) return 0;
  _h3tsAsmBypass = { entries: targets.map((n) => ({ node: n, prev: n.mode })) };
  for (const n of targets) n.mode = 4; // 4 = BYPASS：不进执行图
  app.graph?.setDirtyCanvas(true, false);
  setTimeout(restoreAsmAutoBypass, 30000); // 兜底：队列被拒/事件丢失也不留在 bypass
  if (!StateHub.__asmSkipLogged) {
    StateHub.__asmSkipLogged = true;
    console.info(`[H3 Timeline Long Videos] 生成后保存成片=关：本次跳过汇总及其下游节点`
      + `（共 ${targets.length} 个，含 ${targets.map((n) => n.type).join("、")}）。`
      + "要出片请点时间轴上的“💾保存成片”。");
  }
  return targets.length;
}

// 取/设节点上的某个 widget 值（布尔控件要同时同步 inputEl）
function findNodeWidget(node, name) {
  return node?.widgets?.find((w) => w.name === name);
}
function setNodeWidgetValue(node, name, val) {
  const w = findNodeWidget(node, name);
  if (!w) return false;
  w.value = val;
  if (w.inputEl) {
    if ("checked" in w.inputEl) w.inputEl.checked = !!val;
    else w.inputEl.value = String(val);
  }
  return true;
}

// 保存成片：临时 bypass 所有分段采样器，让队列里只剩汇总节点 ——
// 按各段磁盘上选中的候选直接解码拼接写盘，完全不重新采样。
// 不依赖执行缓存（重启后第一次保存也能秒级直达汇总）。
// 关键点：把"生成后保存成片"（时间轴 auto_save）与"保存视频"（汇总 save_video）
// 临时置 true —— 否则用户在时间轴上关掉开关时，这个按钮会什么都不写。
function queueFinalOnly() {
  const samplers = [...samplerNodesByIndex().values()];
  if (!samplers.length) { alert(T("画布上没有分段节点")); return; }
  if (!StateHub.segments.some((s) => s.preview_exists || (s.variants || []).some((v) => v.selected))) {
    if (!confirm(T("磁盘上还没有任何段候选，汇总可能报错。继续？"))) return;
  }
  const tlNode = (app.graph?._nodes || []).find((n) => n.type === TIMELINE_NODE);
  const asmNode = (app.graph?._nodes || []).find((n) => n.type === "H3StudioAssemble");
  const snapshot = samplers.map((n) => [n, n.mode]);
  const prevTl = findNodeWidget(tlNode, "auto_save")?.value;
  const prevAsm = findNodeWidget(asmNode, "save_video")?.value;
  restoreAsmAutoBypass(); // 上一次生成临时 bypass 的汇总节点先放开，否则保存会被跳过
  let restored = false;
  const restoreWidgets = () => {
    if (restored) return;
    restored = true;
    for (const [n, m] of snapshot) if (!n.removed) n.mode = m;
    if (prevTl !== undefined) setNodeWidgetValue(tlNode, "auto_save", prevTl);
    if (prevAsm !== undefined) setNodeWidgetValue(asmNode, "save_video", prevAsm);
  };
  const finish = (ok, msg) => {
    restoreWidgets();
    StateHub.timeline?.setStatus(T(msg), !ok);
    setTimeout(() => StateHub.timeline?.setStatus(""), 5000);
  };
  // 三种终态都要恢复 bypass/widget 快照（once 只对该事件生效一次，多挂兜底）；
  // 再挂一个超时兜底：队列被拒/事件丢失时也不把开关永久留在"开"的状态。
  api.addEventListener("execution_success", () => finish(true, "✓ 成片已保存"), { once: true });
  api.addEventListener("execution_error", () => finish(false, "✗ 保存失败：看控制台报错"), { once: true });
  api.addEventListener("execution_interrupted", () => finish(false, "已取消保存"), { once: true });
  setTimeout(restoreWidgets, 10 * 60 * 1000);
  // 显式打开保存（不改变用户原设置：跑完 restore 会还原）
  setNodeWidgetValue(tlNode, "auto_save", true);
  setNodeWidgetValue(asmNode, "save_video", true);
  for (const n of samplers) n.mode = 4; // 4 = BYPASS
  StateHub.timeline?.setStatus(T("⏳ 保存成片：按当前选择拼接（不重新生成）…"), true);
  // 入队后立刻还原开关：graphToPrompt 在 queuePrompt 内部同步跑完，值已经
  // 进了这次 prompt。以前等 execution_success 才还原 —— 事件一丢（取消、
  // 后端异常、刷新页面）开关就永久留在"开"，下一次普通生成会莫名其妙多写
  // 一份成片，而画布上的勾选状态还是"关"，看起来就是"没勾也自动保存了"。
  Promise.resolve(app.queuePrompt(0, 1))
    .catch((e) => console.warn("[H3 Timeline Long Videos] 保存成片入队失败：", e))
    .finally(() => setTimeout(restoreWidgets, 0));
}

// 从 fromSeg 起（含）到最后一段依次重做：链式模式整图不 bypass，
// 每段换新种子各生成 1 个候选，前段刚生成的选中候选即下一段上下文。
// 该段起的验收状态一并清除——旧验收对应的上下文已失效，留着只会
// 让"保存"错误地命中旧缓存。
async function cascadeReroll(fromSeg) {
  if (!(await checkChainOrStale())) return;
  const last = Math.max(...StateHub.segments.map((s) => s.segment));
  const steps = [];
  for (let i = fromSeg; i <= last; i++) {
    if (findSamplerNode(i)) steps.push(i);
  }
  if (!steps.length) {
    alert(TF("段 {0} 之后没有可重做的分段节点", fromSeg));
    return;
  }
  const full = steps.filter((s) => variantFull(s));
  if (full.length) {
    alert(TF("段 {0} 的候选已满（{1}/{2}）——请先删除部分备选再重做", full.join(", "), MAX_VARIANTS, MAX_VARIANTS));
    return;
  }
  if (!confirm(TF("从段 {0} 起到段 {1} 共 {2} 段将依次重做（各生成 1 个新候选）。\n这些段的确认状态会被清除，已有候选保留可回退。继续？", fromSeg, last, steps.length))) return;
  for (const s of steps) {
    StateHub.approved.delete(s);
    StateHub.seedMode[s] = "random";
  }
  localStorage.setItem("h3studio_approved", JSON.stringify([...StateHub.approved]));
  localStorage.setItem("h3studio_seedmode", JSON.stringify(StateHub.seedMode));
  applySeedLockToGraph();
  markBatchStart();
  StateHub.chain = { steps, i: 0, bypassBelow: fromSeg };
  runChainStep();
}

async function startGenerate() {
  if (!(await checkChainOrStale())) return;
  alignApprovedSeeds();
  // 链式/单段生成前的整体预检：任一待生成段候选已满，直接提示，
  // 不让链条跑到一半才在时间轴上卡住
  const pending = (StateHub.enabledList().filter((s) => !StateHub.approved.has(s)))
    .filter((s) => variantFull(s));
  if (pending.length) {
    alert(TF("段 {0} 的候选已满（{1}/{2}）——请先在时间轴上删除部分备选再生成", pending.join(", "), MAX_VARIANTS, MAX_VARIANTS));
    return;
  }
  // 已验收（确认）的段跳过：种子不再变、缓存命中，只有未验收段真正生成
  const list = StateHub.enabledList().filter((s) => !StateHub.approved.has(s));
  if (!list.length) {
    // 全部段已验收：直接跑一遍队列——各段缓存命中，只有汇总拼接干活
    StateHub.timeline?.setStatus(T("全部段已验收，直接汇总保存…"), true);
    markBatchStart();
    app.queuePrompt(0, 1);
    return;
  }
  let steps;
  if (list.length === 1) {
    const count = Math.max(1, Math.min(5, StateHub.soloCount[list[0]] || 1));
    steps = Array(count).fill(list[0]);
  } else {
    steps = list; // 链式：每段 1 个候选，按序衔接
  }
  markBatchStart();
  StateHub.chain = { steps, i: 0 };
  runChainStep();
}

/* ============================ segment node ============================ */

function designSegmentNode(node) {
  ensureCss();
  node.color = "#22303c";
  node.bgcolor = "#1b242e";
  node.size = [360, 1180];
  node.min_size = [360, 600];
  node.resizable = true;

  // ---- one flex body widget ----
  // prompt / negative_prompt split the text space at 1.7 : 1 (prompt is 70%
  // taller); the video preview is not flexed — it sizes to the 16:9 frame and
  // hugs the node bottom, shrinking only when the node is dragged very short
  // so it can never overflow the node bounds. Flexbox makes the stack exactly
  // fill the space above the result footer at ANY node height. The native
  // prompt/negative widgets stay in the widgets list
  // as hidden data carriers so their values still serialize with the
  // workflow; the textareas below drive them.
  const body = el("div", "h3ts-body");
  const pBlock = el("div", "h3ts-flex-block h3ts-prompt-block", body);
  el("span", "h3ts-flex-label", pBlock).textContent = T("提示词 Prompt");
  const pText = el("textarea", "h3ts-flex-text", pBlock);
  pText.placeholder = T("本段画面描述。参考媒体用 <Picture 1> / <Video 1> / <Audio 1> 标签引用");
  pText.spellcheck = false;
  const nBlock = el("div", "h3ts-flex-block h3ts-neg-block", body);
  el("span", "h3ts-flex-label", nBlock).textContent = T("反向提示词 Negative");
  const nText = el("textarea", "h3ts-flex-text", nBlock);
  nText.placeholder = T("负面提示…");
  nText.spellcheck = false;
  const wrap = el("div", "h3ts-seg-preview", body);
  const video = el("video", "", wrap);
  video.playsInline = true;
  video.muted = true;
  video.loop = true;
  video.controls = true;
  const bodyWidget = node.addDOMWidget("segment_body", "", body, { serialize: false });
  // FIXED graph-unit height. A computeSize makes the frontend treat this as a
  // plain fixed-height widget (computedHeight) instead of a flexible one, so
  // nothing is re-measured or redistributed when the canvas zoom changes —
  // the root cause of the "node height follows canvas zoom" drift.
  const BODY_H = 780;
  bodyWidget.computeSize = () => [node.size[0], BODY_H];
  node.h3tsPreviewVideo = video;
  // 节点内预览跟随本节点 segment_index 对应段的选中候选：页面刷新/
  // 工作流载入后不再空白(之前只在 executed 事件填充，刷新后一直是
  // 黑屏直到下次生成)；切换候选、确认其它候选也会随之更新
  const fillNodePreview = () => {
    const segW = node.widgets?.find((x) => x.name === "segment_index");
    const seg = StateHub.segments.find((s) => Number(s.segment) === Number(segW?.value));
    if (!seg?.preview_exists || seg.mtime === node.h3tsPreviewMtime) return;
    node.h3tsPreviewMtime = seg.mtime;
    video.src = api.apiURL("/view?" + new URLSearchParams({
      filename: seg.filename, subfolder: seg.subfolder || "h3_studio",
      type: seg.type || "temp", timestamp: Math.round((seg.mtime || 0) * 1000),
    }).toString());
  };
  StateHub.listeners.push(() => fillNodePreview());
  setTimeout(fillNodePreview, 600);
  node.h3tsPreviewMtime = 0;
  node.h3tsProgress = null; // {value, max}

  // ---- custom body drawing ----
  body.style.height = BODY_H + "px";
  const origDraw = node.onDrawBackground;
  node.onDrawBackground = function (ctx) {
    if (origDraw) origDraw.apply(this, arguments);
    const W = this.size[0];

    // media slot labels are rendered by the ComfyUI frontend itself; drawing
    // our own colored band labels here doubled them after the frontend update.

    // progress / result footer
    const fy = this.size[1] - 26;
    ctx.save();
    ctx.fillStyle = "#0e141a";
    ctx.beginPath();
    ctx.roundRect(8, fy, W - 16, 18, 4);
    ctx.fill();
    const p = this.h3tsProgress;
    if (p && p.max > 0) {
      const frac = Math.max(0, Math.min(1, p.value / p.max));
      ctx.fillStyle = "#3fa65c";
      ctx.beginPath();
      ctx.roundRect(8, fy, (W - 16) * frac, 18, 4);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(TF("结果{0}", this.h3tsSegmentIndex ?? "?"), 14, fy + 13);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(frac * 100)}%`, W - 14, fy + 13);
    } else {
      ctx.fillStyle = "#9fb3c8";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(TF("结果{0} · 待运行", this.h3tsSegmentIndex ?? "?"), 14, fy + 13);
      ctx.textAlign = "right";
      ctx.fillText(TF("段 {0}", this.h3tsSegmentIndex ?? "?"), W - 14, fy + 13);
    }
    ctx.restore();
  };

  // prompt / negative_prompt: the native widgets stay as hidden data carriers
  // (the DOM body owns the visible textareas); values serialize unchanged.
  const pw = node.widgets?.find((w) => w.name === "prompt");
  const nw = node.widgets?.find((w) => w.name === "negative_prompt");
  // The new Vue frontend converts multiline text widgets into DOM widgets:
  // their layout height comes from computeLayoutSize() (options.getMinHeight /
  // getMaxHeight, falling back to a default minHeight of 50px), and neither
  // w.draw nor w.computeSize is consulted. Without zeroing the layout height
  // and hiding the element, the native textarea renders at full DOM height
  // after a cold start / workflow load — covering the sampler widgets and
  // stretching a dead band past the node bottom. The conversion happens some
  // time after onNodeCreated (while loading the workflow) and REPLACES both
  // the widget object and its options, so keep retrying until the zeroed
  // layout height and the hidden element are confirmed on the live widget.
  const killDomLayout = (w, tries = 60) => {
    if (!w) return;
    if (w.options) {
      w.options.getMinHeight = () => 0;
      w.options.getMaxHeight = () => 0;
      w.options.getHeight = () => 0;
    }
    // the element may only be attached later; also trap the property so any
    // element assigned later on this same object is hidden immediately
    for (const key of ["element", "domElement"]) {
      try {
        const desc = Object.getOwnPropertyDescriptor(w, key);
        if (desc && !desc.configurable) continue;
        let cur = desc?.value;
        const hide = (x) => { if (x) x.style.display = "none"; };
        hide(cur);
        Object.defineProperty(w, key, {
          configurable: true,
          get: () => cur,
          set: (x) => { cur = x; hide(x); },
        });
      } catch (e) {}
    }
    if (tries > 0) {
      setTimeout(() => {
        const cur = node.widgets?.find((x) => x && x.name === w.name);
        if (!cur) return;
        const curEl = cur.element || cur.domElement;
        const ok = cur.options?.getMinHeight?.() === 0 && (!curEl || curEl.style.display === "none");
        if (!ok) killDomLayout(cur, tries - 1);
      }, 250);
    }
  };
  // hide the native text widgets and keep them as data carriers; the flex
  // textareas read/write their value so serialization is unchanged. NOTE: in
  // the new Vue frontend w.value is a non-configurable reactive property —
  // redefining it throws "Cannot redefine property: value" and kills node
  // creation, so the bridge only defineProperty's when it is safe and falls
  // back to event-driven two-way sync otherwise.
  const bridge = (w, ta) => {
    if (!w) return;
    w.draw = function () {};
    w.computeSize = () => [node.size[0], -4];
    killDomLayout(w);
    ta.value = w.value ?? "";
    const d = Object.getOwnPropertyDescriptor(w, "value");
    if (d?.configurable || !d) {
      let v = w.value ?? "";
      Object.defineProperty(w, "value", {
        get: () => v,
        set: (x) => {
          v = x ?? "";
          if (ta.value !== v) ta.value = v;
        },
      });
      ta.addEventListener("input", () => {
        v = ta.value;
        w.callback?.(v);
      });
    } else {
      // two-way sync without touching the property shape
      const native = w.element?.querySelector?.("textarea") || w.inputEl || null;
      native?.addEventListener("input", () => {
        if (ta.value !== native.value) ta.value = native.value;
      });
      ta.addEventListener("input", () => {
        w.value = ta.value;
        w.callback?.(ta.value);
      });
      w.h3tsFlexSync = () => { if (ta.value !== (w.value ?? "")) ta.value = w.value ?? ""; };
    }
  };
  bridge(pw, pText);
  bridge(nw, nText);
  // workflow load / recreate-node(keep widget values) / undo re-assign widget
  // values AFTER creation, and the new frontend may swap the widget object
  // wholesale mid-flight — the defineProperty bridge above never sees those
  // writes and the closures would point at a dead object. Look the widget up
  // live each time, sync on configure, and poll as a catch-all so any external
  // write lands in the visible textarea (skipped while the user is typing).
  const flexPairs = () => [
    ["prompt", pText],
    ["negative_prompt", nText],
  ];
  const syncFlexTexts = () => {
    for (const [name, ta] of flexPairs()) {
      const w = node.widgets?.find((x) => x && x.name === name);
      w?.h3tsFlexSync?.();
      if (w && ta.value !== (w.value ?? "")) ta.value = w.value ?? "";
    }
  };
  {
    const origCfg0 = node.onConfigure;
    node.onConfigure = function () {
      const r = origCfg0 ? origCfg0.apply(this, arguments) : undefined;
      setTimeout(syncFlexTexts, 0);
      return r;
    };
  }
  node.h3tsFlexPoll = setInterval(() => {
    if (!node.graph) {
      clearInterval(node.h3tsFlexPoll);
      return;
    }
    syncFlexTexts();
  }, 400);

  const idxWidget = node.widgets?.find((w) => w.name === "segment_index");
  const syncIdx = () => {
    node.h3tsSegmentIndex = idxWidget ? Number(idxWidget.value) : null;
    app.graph?.setDirtyCanvas(true, false);
  };
  if (idxWidget) {
    const oc = idxWidget.callback;
    idxWidget.callback = function () { oc?.apply(this, arguments); syncIdx(); };
  }
  syncIdx();

  // seed 控制方式对用户隐身：候选机制由前端管理 seed，永远 fixed
  const cag = node.widgets?.find((w) => w.name === "control_after_generate");
  if (cag) {
    cag.value = "fixed";
    cag.draw = function () {};
    cag.computeSize = () => [node.size[0], -4];
    killDomLayout(cag);
  }
  // queue 前的兜底：seed 若被任何环节洗成 null，恢复为确定值
  node.h3tsHealSeed = () => {
    const sw = node.widgets?.find((w) => w.name === "seed");
    // 空种子不能填 0（所有段共用一个种子的隐患）——填随机
    if (sw && (sw.value === null || sw.value === undefined)) {
      sw.value = Math.floor(Math.random() * 0xffffffff);
    }
  };

  // canvas size is inherited from the previous segment once context_latent is
  // connected — grey out width/height so they can't be edited into a no-op
  const sizeWidgets = ["width", "height"].map((n) => node.widgets?.find((w) => w.name === n));
  const syncSizeLock = () => {
    const ctxInput = node.inputs?.find((i) => i.name === "context_latent");
    const locked = !!(ctxInput && ctxInput.link != null);
    let changed = false;
    for (const w of sizeWidgets) {
      if (w && w.disabled !== locked) { w.disabled = locked; changed = true; }
    }
    if (changed) app.graph?.setDirtyCanvas(true, false);
  };
  syncSizeLock();
  const prevConn = node.onConnectionsChange;
  node.onConnectionsChange = function (side, slotIndex, connect, linkInfo, ioSlot) {
    const r = prevConn ? prevConn.apply(this, arguments) : undefined;
    if (ioSlot?.name === "context_latent") syncSizeLock();
    return r;
  };
  const origCfg = node.onConfigure;
  node.onConfigure = function () {
    const r = origCfg ? origCfg.apply(this, arguments) : undefined;
    setTimeout(() => {
      syncSizeLock();
      // 工作流里保存的 randomize 会覆盖创建时的 fixed——候选机制要求 seed
      // 只由前端（↻/⚡生成）改动，这里强制归位
      const c = node.widgets?.find((w) => w.name === "control_after_generate");
      if (c) c.value = "fixed"; // 不调 callback：它会清空 seed 值
      // 冷启动加载时前端把 prompt/negative 转成 DOM widget:widgets 数组里
      // 换成新对象、options 也被重建,创建时注入的 getMinHeight=0 和旧引用
      // 全部失效——按名字重新 find 再补一刀
      for (const nm of ["prompt", "negative_prompt", "control_after_generate"]) {
        killDomLayout(node.widgets?.find((w) => w.name === nm));
      }
      // 老快照里 seed 存了 0（旧版空值修复的产物）：0 是合法值 heal 不认，
      // 每次加载都会读回 0——视为无效直接随机化
      const sw = node.widgets?.find((w) => w.name === "seed");
      if (sw && (sw.value === 0 || sw.value === null || sw.value === undefined)) {
        sw.value = Math.floor(Math.random() * 0xffffffff);
        app.graph?.setDirtyCanvas(true, false);
      }
      applySeedLockToGraph();
    }, 0);
    return r;
  };

  // right-click helpers
  const origMenu = node.getExtraMenuOptions;
  node.getExtraMenuOptions = function (_, options) {
    const r = origMenu ? origMenu.apply(this, arguments) : undefined;
    options.push({
      content: "➕ 设为下一段（自动索引）",
      callback: () => {
        if (idxWidget) {
          idxWidget.value = nextSegmentIndex();
          syncIdx();
          // 改段号等于"这是一段新列"，同步启用，别被轮询顺手 bypass
          enableSegment(idxWidget.value);
        }
      },
    });
    options.push({
      content: "🌱 复制本列并接续为下一段",
      callback: () => cloneColumn(this),
    });
    return r;
  };

  // pointer events inside DOM widgets must not reach the canvas
  for (const t of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu", "wheel"]) {
    body.addEventListener(t, (e) => e.stopPropagation());
  }

  // progress reporting
  node.h3tsOnProgress = (value, max) => {
    node.h3tsProgress = { value, max };
    app.graph?.setDirtyCanvas(true, false);
  };
}

/* ============================ registration ============================ */

app.registerExtension({
  name: "H3.TimelineStudio",
  beforeRegisterNodeDef(nodeType, nodeData) {
    // i18n：英文界面时替换 display_name / description / tooltip。
    // 递归遍历 inputs 表，按"中文原文→英文"字典替换，未收录的原样
    // 回退中文（不会出现空白/乱码）。中文界面零改动。
    if (getComfyLocale() === "en") {
      if (nodeData.display_name) nodeData.display_name = T(nodeData.display_name);
      if (nodeData.description) nodeData.description = T(nodeData.description);
      if (Array.isArray(nodeData.output_name)) {
        nodeData.output_name = nodeData.output_name.map((n) => (typeof n === "string" ? T(n) : n));
      }
      const inputGroups = nodeData.input || {};
      for (const grp of ["required", "optional", "hidden"]) {
        const tbl = inputGroups[grp];
        if (!tbl) continue;
        for (const key of Object.keys(tbl)) {
          const spec = tbl[key];
          if (Array.isArray(spec) && spec.length > 1 && spec[1] && typeof spec[1] === "object") {
            if (typeof spec[1].tooltip === "string") spec[1].tooltip = T(spec[1].tooltip);
            if (typeof spec[1].label_on === "string") spec[1].label_on = T(spec[1].label_on);
            if (typeof spec[1].label_off === "string") spec[1].label_off = T(spec[1].label_off);
            if (typeof spec[1].display_name === "string") spec[1].display_name = T(spec[1].display_name);
          }
        }
      }
    }
    if (nodeData.name === TIMELINE_NODE) {
      const orig = nodeType.prototype.onNodeCreated;
      nodeType.prototype.onNodeCreated = function () {
        const r = orig ? orig.apply(this, arguments) : undefined;
        ensureCss();
        const root = el("div", "h3ts-panel-root");
        root.style.position = "relative";
        root.style.width = "100%";
        root.style.height = "380px";
        const tlWidget = this.addDOMWidget("timeline", "TIMELINE", root, { serialize: false });
        tlWidget.computeSize = () => [this.size[0], 380];
        // height = title + 4 input sockets + the 300px panel, no dead space
        this.size = [Math.max(this.size[0], 900), 356];
        this.min_size = [720, 356];
        this.resizable = true;
        const tl = new Timeline(root);
        StateHub.listeners.push((segs) => tl.setSegments(segs));
        StateHub.timeline = tl;
        // 右键菜单兜底入口：面板被改窄/按钮被挤出可视区时，右键也能直接保存
        const origMenu = this.getExtraMenuOptions;
        this.getExtraMenuOptions = function (_, options) {
          const r = origMenu ? origMenu.apply(this, arguments) : undefined;
          options.push(
            { content: T("💾保存成片（按当前选择拼接）"), callback: () => queueFinalOnly() },
            { content: T("🔁刷新时间轴状态"), callback: () => StateHub.refreshNow?.() },
          );
          return r;
        };
        const tlCfg = this.onConfigure;
        this.onConfigure = function () {
          const r = tlCfg ? tlCfg.apply(this, arguments) : undefined;
          // stale saved heights (pre-fixed-layout) left dead space below
          setTimeout(() => {
            if (this.size[1] > 360 && this.size[1] < 500) this.size[1] = 356;
            app.canvas.setDirty(true, true);
          }, 0);
          return r;
        };

        root.querySelector(".h3ts-track-wrap").addEventListener("pointerdown", (e) => {
          e.preventDefault(); // 拖动指针时禁止划选文字
          let dragged = false;
          // 按帧合并：指针一秒能发上百个事件，逐个去 seek/重建画面既拖不
          // 动又把 seek 队列灌满。这里只记最新位置，每个动画帧最多处理一次。
          let pendingFrac = null;
          let rafId = 0;
          const applyScrub = () => {
            rafId = 0;
            if (pendingFrac == null) return;
            const frac = pendingFrac;
            pendingFrac = null;
            tl.playhead = frac * tl.totalDuration();
            const at = tl.segmentAt(tl.playhead);
            if (at && at.seg.preview_exists) tl.scrubAt(at.seg, at.offset);
            tl.updateHead();
          };
          const scrub = (ev) => {
            dragged = true;
            const rect = tl.track.getBoundingClientRect();
            pendingFrac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
            if (!rafId) rafId = requestAnimationFrame(applyScrub);
          };
          // 拖动期间屏蔽 timeupdate 反向同步 + 暂停播放：播放中拖动时，
          // timeupdate 会把播放头拽回视频的旧位置，看着就是"拖了不走"
          tl.scrubbing = true;
          tl.video.pause();
          scrub(e);
          applyScrub();
          const move = (ev) => scrub(ev);
          const up = () => {
            if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
            // 先补最后一帧（此时仍是 scrubbing 态，scrubAt 不会顺手 play，
            // 否则松手瞬间会跟 pause() 抢，视频自己又播起来）
            applyScrub();
            tl.video.pause();
            tl.playing = false;
            tl.scrubbing = false;
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            if (dragged) {
              // 拖动结束时浏览器会补发 click（pointerdown/up 同元素），
              // 它会触发色块的"点击=预览"把指针弹回段首——吞掉这一次
              const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
              trackWrap.addEventListener("click", swallow, { capture: true, once: true });
              setTimeout(() => trackWrap.removeEventListener("click", swallow, true), 0);
            }
          };
          const trackWrap = e.currentTarget;
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        });
        for (const t of ["pointerdown", "mousedown", "dblclick", "contextmenu", "wheel"]) {
          root.addEventListener(t, (e) => e.stopPropagation());
        }
        syncTimelineInputs(this);
        const origConn = this.onConnectionsChange;
        this.onConnectionsChange = function (side, slotIndex, connect, linkInfo, ioSlot) {
          const r = origConn ? origConn.apply(this, arguments) : undefined;
          if (side === 1) setTimeout(() => syncTimelineInputs(this), 0);
          return r;
        };
        return r;
      };
    }

    if (nodeData.name === SAMPLER_NODE) {
      const orig = nodeType.prototype.onNodeCreated;
      nodeType.prototype.onNodeCreated = function () {
        const r = orig ? orig.apply(this, arguments) : undefined;
        designSegmentNode(this);
        setTimeout(() => pruneAutogrowInputs(this), 0);
        const origConn = this.onConnectionsChange;
        this.onConnectionsChange = function (side, slotIndex, connect, linkInfo, ioSlot) {
          const rr = origConn ? origConn.apply(this, arguments) : undefined;
          setTimeout(() => pruneAutogrowInputs(this), 0);
          return rr;
        };
        return r;
      };
    }

    if (nodeData.name === "H3StudioMediaImport") {
      const orig = nodeType.prototype.onNodeCreated;
      nodeType.prototype.onNodeCreated = function () {
        const r = orig ? orig.apply(this, arguments) : undefined;
        designMediaImportNode(this);
        return r;
      };
    }

    if (nodeData.name === "H3StudioAssemble") {
      const orig = nodeType.prototype.onNodeCreated;
      nodeType.prototype.onNodeCreated = function () {
        const r = orig ? orig.apply(this, arguments) : undefined;
        // 内嵌成片预览：保存完成后自动加载最新成片（本节点直接写 mp4，
        // 没有 IMAGE/AUDIO 输出口，不要接 VHS）
        const wrap = el("div", "h3ts-seg-preview", document.createElement("div"));
        const video = el("video", "", wrap);
        video.playsInline = true; video.loop = true; video.controls = true;
        const origMenu = this.getExtraMenuOptions;
        this.getExtraMenuOptions = function (_, options) {
          const r3 = origMenu ? origMenu.apply(this, arguments) : undefined;
          options.push({ content: T("💾保存成片（按当前选择拼接）"), callback: () => queueFinalOnly() });
          return r3;
        };
        const w = this.addDOMWidget("final_preview", T("成片预览"), wrap, { serialize: false });
        w.computeSize = () => [this.size ? this.size[0] : 360, 176];
        const onExec = this.onExecuted;
        this.onExecuted = function (message) {
          const r2 = onExec ? onExec.apply(this, arguments) : undefined;
          const info = message?.h3_studio_final?.[0];
          if (info?.filename) {
            const qp = new URLSearchParams({
              filename: info.filename, subfolder: info.subfolder || "h3_studio",
              type: info.type || "output", timestamp: Date.now(),
            });
            video.src = api.apiURL("/view?" + qp.toString());
          }
          return r2;
        };
        return r;
      };
    }
    // hookPrune 的定义曾放在这里：但 beforeRegisterNodeDef 会对 ComfyUI
    // 的每个节点类型各跑一次，挂在这里的 graph.onConfigure 包装会叠加成
    // 几千层闭包链，切换工作流 configure 时直接爆栈
    // ("Maximum call stack size exceeded"，工作流加载中止)。
    // graph 级补丁已挪到 setup()（只跑一次）。
  },
  setup() {
    StateHub.start();
    // graph 级补丁只挂一次：工作流恢复时创建的节点不走 onNodeCreated，
    // 这里补跑一次修剪并补挂连接变化的钩子 + graph.onConfigure 包装
    if (!app.__h3tsGraphPatched) {
      app.__h3tsGraphPatched = true;
      const hookPrune = (n) => {
        pruneAutogrowInputs(n);
        if (n.__h3tsPruneHooked) return;
        n.__h3tsPruneHooked = true;
        const origConn = n.onConnectionsChange;
        n.onConnectionsChange = function (side, slotIndex, connect, linkInfo, ioSlot) {
          const r = origConn ? origConn.apply(this, arguments) : undefined;
          setTimeout(() => pruneAutogrowInputs(this), 0);
          return r;
        };
      };
      for (const n of app.graph?._nodes || []) {
        if (n.type === SAMPLER_NODE) hookPrune(n);
        migrateLegacyTitle(n); // 老工作流存的旧节点标题就地升级
      }
      const origGraphConfigure = app.graph?.onConfigure;
      if (app.graph) {
        app.graph.onConfigure = function () {
          const r = origGraphConfigure ? origGraphConfigure.apply(this, arguments) : undefined;
          setTimeout(() => {
            for (const n of this._nodes || []) {
              if (n.type === SAMPLER_NODE) hookPrune(n);
              migrateLegacyTitle(n);
            }
          }, 300);
          return r;
        };
      }
    }
    // 入队前全局兜底：克隆/载入造成的 null widget（典型是 seed）会让后端
    // 校验直接拒绝整个 prompt（"int() argument ... not 'NoneType'"）。
    // 不论用户从哪个入口排队（Run 按钮 / ⚡生成 / ↻），这里统一修复。
    if (!app.__h3tsQueuePatched) {
      app.__h3tsQueuePatched = true;
      const origQueue = app.queuePrompt.bind(app);
      app.queuePrompt = function (...args) {
        for (const n of app.graph?._nodes || []) {
          if (n.type === SAMPLER_NODE || n.type === "H3StudioMediaImport" ||
              n.type === TIMELINE_NODE || n.type === "H3StudioAssemble") {
            healWidgets(n);
          }
          if (n.type === SAMPLER_NODE) {
            const iw = n.widgets?.find((x) => x.name === "segment_index");
            const seg = iw ? Number(iw.value) : null;
            const mode = StateHub.seedMode[seg];
            const mem = StateHub.seeds[seg];
            const sw = n.widgets?.find((x) => x.name === "seed");
            if (!sw || seg === null) continue;
            if (!StateHub.chain && mode !== "fixed" && !StateHub.approved.has(seg)) {
              // 原生 Run 兜底随机：未验收且未锁定的段自动换新种子（链式生成
              // 由 runChainStep 自己写种子，chain 存在时不在这里重复换）。
              // 一次性手输的种子（回车确认）在这里消费一次。
              let v;
              if (StateHub.manualSeeds?.[seg] !== undefined) {
                v = StateHub.manualSeeds[seg];
                delete StateHub.manualSeeds[seg];
              } else {
                v = Math.floor(Math.random() * 0xffffffff);
              }
              sw.value = v;
              if (sw.inputEl) sw.inputEl.value = String(v);
              StateHub.seeds[seg] = v;
              localStorage.setItem("h3studio_seeds", JSON.stringify(StateHub.seeds));
            } else if (mode === "fixed" && mem !== undefined && sw.value !== mem) {
              // 固定种子的段：写回记忆值，保证 prompt 不变 → ComfyUI 缓存命中
              sw.value = mem;
              if (sw.inputEl) sw.inputEl.value = String(mem);
            }
          }
        }
        // 开关关着却没接线 = 这次照样会写成片：入队前就把话说明白
        warnIfAutoSaveNotWired();
        // 开关关着 → 汇总节点这次根本不进执行图（无可绕过的下游时）
        bypassAssemblerForThisRun();
        const out = origQueue(...args);
        // graphToPrompt 在 queuePrompt 内部同步跑完，prompt 已经带着 bypass 状态，
        // 所以这里可以立刻还原节点模式（不还原则下次"保存成片"会被跳过）
        if (out && typeof out.then === "function") out.then(restoreAsmAutoBypass, restoreAsmAutoBypass);
        else restoreAsmAutoBypass();
        return out;
      };
    }
    // 候选链：一次执行成功后推进下一步（下一候选用新 seed 重新排队）
    api.addEventListener("execution_success", () => {
      const ch = StateHub.chain;
      if (!ch) return;
      ch.i++;
      if (ch.i < ch.steps.length) setTimeout(runChainStep, 700);
      else {
        const lastSeg = ch.steps[ch.steps.length - 1];
        StateHub.chain = null;
        applyEnabledToGraph(); // 恢复启用开关对应的 bypass 状态
        StateHub.timeline?.setStatus(T("✓ 候选生成完成"));
        StateHub.refreshNow?.();
        // 自动把新生成的候选载入左侧预览窗（暂停态）
        setTimeout(() => {
          const seg = StateHub.segments.find((x) => x.segment === lastSeg);
          StateHub.timeline?.previewAt(seg, 0);
        }, 900);
      }
    });
    api.addEventListener("execution_error", () => {
      if (!StateHub.chain) return;
      StateHub.chain = null;
      applyEnabledToGraph();
      StateHub.timeline?.setStatus(T("✗ 生成出错（候选已满会在分段节点上提示）"), true);
    });
    api.addEventListener("execution_interrupted", () => {
      if (!StateHub.chain) return;
      StateHub.chain = null;
      applyEnabledToGraph();
    });
    // heal every H3 node once after the workflow is restored
    for (const n of app.graph?._nodes || []) {
      if ([SAMPLER_NODE, "H3StudioMediaImport", TIMELINE_NODE, "H3StudioAssemble"].includes(n.type)) {
        healWidgets(n);
        const origConfigure = n.onConfigure;
        n.onConfigure = function () {
          const r = origConfigure?.apply(this, arguments);
          healWidgets(this);
          return r;
        };
      }
    }
    // global chain status: which segment is running and how far along it is
    api.addEventListener("executing", ({ detail }) => {
      const tl = StateHub.timeline;
      if (!tl) return;
      if (detail?.node == null) { tl.setStatus(""); return; }
      const node = app.graph?.getNodeById?.(detail.node);
      const w = node?.widgets?.find((x) => x.name === "segment_index");
      tl.setStatus(node ? TF("⚙ 正在生成段 {0}…", w ? w.value : "?") : T("⚙ 生成中…"), true);
    });
    for (const [ev, msg] of [["execution_success", T("✓ 本次执行完成")], ["execution_error", T("✗ 执行出错")], ["execution_interrupted", T("⏸ 已中断")]]) {
      api.addEventListener(ev, () => {
        StateHub.timeline?.setStatus(msg);
        setTimeout(() => StateHub.timeline?.setStatus(""), 4000);
      });
    }
    api.addEventListener("progress", ({ detail }) => {
      const node = app.graph?.getNodeById?.(detail.node);
      if (node && node.h3tsOnProgress) node.h3tsOnProgress(detail.value, detail.max);
      const tl = StateHub.timeline;
      if (tl && detail.max > 0) {
        const w = node?.widgets?.find((x) => x.name === "segment_index");
        const pct = Math.round((detail.value / detail.max) * 100);
        tl.setStatus(TF("⚙ 正在生成段 {0}… {1}%", w ? w.value : "?", pct), true);
      }
    });
    for (const ev of ["executed", "execution_error", "execution_interrupted"]) {
      api.addEventListener(ev, ({ detail }) => {
        const node = app.graph?.getNodeById?.(detail?.node);
        if (node && node.h3tsOnProgress) node.h3tsOnProgress(0, 0);
      });
    }
    // KSampler 内嵌预览与时间轴解耦：只在"本节点自己执行完成"时刷新一次
    // （显示当时生成的那一版），切换候选/时间轴操作不会改写它
    api.addEventListener("executed", ({ detail }) => {
      const node = app.graph?.getNodeById?.(detail?.node);
      if (node?.type !== SAMPLER_NODE || !node.h3tsPreviewVideo) return;
      StateHub.refreshNow?.();
      setTimeout(() => {
        const w = node.widgets?.find((x) => x.name === "segment_index");
        const seg = StateHub.segments.find((s) => Number(s.segment) === Number(w?.value));
        if (seg?.preview_exists && seg.mtime !== node.h3tsPreviewMtime) {
          node.h3tsPreviewMtime = seg.mtime;
          const params = new URLSearchParams({
            filename: seg.filename, subfolder: seg.subfolder || "h3_studio",
            type: seg.type || "temp", timestamp: Date.now(),
          });
          node.h3tsPreviewVideo.src = api.apiURL("/view?" + params.toString());
        }
      }, 1200);
    });
  },
});
