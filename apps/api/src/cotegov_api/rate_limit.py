"""Small in-memory sliding-window limiter for AI endpoints."""

from collections import deque
from threading import Lock
from time import monotonic


class SlidingWindowRateLimiter:
    def __init__(self, limit: int = 60, window_seconds: float = 60.0):
        self.limit = max(0, int(limit))
        self.window_seconds = float(window_seconds)
        self._requests: dict[str, deque[float]] = {}
        self._lock = Lock()

    def check(self, key: str, now: float | None = None) -> tuple[bool, int, int]:
        """Record a request and return allowed, remaining, and retry-after."""
        if self.limit == 0:
            return True, 0, 0
        current = monotonic() if now is None else float(now)
        with self._lock:
            requests = self._requests.setdefault(key, deque())
            cutoff = current - self.window_seconds
            while requests and requests[0] <= cutoff:
                requests.popleft()
            if len(requests) >= self.limit:
                retry_after = max(1, int(requests[0] + self.window_seconds - current + 0.999))
                return False, 0, retry_after
            requests.append(current)
            return True, self.limit - len(requests), 0
