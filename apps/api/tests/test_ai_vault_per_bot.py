import asyncio
import json

import httpx
import pytest

from cotegov_api import ai_provider
from cotegov_api.crypto import decrypt_secret


@pytest.fixture(autouse=True)
def isolate_ai_memory_stores(monkeypatch):
    async def no_db():
        return None

    monkeypatch.setattr(ai_provider, "_get_db", no_db)
    monkeypatch.setattr(ai_provider, "_MEMORY_AI_CONFIG", None)
    ai_provider._MEMORY_AI_VAULT.clear()
    yield
    ai_provider._MEMORY_AI_VAULT.clear()


def test_vault_saves_deepseek_and_gemini_simultaneously_and_masks_keys():
    deepseek_key = "sk-deepseek-secret-key-111122223333"
    gemini_key = "AIzaSyGeminiSecretKey-999988887777"

    async def _run():
        res1 = await ai_provider.save_vault_provider(
            preset="deepseek",
            base_url="https://api.deepseek.com/v1",
            model="deepseek-chat",
            api_key=deepseek_key,
            set_as_default=True,
        )
        res2 = await ai_provider.save_vault_provider(
            preset="gemini",
            base_url="https://generativelanguage.googleapis.com/v1beta/openai",
            model="gemini-2.5-flash",
            api_key=gemini_key,
            set_as_default=False,
        )
        vault = await ai_provider.list_ai_provider_vault()
        return res1, res2, vault

    res1, res2, vault = asyncio.run(_run())

    assert res1["defaultPreset"] == "deepseek"
    assert res1["defaultMode"] == "openai_compatible"
    assert len(res2["providers"]) == 2
    assert vault["defaultPreset"] == "deepseek"
    assert vault["defaultMode"] == "openai_compatible"

    serialized = json.dumps(vault)
    assert deepseek_key not in serialized
    assert gemini_key not in serialized

    by_preset = {p["preset"]: p for p in vault["providers"]}
    assert set(by_preset.keys()) == {"deepseek", "gemini"}

    ds = by_preset["deepseek"]
    assert ds["baseUrl"] == "https://api.deepseek.com/v1"
    assert ds["model"] == "deepseek-chat"
    assert ds["hasApiKey"] is True
    assert ds["apiKeyMask"] == "sk-dee••••3333"
    assert ds["isDefault"] is True
    assert ds["updatedAt"]

    gm = by_preset["gemini"]
    assert gm["baseUrl"] == "https://generativelanguage.googleapis.com/v1beta/openai"
    assert gm["model"] == "gemini-2.5-flash"
    assert gm["hasApiKey"] is True
    assert gm["apiKeyMask"] == "AIzaSy••••7777"
    assert gm["isDefault"] is False
    assert gm["updatedAt"]

    # Encrypted at rest and decryptable back to original keys
    assert ai_provider._MEMORY_AI_VAULT["deepseek"]["api_key_encrypted"] != deepseek_key
    assert (
        decrypt_secret(ai_provider._MEMORY_AI_VAULT["deepseek"]["api_key_encrypted"])
        == deepseek_key
    )
    assert (
        decrypt_secret(ai_provider._MEMORY_AI_VAULT["gemini"]["api_key_encrypted"])
        == gemini_key
    )

    # Updating Gemini model without passing api_key preserves its existing key
    async def _update_gemini():
        return await ai_provider.save_vault_provider(
            preset="gemini",
            base_url="https://generativelanguage.googleapis.com/v1beta/openai",
            model="gemini-2.5-pro",
            api_key=None,
            set_as_default=False,
        )

    updated = asyncio.run(_update_gemini())
    updated_gm = {p["preset"]: p for p in updated["providers"]}["gemini"]
    assert updated_gm["model"] == "gemini-2.5-pro"
    assert updated_gm["hasApiKey"] is True
    assert updated_gm["apiKeyMask"] == "AIzaSy••••7777"


