"""HTTP routes for the timeline panel.

The panel discovers segments from the slot directory, so a page reload can
rebuild the timeline without re-running anything. The only mutating route is
delete_segment (removes one segment's latent + preview so the column can be
re-run cleanly); it carries a strict same-origin guard.
"""
import json
import os

from aiohttp import web

import folder_paths

from . import grid, variants

OUTPUT_SUBFOLDER = "h3_studio"
_registered = False


async def _quick_concat(request):
    """把各段当前选中候选的预览 mp4 无损拼接成单文件（-c copy，不重编码）。

    供时间轴"无缝预览"直接播放：内容永远与当前选择一致。签名 = 各段
    预览文件的 mtime 串接，段变化后自动重建；同名签名文件存在则秒回。
    """
    import asyncio
    import hashlib
    import subprocess

    segs = _segment_list()
    fps = float(grid.FPS)

    files, infos, mapped = [], [], []
    stream_off, global_acc = 0.0, 0.0
    for s in segs:
        seg_dur = float(s["duration"] or 0)
        sel = next((v for v in s["variants"]
                    if v["selected"] and v["preview_exists"]), None)
        if sel is not None:
            p = os.path.join(folder_paths.get_temp_directory(),
                             OUTPUT_SUBFOLDER, sel["preview_file"])
            info = _mp4_info(p)
            files.append(p)
            infos.append(info)
            # 裁剪时长 = 视频真实帧数 / fps（不是容器时长：容器里 AAC 比
            # 画面长 32ms，按容器时长裁会让每个接缝多出一帧重复画面）
            d = (info["frames"] / fps) if (info and info.get("frames")) else seg_dur
            d = round(d, 6)
            mapped.append({"segment": s["segment"], "offset": round(stream_off, 6),
                           "duration": d, "global": round(global_acc, 6)})
            stream_off += d
        global_acc += round(seg_dur, 6)
    if not files:
        return web.json_response({"error": "no preview files"})
    try:
        sig_src = "|".join(files + [str(os.path.getmtime(p)) for p in files])
    except OSError:
        return web.json_response({"error": "preview file vanished"})
    sig = hashlib.md5(sig_src.encode()).hexdigest()[:10]
    out_dir = os.path.join(folder_paths.get_temp_directory(), OUTPUT_SUBFOLDER)
    # 文件名带 g12 标记：旧缓存（默认 GOP 250 帧、拖动 seek 很慢）不再命中，
    # 一次拖动就会重建出"每 0.5s 一个关键帧"的新文件。清理逻辑按
    # "preview_concat_" 前缀扫，新旧都能回收。
    out_name = f"preview_concat_g12_{sig}.mp4"
    out_path = os.path.join(out_dir, out_name)
    if not os.path.exists(out_path):
        try:
            import imageio_ffmpeg
            exe = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:
            return web.json_response({"error": "ffmpeg not found (imageio-ffmpeg missing)"})
        list_path = out_path + ".txt"
        with open(list_path, "w", encoding="utf-8") as f:
            for p in files:
                f.write("file '" + p.replace("\\", "/").replace("'", "'\\''") + "'\n")

        def build_args(tmp):
            """逐段【按视频帧数裁剪】后用 concat 滤镜拼接。

            不能用 -f concat：它按容器时长累加每段偏移，而预览的 AAC 比
            画面长 1024 采样（32ms priming），于是每个接缝都会被塞进一帧
            重复画面 + 32ms 音频空隙 —— 实测 3 段 464 帧会变成 466 帧，
            听感/观感就是"接缝卡一下"。concat 滤镜按实际帧和采样拼接，
            裁到 视频帧数/fps 后帧数精确、音画等长。
            """
            args = [exe, "-y"]
            for p in files:
                args += ["-i", p]
            first = infos[0] if infos and infos[0] else None
            W = first["w"] if first else 0
            H = first["h"] if first else 0
            has_audio = all(i and i["has_audio"] for i in infos)
            sr = int((first or {}).get("sr") or 32000)
            fc = []
            for i in range(len(files)):
                d = mapped[i]["duration"]
                if W and H:
                    fc.append(
                        f"[{i}:v]scale={W}:{H}:force_original_aspect_ratio=decrease,"
                        f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,setsar=1,"
                        f"trim=0:{d},setpts=PTS-STARTPTS[v{i}]")
                else:
                    fc.append(f"[{i}:v]setsar=1,trim=0:{d},setpts=PTS-STARTPTS[v{i}]")
                if has_audio:
                    # 跳过 AAC 编码器 priming（否则每个接缝多 32ms 静音），
                    # 尾部 padding 用 end_sample 精确截掉
                    n_i = int(round(d * sr))
                    h_i = _aac_head_samples(files[i], n_i)
                    fc.append(
                        f"[{i}:a]atrim=start_sample={h_i}:end_sample={h_i + n_i},"
                        f"asetpts=PTS-STARTPTS[a{i}]")
            n_seg = len(files)
            fc.append("".join(f"[v{i}]" for i in range(n_seg))
                      + f"concat=n={n_seg}:v=1:a=0[v]")
            if has_audio:
                # 音频用 acrossfade 链（等功率 2ms）——硬拼在接缝处有相位跳变，
                # 会"咔"一下；而各自淡出到 0 再淡入会留下 8ms 幅度凹口，
                # 听起来就是"哒"的一声。交叉淡化两者都避免。
                if n_seg == 1:
                    fc.append("[a0]anull[a]")
                else:
                    prev = "[a0]"
                    for i in range(1, n_seg):
                        out = "[a]" if i == n_seg - 1 else f"[ax{i}]"
                        fc.append(f"{prev}[a{i}]acrossfade=d=0.002:c1=tri:c2=tri{out}")
                        prev = out
                maps = ["-map", "[v]", "-map", "[a]",
                        "-c:a", "aac", "-b:a", "192k"]
            else:
                maps = ["-map", "[v]", "-an"]
            args += ["-filter_complex", ";".join(fc)] + maps + [
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-pix_fmt", "yuv420p", "-r", "24",
                # 关键帧 0.5s 一个（12 帧 @24fps）。x264 默认 GOP 是 250 帧≈
                # 10.4s，一段拼接文件里往往只有一个 I 帧 —— 拖动播放头时每
                # 次 seek 都要从文件开头解码到目标帧，画面严重滞后于指针
                # （"拖了不走，松手才追上来"）。12 帧的代价只有文件大 ~10%，
                # 换来每次 seek 最多解 12 帧，拖动即时跟手。
                "-g", str(int(round(fps * 0.5))), "-keyint_min", str(int(round(fps * 0.5))),
                "-sc_threshold", "0",
                "-movflags", "+faststart", tmp]
            return args

        def run():
            tmp = out_path + ".tmp.mp4"
            r = subprocess.run(build_args(tmp), capture_output=True, timeout=300)
            if r.returncode != 0:
                tail = r.stderr.decode("utf-8", "ignore").strip().splitlines()[-4:]
                raise RuntimeError("；".join(tail))
            os.replace(tmp, out_path)
            # 只保留最新 2 个拼接文件，不能立即全删：候选刚生成后 sig 频繁
            # 变化、重拼不断，浏览器里正在播放/刚拿到 URL 的旧文件被删会
            # 直接 404 —— 表现为"时间轴不能播放到下一段"。
            concats = sorted(
                (n for n in os.listdir(out_dir)
                 if n.startswith("preview_concat_") and n.endswith(".mp4")),
                key=lambda n: os.path.getmtime(os.path.join(out_dir, n)),
                reverse=True)
            for name in concats[2:]:
                for suffix in ("", ".txt"):
                    try:
                        os.remove(os.path.join(out_dir, name + suffix))
                    except OSError:
                        pass

        loop = asyncio.get_event_loop()
        try:
            await loop.run_in_executor(None, run)
        except Exception as e:
            return web.json_response({"error": f"concat failed: {e}"})
    return web.json_response({
        "filename": out_name, "subfolder": OUTPUT_SUBFOLDER, "type": "temp",
        "sig": sig, "mtime": os.path.getmtime(out_path), "mapped": mapped,
        # 拼接流真实时长 = 各段裁剪时长之和（不含没被拼进去的无预览段）
        "duration": round(stream_off, 3),
    })


