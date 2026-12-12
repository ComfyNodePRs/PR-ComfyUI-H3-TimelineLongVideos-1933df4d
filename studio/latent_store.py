"""AV latent slot storage.

Stock Save/Load Latent cannot serialize H3's NestedTensor video/audio pair, so
both streams are stored side by side in one safetensors file. Windows pitfall:
safetensors load_file mmaps the file, so overwriting a mapped slot fails with
os error 1224 - write a sibling temp file and os.replace, and clone on load.
"""
import gc
import json
import os

import safetensors.torch as st
import torch

FORMAT = "h3_timeline_studio_av_v1"


def save_av(path: str, video: torch.Tensor, audio: torch.Tensor, meta: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    metadata = {"format": FORMAT, "meta": json.dumps(meta)}
    st.save_file({"video": video.contiguous(), "audio": audio.contiguous()}, tmp, metadata=metadata)
    try:
        os.replace(tmp, path)
    except OSError:
        gc.collect()
        os.replace(tmp, path)


def load_av(path: str):
    """Returns (video, audio, meta). Tensors are cloned off the mmap."""
    data = st.load_file(path)
    video = data.pop("video").contiguous().clone()
    audio = data.pop("audio").contiguous().clone()
    meta = {}
    try:
        # safetensors exposes metadata only via safe_open; fall back silently.
        from safetensors import safe_open
        with safe_open(path, framework="pt", device="cpu") as f:
            raw = f.metadata() or {}
            meta = json.loads(raw.get("meta", "{}"))
    except Exception:
        meta = {}
    return video, audio, meta
