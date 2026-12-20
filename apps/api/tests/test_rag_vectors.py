from __future__ import annotations

import asyncio
import base64
import io
import zipfile

from fastapi.testclient import TestClient

from cotegov_api.main import app
from cotegov_api.rag_vectors import (
    chunk_text,
    cosine_similarity,
    embed_text,
    extract_text_from_file,
    semantic_search_chunks,
)
from cotegov_api.workspace import MAX_WIKI_UPLOAD_BYTES, search_wiki_sources_for_prompt

client = TestClient(app)


def _build_minimal_docx(paragraphs: list[str]) -> bytes:
    ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body_xml = "".join(
        f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>" for text in paragraphs
    )
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{ns}"><w:body>{body_xml}</w:body></w:document>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", document_xml.encode("utf-8"))
    return buf.getvalue()


def test_extract_chunk_and_embedding_primitives():
    # Markdown extraction
    md_text = extract_text_from_file("guia.md", b"# Titulo\nConteudo de licitacao.")
    assert "Conteudo de licitacao." in md_text

    # PDF fallback with literal text and scanned PDF without text
    pdf_with_text = b"%PDF-1.4\n1 0 obj\n<< /Length 44 >>\nstream\nBT (Termo de Referencia Municipal) Tj ET\nendstream\nendobj\n"
    assert "Termo de Referencia Municipal" in extract_text_from_file("edital.pdf", pdf_with_text)

    scanned_pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n"
    assert "PDF sem camada de texto selecionável" in extract_text_from_file("scan.pdf", scanned_pdf)

    # Chunking with overlap
    long_text = " ".join(f"clausula{i}" for i in range(120))
    chunks = chunk_text(long_text, chunk_size=200, overlap=40)
    assert len(chunks) >= 3
    assert all(len(c) <= 200 for c in chunks)

    # Embeddings & cosine similarity in Portuguese (accent-insensitive)
    v_a = embed_text("Repactuação de planilha de custos de terceirização")
    v_b = embed_text("repactuacao planilhas custo terceirizacao")
    v_c = embed_text("manutenção preventiva de ambulâncias hospitalares")
    assert len(v_a) == 64
    assert cosine_similarity(v_a, v_b) > cosine_similarity(v_a, v_c)
    assert cosine_similarity(v_a, v_b) > 0.5


def test_upload_markdown_document_and_persist():
    md_content = (
        "# Manual de Fiscalização de Contratos\n\n"
        "O fiscal deve conferir a regularidade trabalhista, FGTS e INSS "
        "mensalmente antes de atestar a nota fiscal de serviços continuados."
    ).encode("utf-8")
    payload = {
        "filename": "manual_fiscalizacao_contratos.md",
        "content_base64": base64.b64encode(md_content).decode("ascii"),
        "folder": "Manuais Operacionais",
    }

    resp = client.post("/api/v1/workspace/wiki/upload", json=payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["chunksIndexed"] >= 1
    assert body["vectorMode"] in ("pgvector", "postgres", "memory")

    page = body["page"]
    page_id = page["id"]
    assert page["folder"] == "Manuais Operacionais"
    assert "regularidade trabalhista" in page["content"]

    try:
        list_resp = client.get("/api/v1/workspace/wiki")
        assert list_resp.status_code == 200
        assert any(p["id"] == page_id for p in list_resp.json()["pages"])
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page_id}")


def test_upload_docx_and_semantic_rag_retrieval():
    docx_bytes = _build_minimal_docx(
        [
            "Instrução Normativa de Reequilíbrio Econômico-Financeiro",
            (
                "Para pedidos de reequilíbrio econômico-financeiro em contratos "
                "de merenda escolar, a comissão deve exigir notas fiscais "
                "anteriores e pesquisa atualizada de preços de gêneros alimentícios."
            ),
        ]
    )
    payload = {
        "filename": "instrucao_reequilibrio_merenda.docx",
        "content_base64": base64.b64encode(docx_bytes).decode("ascii"),
        "folder": "Normativos",
    }

    resp = client.post("/api/v1/workspace/wiki/upload", json=payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["chunksIndexed"] >= 1
    page = body["page"]
    page_id = page["id"]
    page_code = page["code"]
    assert "merenda escolar" in page["content"]

    try:
        # Verify persisted in wiki list
        wiki_pages = client.get("/api/v1/workspace/wiki").json()["pages"]
        assert any(p["id"] == page_id for p in wiki_pages)

        # Semantic search directly on vector store (no accent, varied phrasing)
        sem_hits = asyncio.run(
            semantic_search_chunks(
                "como revisar precos de alimentos na merenda escolar reequilibrio economico",
                top_k=4,
            )
        )
        assert any(hit["code"] == page_code for hit in sem_hits)

        # End-to-end search_wiki_sources_for_prompt returns the uploaded DOCX
        sources = asyncio.run(
            search_wiki_sources_for_prompt(
                "Qual procedimento para reequilibrio economico de generos alimenticios da merenda?"
            )
        )
        assert any(src["code"] == page_code for src in sources)
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page_id}")


def test_upload_validation_rejects_invalid_base64_and_oversized_files():
    bad_resp = client.post(
        "/api/v1/workspace/wiki/upload",
        json={
            "filename": "invalido.txt",
            "content_base64": "%%%nao-e-base64%%%",
        },
    )
    assert bad_resp.status_code == 400

    oversized_b64 = base64.b64encode(b"a" * (MAX_WIKI_UPLOAD_BYTES + 1)).decode("ascii")
    big_resp = client.post(
        "/api/v1/workspace/wiki/upload",
        json={
            "filename": "grande.txt",
            "content_base64": oversized_b64,
        },
    )
    assert big_resp.status_code == 413