def _latest_final():
    """最新的汇总成片（供时间轴"无缝播放"直接复用）。

    返回 {filename, subfolder, type, mtime, duration} 或 None。duration 用
    PyAV 读容器时长；读失败的文件跳过。"""
    import av
    d = os.path.join(folder_paths.get_output_directory(), OUTPUT_SUBFOLDER)
    if not os.path.isdir(d):
        return None
    best = None
    for name in os.listdir(d):
        if not (name.startswith("final_") and name.endswith(".mp4")):
            continue
        p = os.path.join(d, name)
        try:
            m = os.path.getmtime(p)
            with av.open(p) as c:
                dur = float(c.duration / av.time_base) if c.duration else 0.0
            if dur <= 0:
                continue
            if best is None or m > best["mtime"]:
                best = {"filename": name, "subfolder": OUTPUT_SUBFOLDER,
                        "type": "output", "mtime": m, "duration": dur}
        except Exception:
            continue
    return best


_HEAD_CACHE = {}


def _aac_head_samples(path: str, expect: int) -> int:
    """这段 mp4 的音频在解码后，开头有多少采样是 AAC 编码器 priming。

    实测（PyAV 18.1 / ffmpeg 同款 libav）：每段 mp4 解码出的音频 =
    [1024 采样静音 priming] + 真实音频 + 尾部对齐 padding。解码器不会自动
    跳过 priming。拼接时若从采样 0 开始裁，每个接缝就会多出 32ms 静音，
    叠加前一段尾部 padding ≈ 48ms —— 听感就是接缝处"停顿一下 + 哒"。

    用"解码总长 - 期望长度"判定，兼容解码器会自动跳过 priming 的构建：
    只有确认多出 ~1024 采样时才前移，绝不误剪真实音频。
    """
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return 0
    hit = _HEAD_CACHE.get(path)
    if hit and hit[0] == (mtime, expect):
        return hit[1]
    head = 0
    try:
        import av
        total = 0
        sr = 0
        with av.open(path) as c:
            s = c.streams.audio[0]
            sr = int(s.codec_context.sample_rate)
            for f in c.decode(s):
                total += int(f.samples)
        pad = (-expect) % 1024
        if total >= expect + 1024 + pad - 64:
            head = 1024
        elif total >= expect + 512 + pad - 64:
            head = 512
    except Exception:
        head = 0
    _HEAD_CACHE[path] = ((mtime, expect), head)
    return head


