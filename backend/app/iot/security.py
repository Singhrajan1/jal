"""Device API token hashing, verification, and lightweight in-memory rate limiting."""

import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict, deque

DEVICE_TOKEN_PREFIX = "jr_dev_"
DEVICE_PBKDF2_ITERATIONS = 100_000


def generate_device_token() -> tuple[str, str, str]:
    """Generate a new cryptographic device API token.

    Returns:
        (raw_token_shown_once, stored_hash, display_prefix)
    """
    raw_secret = secrets.token_urlsafe(32)
    raw_token = f"{DEVICE_TOKEN_PREFIX}{raw_secret}"
    prefix = raw_token[:16]
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        raw_token.encode("utf-8"),
        salt.encode("utf-8"),
        DEVICE_PBKDF2_ITERATIONS,
    ).hex()
    token_hash = f"pbkdf2_sha256${DEVICE_PBKDF2_ITERATIONS}${salt}${digest}"
    return raw_token, token_hash, prefix


def verify_device_token(raw_token: str, stored_hash: str) -> bool:
    """Verify a device token against its stored hash in constant time."""
    if not raw_token or not stored_hash:
        return False
    try:
        scheme, iter_str, salt, expected = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
    except (ValueError, AttributeError):
        return False

    computed = hashlib.pbkdf2_hmac(
        "sha256",
        raw_token.encode("utf-8"),
        salt.encode("utf-8"),
        iterations,
    ).hex()
    return hmac.compare_digest(computed, expected)


class SlidingWindowRateLimiter:
    """Simple thread-safe sliding window rate limiter for telemetry ingestion."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = max(1, window_seconds)
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                return False
            bucket.append(now)
            return True