def test_vault_saves_and_lists_omniroute_without_exposing_api_key():
    omniroute_key = "omniroute-secret-key-123456789"

    async def _run():
        return await ai_provider.save_vault_provider(
            preset="omniroute",
            base_url="https://gateway.example/v1",
            model="free-or-paid-model",
            api_key=omniroute_key,
        )

    vault = asyncio.run(_run())

    assert omniroute_key not in json.dumps(vault)
    provider = next(item for item in vault["providers"] if item["preset"] == "omniroute")
    assert provider["baseUrl"] == "https://gateway.example/v1"
    assert provider["model"] == "free-or-paid-model"
    assert provider["hasApiKey"] is True
    assert provider["apiKeyMask"] == "omniro••••6789"
    assert ai_provider._MEMORY_AI_VAULT["omniroute"]["api_key_encrypted"] != omniroute_key


def test_delete_vault_provider_removes_only_target_preset():
    async def _run():
        await ai_provider.save_vault_provider(
            preset="deepseek",
            base_url="https://api.deepseek.com/v1",
            model="deepseek-chat",
            api_key="sk-deepseek-keep-me-1234",
            set_as_default=True,
        )
        await ai_provider.save_vault_provider(
            preset="gemini",
            base_url="https://generativelanguage.googleapis.com/v1beta/openai",
            model="gemini-2.5-flash",
            api_key="AIzaSy-remove-me-5678",
            set_as_default=False,
        )
        return await ai_provider.delete_vault_provider("gemini")

    vault = asyncio.run(_run())
    presets = [p["preset"] for p in vault["providers"]]
    assert presets == ["deepseek"]
    assert vault["defaultPreset"] == "deepseek"


def test_save_vault_provider_local_rules_validation():
    async def _invalid_local():
        await ai_provider.save_vault_provider(
            preset="local",
            base_url="",
            model="",
            set_as_default=False,
        )

    with pytest.raises(ValueError):
        asyncio.run(_invalid_local())

    async def _local_as_default():
        await ai_provider.save_vault_provider(
            preset="deepseek",
            base_url="https://api.deepseek.com/v1",
            model="deepseek-chat",
            api_key="sk-deepseek-key-9999",
            set_as_default=True,
        )
        return await ai_provider.save_vault_provider(
            preset="local",
            base_url="",
            model="",
            set_as_default=True,
        )

    vault = asyncio.run(_local_as_default())
    assert vault["defaultMode"] == "local_rules"
    assert vault["defaultPreset"] == "local"
    assert vault["providers"][0]["preset"] == "deepseek"
    assert vault["providers"][0]["isDefault"] is False


def test_run_governed_agent_provider_preset_local_forces_local_rules(monkeypatch):
    called_external = False

    class FailingAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, *args, **kwargs):
            nonlocal called_external
            called_external = True
            raise AssertionError("External LLM should not be called when provider_preset='local'")

    monkeypatch.setattr(httpx, "AsyncClient", FailingAsyncClient)

    async def _run():
        await ai_provider.save_ai_provider_config(
            mode="openai_compatible",
            preset="deepseek",
            base_url="https://api.deepseek.com/v1",
            model="deepseek-chat",
            api_key="sk-deepseek-org-default-9999",
        )
        return await ai_provider.run_governed_agent(
            bot_id="rh",
            bot_name="Assistente de RH",
            bot_role="Gestão de Pessoas e Licenças",
            prompt="Quais documentos são necessários para solicitar licença prêmio de servidor efetivo?",
            provider_preset="local",
        )

    result = asyncio.run(_run())
    assert called_external is False
    assert result["providerUsed"] == "api:local_rules"