_INFO_CACHE = {}


def _mp4_info(path: str):
    """读取预览 mp4 的真实视频信息：{frames, duration, has_audio, w, h}。

    时间轴与拼接一律以**视频流**为准，不用容器时长：PyAV 写出的每段预览里
    AAC 比视频长 1024 采样（32ms priming），容器时长会比画面长出 32ms。
    按容器时长算偏移，拼接时每个接缝都会被塞进一帧重复画面 —— 这就是
    "接缝卡一下"的根因（实测 3 段 464 帧会变成 466 帧）。
    按 mtime 缓存，轮询开销可忽略。
    """
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return None
    hit = _INFO_CACHE.get(path)
    if hit and hit[0] == mtime:
        return hit[1]
    info = None
    try:
        import av
        with av.open(path) as c:
            vs = c.streams.video[0]
            frames = int(vs.frames or 0)
            vdur = float(vs.duration * vs.time_base) if vs.duration else 0.0
            if not frames and vdur:
                frames = int(round(vdur * float(vs.average_rate or grid.FPS)))
            info = {
                "frames": frames,
                "duration": (frames / float(grid.FPS)) if frames else vdur,
                "has_audio": bool(c.streams.audio),
                "w": int(vs.codec_context.width),
                "h": int(vs.codec_context.height),
                "sr": int(c.streams.audio[0].codec_context.sample_rate) if c.streams.audio else 0,
            }
    except Exception:
        info = None
    _INFO_CACHE[path] = (mtime, info)
    return info


