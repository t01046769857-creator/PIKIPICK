import json
from pathlib import Path
import tempfile
import unittest

import faiss

from backend.rag import NuriRagService, RagError
from backend.settings import Settings


class NuriRagTests(unittest.TestCase):
    """Exercise the real RAG loader/search path with a test-only index.

    Production PDFs and the generated vector store are intentionally excluded
    from source control. The fixture below writes the same manifest, FAISS
    index, and chunk metadata that the service loads.
    """

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(prefix="pikipick-rag-test-")
        store = Path(self.temp_dir.name)
        settings = Settings(rag_vector_store_dir=str(store))
        service = NuriRagService(settings)
        document_types = ("notice", "explanation", "play_understanding", "play_implementation")
        documents = [
            {
                "document_id": f"test-doc-{index}",
                "document_title": f"Test Nuri source {index}",
                "document_type": document_type,
                "original_filename": f"test-{index}.pdf",
                "file_sha256": (chr(96 + index) * 64),
                "page_count": page_count,
                "text_missing_pages": [],
                "text_unusable_pages": [],
            }
            for index, (document_type, page_count) in enumerate(zip(document_types, (100, 100, 100, 273)), start=1)
        ]
        chunks = [
            {
                "chunk_id": "test-doc-1:p1:c1",
                "text": "누리과정의 구성 방향과 놀이 중심 교육을 설명하는 테스트 근거입니다.",
                "document_id": "test-doc-1",
                "document_title": "Test Nuri source 1",
                "document_type": "notice",
                "original_filename": "test-1.pdf",
                "file_sha256": "a" * 64,
                "pdf_page_index": 0,
                "pdf_page_number": 1,
                "printed_page_label": None,
                "chapter": "구성 방향",
                "section": "놀이 중심",
                "curriculum_area": "play",
                "content_category": "principle",
                "content_item": "놀이 중심 교육",
            },
            {
                "chunk_id": "test-doc-2:p2:c1",
                "text": "유아의 놀이를 관찰하고 지원하는 교육과정 운영 원리입니다.",
                "document_id": "test-doc-2",
                "document_title": "Test Nuri source 2",
                "document_type": "explanation",
                "original_filename": "test-2.pdf",
                "file_sha256": "b" * 64,
                "pdf_page_index": 1,
                "pdf_page_number": 2,
                "printed_page_label": None,
                "chapter": "운영",
                "section": "관찰",
                "curriculum_area": "play",
                "content_category": "practice",
                "content_item": "놀이 관찰",
            },
            {
                "chunk_id": "test-doc-3:p3:c1",
                "text": "유아의 자율성과 탐구를 존중하는 놀이 환경의 예시입니다.",
                "document_id": "test-doc-3",
                "document_title": "Test Nuri source 3",
                "document_type": "play_understanding",
                "original_filename": "test-3.pdf",
                "file_sha256": "c" * 64,
                "pdf_page_index": 2,
                "pdf_page_number": 3,
                "printed_page_label": None,
                "chapter": "놀이",
                "section": "탐구",
                "curriculum_area": "play",
                "content_category": "environment",
                "content_item": "탐구 환경",
            },
        ]
        vectors = service.embedder.embed([chunk["text"] for chunk in chunks])
        index = faiss.IndexFlatIP(service.embedder.dimension)
        index.add(vectors)
        faiss.write_index(index, str(store / "nuri.faiss"))
        (store / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
        (store / "manifest.json").write_text(json.dumps({
            "schema_version": 1,
            "status": "ready",
            "embedding_model": service.embedder.model_name,
            "chunk_count": len(chunks),
            "documents": documents,
        }, ensure_ascii=False), encoding="utf-8")
        self.service = NuriRagService(settings)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_nuri_rag_manifest_uses_four_local_source_pdfs(self):
        manifest = self.service.health()["manifest"]
        self.assertIsNotNone(manifest)
        self.assertEqual(manifest["status"], "ready")
        self.assertEqual(len(manifest["documents"]), 4)
        self.assertEqual(sum(item["page_count"] for item in manifest["documents"]), 573)
        self.assertTrue(all(len(item["file_sha256"]) == 64 for item in manifest["documents"]))
        self.assertTrue(self.service.health()["indexed"])

    def test_nuri_rag_search_returns_real_chunk_metadata(self):
        result = self.service.search("누리과정의 구성 방향", limit=3)
        self.assertTrue(result["results"])
        source = result["results"][0]
        self.assertIn(source["document_type"], {"notice", "explanation", "play_understanding", "play_implementation"})
        self.assertGreaterEqual(source["pdf_page_number"], 1)
        self.assertTrue(source["file_sha256"])
        self.assertIn("chunk_id", source)

    def test_missing_index_remains_an_error(self):
        with tempfile.TemporaryDirectory(prefix="pikipick-rag-empty-") as empty:
            service = NuriRagService(Settings(rag_vector_store_dir=empty))
            with self.assertRaises(RagError) as error:
                service.search("누리과정")
            self.assertEqual(error.exception.code, "rag_not_indexed")