def test_run_governed_agent_per_bot_vault_override_uses_deepseek_and_model_override(
    monkeypatch,
):
    captured: dict = {}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "reply": "Análise jurídica preliminar concluída com base na Lei 14.133/2021.",
                                    "classification": "Licitações · Fase Preparatória",
                                    "targetQueue": "Pregoeiro · Mesa de revisão",
                                    "confidence": "alta",
                                    "draftTitle": "Checklist ETP — Pregão Eletrônico",
                                    "draftBody": "1. Conferir Estudo Técnico Preliminar.\n2. Validar pesquisa de preços.",
                                }
                            )
                        }
                    }
                ]
            }

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, headers=None, json=None, **kwargs):
            captured["url"] = url
            captured["headers"] = headers or {}
            captured["json"] = json or {}
            return FakeResponse()

    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)

    deepseek_key = "sk-deepseek-vault-secret-4242"
    gemini_key = "AIzaSy-gemini-default-secret-1111"

    async def _run():
        # Org default is Gemini
        await ai_provider.save_vault_provider(
            preset="gemini",
            base_url="https://generativelanguage.googleapis.com/v1beta/openai",
            model="gemini-2.5-flash",
            api_key=gemini_key,
            set_as_default=True,
        )
        # DeepSeek is saved in vault as secondary provider
        await ai_provider.save_vault_provider(
            preset="deepseek",
            base_url="https://api.deepseek.com/v1",
            model="deepseek-chat",
            api_key=deepseek_key,
            set_as_default=False,
        )
        # Bot overrides to DeepSeek + deepseek-reasoner
        return await ai_provider.run_governed_agent(
            bot_id="pregoeiro",
            bot_name="Pregoeiro Assistente",
            bot_role="Licitações e Contratos",
            prompt="Quais itens obrigatórios devem constar no Estudo Técnico Preliminar conforme a Lei 14.133?",
            provider_preset="deepseek",
            model_override="deepseek-reasoner",
        )

    result = asyncio.run(_run())

    assert captured["url"] == "https://api.deepseek.com/v1/chat/completions"
    assert captured["headers"]["Authorization"] == f"Bearer {deepseek_key}"
    assert captured["json"]["model"] == "deepseek-reasoner"
    assert result["providerUsed"] == "ai:deepseek-reasoner"
    assert "Lei 14.133" in result["reply"]


def test_streaming_sse_ignores_empty_choices_and_null_content(monkeypatch):
    calls = []

    class StreamResponse:
        status_code = 200
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        def raise_for_status(self): pass
        async def aiter_lines(self):
            yield 'data: {"choices": []}'
            yield 'data: {"choices": [{"delta": {"content": null}}]}'
            yield 'data: [DONE]'

    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"choices": [{"message": {"content": "Resposta real da LLM."}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        def stream(self, *args, **kwargs):
            calls.append(("stream", kwargs["json"]["stream"]))
            return StreamResponse()
        async def post(self, *args, **kwargs):
            calls.append(("post", kwargs["json"]["stream"]))
            return Response()

    async def fake_config():
        return {"mode": "openai_compatible", "base_url": "https://llm.example/v1", "api_key": "secret", "model": "mock", "preset": "custom"}

    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    deltas = []
    async def on_delta(piece): deltas.append(piece)

    result = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Explique o procedimento administrativo para revisão humana.", on_delta=on_delta,
    ))
    assert result["reply"] == "Resposta real da LLM."
    assert result["providerUsed"] == "ai:mock"
    assert calls == [("stream", True), ("post", False)]
    assert deltas == ["Resposta real da LLM."]


def test_streaming_http_503_falls_back_to_non_streaming(monkeypatch):
    calls = []

    class StreamResponse:
        status_code = 503
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        def raise_for_status(self): pass
        async def aiter_lines(self): return

    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"choices": [{"message": {"content": "Gateway respondeu sem streaming."}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        def stream(self, *args, **kwargs):
            calls.append(kwargs["json"]["stream"])
            return StreamResponse()
        async def post(self, *args, **kwargs):
            calls.append(kwargs["json"]["stream"])
            return Response()

    async def fake_config():
        return {"mode": "openai_compatible", "base_url": "https://llm.example/v1", "api_key": "secret", "model": "mock", "preset": "custom"}
    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    result = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Explique o procedimento administrativo para revisão humana.", on_delta=lambda _piece: asyncio.sleep(0),
    ))
    assert result["reply"] == "Gateway respondeu sem streaming."
    assert result["providerUsed"] == "ai:mock"
    assert calls == [True, False]


@pytest.mark.parametrize("status,reason", [(401, "chave de API recusada"), (402, "saldo insuficiente"), (503, "temporariamente indisponível")])
def test_llm_http_errors_are_reported_honestly(monkeypatch, status, reason):
    class FakeClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        async def post(self, url, headers=None, json=None):
            return httpx.Response(status, request=httpx.Request("POST", url))

    async def fake_config():
        return {"mode": "openai_compatible", "base_url": "https://llm.example/v1", "api_key": "never-log-this-key", "model": "mock", "preset": "custom"}
    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    result = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Explique o procedimento administrativo para revisão humana.",
    ))
    assert f"HTTP {status}" in result["reply"]
    assert reason in result["reply"]
    assert result["showDraftCard"] is False
    assert "Analisei a solicitação sob a ótica de" not in result["reply"]
    assert "never-log-this-key" not in result["reply"]
