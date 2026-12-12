"""H3 temporal grid math.

Video latent steps cover a repeating (1, 4, 4, 4, 4) cycle of pixel frames, so
legal clip lengths are 17k+5. Audio latent runs at 40 Hz, and the joint
video/audio grid boundary lengths are 39+51j frames. Continuation segments use
a 39-frame pinned prefix, so their total length must live on the 39+51j grid
for both streams to land on integer latent coordinates.
"""
import math

FPS = 24
AUDIO_HZ = 40.0
FRAME_RESCALE = 5.0 / 3.0
FRAME_PER_TOKEN = (1, 4, 4, 4, 4)

CONTEXT_FRAMES = 39  # pinned prefix length for continuation segments


def pixel_frames(latent_steps: int) -> int:
    """Pixel frames covered by n video latent steps."""
    n = max(0, int(latent_steps))
    full, rem = divmod(n, 5)
    frames = sum(FRAME_PER_TOKEN) * full
    for k in range(rem):
        frames += FRAME_PER_TOKEN[k]
    return frames


def latent_steps_for_frames(frames: int) -> int:
    """Latent steps needed to cover exactly `frames` pixel frames (-1 if off-grid)."""
    n, steps = 0, 0
    while n < frames:
        if steps >= 100000:
            return -1
        n += FRAME_PER_TOKEN[steps % 5]
        steps += 1
    return steps if n == frames else -1


def video_latent_t(frames: int) -> int:
    """Video latent time length for a legal frame count (temporal_shape)."""
    if frames <= 5:
        return 2
    return ((frames - 5) // 17) * 5 + 2


def audio_ticks(frames: float) -> int:
    return int(round(frames / FPS * AUDIO_HZ))


def snap_first_length(seconds: float) -> int:
    """First segment: snap up to the 17k+5 grid."""
    frames = max(5, int(math.ceil(seconds * FPS)))
    rem = (frames - 5) % 17
    if rem:
        frames += 17 - rem
    return frames


def snap_continuation_length(seconds: float, min_frames: int = CONTEXT_FRAMES + 17) -> int:
    """Continuation segment: snap up to the 39+51j grid (exact AV boundary)."""
    frames = max(min_frames, int(math.ceil(seconds * FPS)))
    j = max(0, int(math.ceil((frames - 39) / 51.0)))
    return 39 + 51 * j


def audio_index_at(latent_step: int, total_steps: int, total_ticks: int) -> int:
    """Map a video latent step boundary to a 40 Hz audio tick (independent rounding)."""
    if total_steps <= 0:
        return 0
    frames = pixel_frames(min(latent_step, total_steps))
    ticks = int(round(frames * AUDIO_HZ / FPS))
    return max(0, min(ticks, total_ticks))


def audio_overhang(total_ticks: int, total_frames: int) -> float:
    """Signed overhang of the audio grid vs the video grid (0, +1/3 or -1/3 tick)."""
    overhang = total_ticks - FRAME_RESCALE * total_frames
    if not (-0.5 < overhang < 0.5):
        return 0.0
    return overhang