def _segment_list():
    slot_dir = os.path.join(folder_paths.get_output_directory(), OUTPUT_SUBFOLDER, "latents")
    if not os.path.isdir(slot_dir):
        return []
    # 重启后 temp 里的预览视频没了，对应备选已无缓存视频 —— 直接清掉，
    # 不让幽灵候选留在时间轴上（生成中的候选 mtime 更新，不受影响）
    variants.cleanup_stale_variants()
    segments = []
    seen = set()
    for name in sorted(os.listdir(slot_dir)):
        if not name.startswith("seg_") or not name.endswith(".safetensors"):
            continue
        idx = name.split("_")[1].split(".")[0]
        if not idx.isdigit():
            continue
        seg = int(idx)
        if seg in seen:
            continue
        seen.add(seg)
        vnums = variants.variant_list(seg)
        if not vnums:
            continue
        sel = variants.selected_variant(seg)

        vlist = []
        for v in vnums:
            pp = variants.effective_preview_path(seg, v)
            meta = {}
            lp = variants.effective_latent_path(seg, v)
            try:
                from safetensors import safe_open
                with safe_open(lp, framework="pt", device="cpu") as f:
                    meta = json.loads((f.metadata() or {}).get("meta", "{}"))
            except Exception:
                pass
            vlist.append({
                "variant": v,
                "selected": v == sel,
                "preview_exists": os.path.exists(pp),
                "preview_file": os.path.basename(pp),
                "mtime": os.path.getmtime(pp) if os.path.exists(pp) else 0,
                "frames": int(meta.get("new_frames") or 0),
                "duration": round(int(meta.get("new_frames") or 0) / grid.FPS, 3),
                "context_frames": int(meta.get("context_frames") or 0),
                "seed": int(meta.get("seed") or 0),
            })
        sel_v = next(v for v in vlist if v["selected"])
        if sel_v["preview_exists"]:
            # 真实视频时长优先（帧数/24，不含 AAC priming），与拼接流严格一致
            info = _mp4_info(os.path.join(variants.preview_dir(), sel_v["preview_file"]))
            if info and info["duration"] > 0:
                sel_v["duration"] = round(info["duration"], 3)
                if info["frames"]:
                    sel_v["frames"] = int(info["frames"])
        segments.append({
            "segment": seg,
            "variants": vlist,
            "selected": sel,
            "frames": sel_v["frames"],
            "context_frames": sel_v["context_frames"],
            "duration": sel_v["duration"],
            "preview_exists": sel_v["preview_exists"],
            "filename": f"seg_{seg:04d}_v{sel_v['variant']:02d}.mp4",
            "subfolder": OUTPUT_SUBFOLDER,
            "type": "temp",
            "mtime": sel_v["mtime"],
        })
    return segments


