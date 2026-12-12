from .studio.hub import H3StudioModelHub, H3StudioAssemble
from .studio.sampler import H3StudioContextKSampler
from .studio.timeline_node import H3StudioTimeline
from .studio.media import H3StudioMediaImport
from .studio import routes

WEB_DIRECTORY = "./web"

NODE_CLASS_MAPPINGS = {
    "H3StudioModelHub": H3StudioModelHub,
    "H3StudioContextKSampler": H3StudioContextKSampler,
    "H3StudioTimeline": H3StudioTimeline,
    "H3StudioMediaImport": H3StudioMediaImport,
    "H3StudioAssemble": H3StudioAssemble,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "H3StudioModelHub": "H3 Timeline · Model Hub",
    "H3StudioContextKSampler": "H3 Timeline · Segment (Context KSampler)",
    "H3StudioTimeline": "H3 Timeline · Timeline Hub",
    "H3StudioMediaImport": "H3 Timeline · Media Import",
    "H3StudioAssemble": "H3 Timeline · Assemble & Save Video",
}

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]

try:
    routes.register_routes()
except Exception:
    pass

# Windows Proactor 事件循环噪音：浏览器断开 keep-alive 连接（刷新/轮询超时）
# 时 asyncio 会把 ConnectionResetError 当异常刷屏。功能无损，这里静音。
import logging


class _ConnectionResetFilter(logging.Filter):
    def filter(self, record):
        exc = record.exc_info[1] if record.exc_info else None
        return not isinstance(exc, ConnectionResetError)


for _name in ("asyncio", "aiohttp.server"):
    _logger = logging.getLogger(_name)
    if not any(isinstance(f, _ConnectionResetFilter) for f in _logger.filters):
        _logger.addFilter(_ConnectionResetFilter())
