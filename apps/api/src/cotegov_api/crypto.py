from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import secrets
from typing import Any

from cotegov_api.config import get_settings

try:
    from cryptography.fernet import Fernet, InvalidToken

    _HAS_FERNET = True
except ImportError:  # pragma: no cover - exercised when cryptography is not installed
    Fernet = None  # type: ignore[assignment]
    InvalidToken = Exception  # type: ignore[assignment,misc]
    _HAS_FERNET = False

_FERNET_PREFIX = "fernet:v1:"
_STDLIB_PREFIX = "enc:v1:"
_NONCE_SIZE = 16
_TAG_SIZE = 32
_LOCAL_FALLBACK_SALT = b"cotegov-local-dev-connector-secret-key-v1"


def _derive_master_key() -> bytes:
    """Derive a 32-byte master key from CONNECTOR_SECRET_KEY (or deterministic local fallback)."""
    settings = get_settings()
    configured = settings.connector_secret_key.strip()
    if configured:
        return hashlib.sha256(configured.encode("utf-8")).digest()
    fallback_seed = f"{settings.database_url}|{settings.app_name}".encode("utf-8")
    return hashlib.sha256(_LOCAL_FALLBACK_SALT + b":" + fallback_seed).digest()


def _derive_subkeys(master_key: bytes) -> tuple[bytes, bytes]:
    enc_key = hashlib.sha256(master_key + b":enc:v1").digest()
    mac_key = hashlib.sha256(master_key + b":mac:v1").digest()
    return enc_key, mac_key


def _sha256_keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    if length <= 0:
        return b""
    blocks: list[bytes] = []
    generated = 0
    counter = 0
    while generated < length:
        block = hashlib.sha256(
            enc_key + nonce + counter.to_bytes(4, "big")
        ).digest()
        blocks.append(block)
        generated += len(block)
        counter += 1
    return b"".join(blocks)[:length]


def get_encryption_status() -> dict[str, Any]:
    """Report encryption-at-rest status without exposing key material."""
    settings = get_settings()
    return {
        "enabled": True,
        "algorithm": "fernet-aes128-hmac-sha256"
        if _HAS_FERNET
        else "sha256-ctr-hmac-sha256",
        "keyConfigured": bool(settings.connector_secret_key.strip()),
    }


def encrypt_secret(plain: str) -> str:
    """Encrypt a connector/tool secret for storage at rest."""
    if not plain:
        return ""

    master_key = _derive_master_key()

    if _HAS_FERNET and Fernet is not None:
        fernet_key = base64.urlsafe_b64encode(master_key)
        token = Fernet(fernet_key).encrypt(plain.encode("utf-8")).decode("ascii")
        return f"{_FERNET_PREFIX}{token}"

    enc_key, mac_key = _derive_subkeys(master_key)
    plaintext_bytes = plain.encode("utf-8")
    nonce = secrets.token_bytes(_NONCE_SIZE)
    keystream = _sha256_keystream(enc_key, nonce, len(plaintext_bytes))
    ciphertext = bytes(a ^ b for a, b in zip(plaintext_bytes, keystream))
    tag = hmac.new(
        mac_key,
        _STDLIB_PREFIX.encode("ascii") + nonce + ciphertext,
        hashlib.sha256,
    ).digest()
    encoded = base64.urlsafe_b64encode(nonce + tag + ciphertext).decode("ascii")
    return f"{_STDLIB_PREFIX}{encoded}"


def decrypt_secret(stored: str) -> str:
    """Decrypt a stored secret, preserving backward compatibility for unprefixed legacy values."""
    if not stored:
        return ""

    if stored.startswith(_FERNET_PREFIX):
        if not _HAS_FERNET or Fernet is None:
            raise ValueError(
                "Backend cryptography.fernet indisponível para descriptografar segredo fernet:v1."
            )
        token = stored[len(_FERNET_PREFIX) :].encode("ascii")
        fernet_key = base64.urlsafe_b64encode(_derive_master_key())
        try:
            return Fernet(fernet_key).decrypt(token).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Segredo criptografado inválido ou adulterado.") from exc

    if stored.startswith(_STDLIB_PREFIX):
        encoded = stored[len(_STDLIB_PREFIX) :]
        try:
            raw = base64.urlsafe_b64decode(encoded.encode("ascii"))
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Payload criptografado inválido.") from exc

        if len(raw) < _NONCE_SIZE + _TAG_SIZE:
            raise ValueError("Payload criptografado truncado.")

        nonce = raw[:_NONCE_SIZE]
        tag = raw[_NONCE_SIZE : _NONCE_SIZE + _TAG_SIZE]
        ciphertext = raw[_NONCE_SIZE + _TAG_SIZE :]

        enc_key, mac_key = _derive_subkeys(_derive_master_key())
        expected_tag = hmac.new(
            mac_key,
            _STDLIB_PREFIX.encode("ascii") + nonce + ciphertext,
            hashlib.sha256,
        ).digest()
        if not hmac.compare_digest(tag, expected_tag):
            raise ValueError("Falha de autenticação do segredo criptografado.")

        keystream = _sha256_keystream(enc_key, nonce, len(ciphertext))
        plaintext_bytes = bytes(a ^ b for a, b in zip(ciphertext, keystream))
        try:
            return plaintext_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError("Conteúdo descriptografado inválido.") from exc

    # Unprefixed legacy plaintext secret: return as-is for backward compatibility
    return stored