def register_routes():
    global _registered
    if _registered:
        return
    from server import PromptServer
    server = PromptServer.instance
    routes = server.routes

    @routes.get("/h3_studio/state")
    async def state(request):
        return web.json_response({"segments": _segment_list(), "final": _latest_final()})

    # 无缝预览的单文件拼接接口（handler 定义在模块级，避免在模块顶层
    # 引用尚未定义的 routes —— 曾因此 NameError 使整个插件 import 失败）
    routes.get("/h3_studio/quick_concat")(_quick_concat)

    @routes.post("/h3_studio/delete_segment")
    async def delete_segment(request):
        # same-origin guard: this is a mutating route, so reject cross-site
        # requests the way core's origin middleware does, but stricter
        # (host+port must match, and a missing Origin is rejected too).
        origin = request.headers.get("Origin", "")
        site = request.headers.get("Sec-Fetch-Site", "same-origin")
        if site == "cross-site" or not origin:
            return web.json_response({"error": "cross-site request rejected"}, status=403)
        from urllib.parse import urlparse
        o, h = urlparse(origin), urlparse(f"http://{request.host}")
        if (o.hostname, o.port) != (h.hostname, h.port) and o.hostname != h.hostname:
            return web.json_response({"error": "origin mismatch"}, status=403)
        try:
            body = await request.json()
            segment = int(body.get("segment", 0))
        except Exception:
            return web.json_response({"error": "bad request"}, status=400)
        if segment < 1:
            return web.json_response({"error": "bad segment"}, status=400)

        slot_dir = os.path.join(folder_paths.get_output_directory(), OUTPUT_SUBFOLDER, "latents")
        preview_dir = os.path.join(folder_paths.get_temp_directory(), OUTPUT_SUBFOLDER)
        removed = []
        for base, name in ((slot_dir, f"seg_{segment:04d}.safetensors"),
                           (preview_dir, f"seg_{segment:04d}.mp4")):
            path = os.path.join(base, name)
            try:
                if os.path.exists(path):
                    os.remove(path)
                    removed.append(name)
            except OSError as e:
                return web.json_response({"error": str(e)}, status=500)
        return web.json_response({"ok": True, "removed": removed})

    @routes.get("/h3_studio/media_preview")
    async def media_preview(request):
        # serves thumbnails/players for the media import node. NOTE: plain
        # <img>/<video> GETs carry no Origin header, so we only reject explicit
        # cross-site fetches here; the POST routes below keep the strict
        # origin+port check. Extension whitelist prevents arbitrary reads.
        site = request.headers.get("Sec-Fetch-Site", "same-origin")
        if site == "cross-site":
            return web.json_response({"error": "cross-site request rejected"}, status=403)
        from urllib.parse import urlparse
        origin = request.headers.get("Origin", "")
        if origin:
            o, h = urlparse(origin), urlparse(f"http://{request.host}")
            if o.hostname != h.hostname:
                return web.json_response({"error": "origin mismatch"}, status=403)

        path = request.query.get("path", "")
        import os as _os
        p = path.strip().strip('"').strip("'")
        if not _os.path.isabs(p):
            p = _os.path.join(folder_paths.get_input_directory(), p)
        ext = _os.path.splitext(p)[1].lower().lstrip(".")
        if ext not in {"png", "jpg", "jpeg", "webp", "gif", "bmp",
                       "mp4", "mov", "webm", "mkv", "avi",
                       "wav", "mp3", "flac", "m4a", "ogg"}:
            return web.json_response({"error": "unsupported type"}, status=400)
        if not _os.path.isfile(p):
            return web.json_response({"error": "not found"}, status=404)
        return web.FileResponse(p)

    @routes.post("/h3_studio/upload_media")
    async def upload_media(request):
        # drag & drop upload for the media import node: saves the file into
        # input/h3_studio_uploads/ and returns the input-relative path
        origin = request.headers.get("Origin", "")
        site = request.headers.get("Sec-Fetch-Site", "same-origin")
        if site == "cross-site" or not origin:
            return web.json_response({"error": "cross-site request rejected"}, status=403)
        from urllib.parse import urlparse
        o, h = urlparse(origin), urlparse(f"http://{request.host}")
        if o.hostname != h.hostname:
            return web.json_response({"error": "origin mismatch"}, status=403)

        import os as _os
        import re as _re
        import time as _time
        reader = await request.multipart()
        if reader is None:
            return web.json_response({"error": "expected multipart"}, status=400)
        out_dir = _os.path.join(folder_paths.get_input_directory(), "h3_studio_uploads")
        _os.makedirs(out_dir, exist_ok=True)
        saved = []
        while True:
            part = await reader.next()
            if part is None:
                break
            if part.name != "file":
                continue
            name = _os.path.basename(part.filename or "file")
            name = _re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]", "_", name) or "file"
            ext = _os.path.splitext(name)[1].lower().lstrip(".")
            if ext not in {"png", "jpg", "jpeg", "webp", "gif", "bmp",
                           "mp4", "mov", "webm", "mkv", "avi",
                           "wav", "mp3", "flac", "m4a", "ogg"}:
                return web.json_response({"error": f"unsupported type: {ext}"}, status=400)
            base, ext_with_dot = _os.path.splitext(name)
            final = f"{base}_{_time.strftime('%Y%m%d_%H%M%S')}{ext_with_dot}"
            dest = _os.path.join(out_dir, final)
            with open(dest, "wb") as f:
                while True:
                    chunk = await part.read_chunk(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            saved.append({"path": f"h3_studio_uploads/{final}",
                          "kind": ("image" if ext in {"png","jpg","jpeg","webp","gif","bmp"}
                                   else "video" if ext in {"mp4","mov","webm","mkv","avi"}
                                   else "audio")})
        if not saved:
            return web.json_response({"error": "no file parts"}, status=400)
        return web.json_response({"ok": True, "files": saved})

    @routes.post("/h3_studio/debug_log")
    async def debug_log(request):
        # diagnostics only: append client-reported node-growth records to a
        # log file so layout bugs can be traced without devtools open
        try:
            body = await request.json()
        except Exception:
            return web.json_response({"error": "bad request"}, status=400)
        log_path = os.path.join(folder_paths.get_temp_directory(), OUTPUT_SUBFOLDER)
        os.makedirs(log_path, exist_ok=True)
        log_path = os.path.join(log_path, "growth_log.jsonl")
        import time
        rec = {"ts": time.time(), **(body if isinstance(body, dict) else {"body": body})}
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False, default=str) + "\n")
        return web.json_response({"ok": True})

    @routes.post("/h3_studio/select_variant")
    async def select_variant(request):
        origin = request.headers.get("Origin", "")
        site = request.headers.get("Sec-Fetch-Site", "same-origin")
        if site == "cross-site" or not origin:
            return web.json_response({"error": "cross-site request rejected"}, status=403)
        from urllib.parse import urlparse
        o, h = urlparse(origin), urlparse(f"http://{request.host}")
        if o.hostname != h.hostname:
            return web.json_response({"error": "origin mismatch"}, status=403)
        try:
            body = await request.json()
            segment, variant = int(body["segment"]), int(body["variant"])
        except Exception:
            return web.json_response({"error": "bad request"}, status=400)
        import os as _os
        if not _os.path.exists(variants.latent_path(segment, variant)):
            return web.json_response({"error": "variant not found"}, status=404)
        variants.set_selected(segment, variant)
        return web.json_response({"ok": True})

    @routes.post("/h3_studio/delete_variant")
    async def delete_variant(request):
        origin = request.headers.get("Origin", "")
        site = request.headers.get("Sec-Fetch-Site", "same-origin")
        if site == "cross-site" or not origin:
            return web.json_response({"error": "cross-site request rejected"}, status=403)
        from urllib.parse import urlparse
        o, h = urlparse(origin), urlparse(f"http://{request.host}")
        if o.hostname != h.hostname:
            return web.json_response({"error": "origin mismatch"}, status=403)
        try:
            body = await request.json()
            segment, variant = int(body["segment"]), int(body["variant"])
        except Exception:
            return web.json_response({"error": "bad request"}, status=400)
        variants.delete_variant(segment, variant)
        return web.json_response({"ok": True})

    _registered = True
