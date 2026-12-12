"""POC 2: Free local embeddings (FastEmbed) + Qdrant payload-partitioned multi-tenancy."""

from pathlib import Path
import uuid
import pdfplumber
from fastembed import TextEmbedding
from qdrant_client import QdrantClient, models

SAMPLE_DIR = Path(__file__).parent / "sample-docs"
QDRANT_PATH = Path(__file__).parent / "qdrant_poc_db"
COLLECTION = "flowpilot_chunks"
MODEL_NAME = "BAAI/bge-small-en-v1.5"


def extract_page_chunks(pdf_path: Path, tenant_id: str, document_id: str) -> list[dict]:
    chunks = []
    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                chunks.append(
                    {
                        "id": str(uuid.uuid4()),
                        "tenantId": tenant_id,
                        "documentId": document_id,
                        "documentName": pdf_path.name,
                        "pageNumber": page_num,
                        "chunkIndex": 0,
                        "text": text,
                    }
                )
    return chunks


def main() -> None:
    embedder = TextEmbedding(model_name=MODEL_NAME)
    sample_vec = list(embedder.embed(["probe"]))[0]
    dim = len(sample_vec)
    print(f"Loaded {MODEL_NAME} with dimension={dim}")

    client = QdrantClient(path=str(QDRANT_PATH))
    if client.collection_exists(COLLECTION):
        client.delete_collection(COLLECTION)

    client.create_collection(
        collection_name=COLLECTION,
        vectors_config=models.VectorParams(size=dim, distance=models.Distance.COSINE),
    )
    client.create_payload_index(
        collection_name=COLLECTION,
        field_name="tenantId",
        field_schema=models.KeywordIndexParams(type="keyword", is_tenant=True),
    )
    client.create_payload_index(
        collection_name=COLLECTION,
        field_name="documentId",
        field_schema=models.PayloadSchemaType.KEYWORD,
    )

    records: list[dict] = []
    for pdf_file in (SAMPLE_DIR / "coolbreeze").glob("*.pdf"):
        records.extend(extract_page_chunks(pdf_file, tenant_id="coolbreeze_001", document_id=pdf_file.stem))
    for pdf_file in (SAMPLE_DIR / "desertfrost").glob("*.pdf"):
        records.extend(extract_page_chunks(pdf_file, tenant_id="desertfrost_002", document_id=pdf_file.stem))

    vectors = list(embedder.embed([r["text"] for r in records]))
    points = [
        models.PointStruct(id=r["id"], vector=v.tolist(), payload=r)
        for r, v in zip(records, vectors)
    ]
    client.upsert(collection_name=COLLECTION, points=points)
    print(f"Upserted {len(points)} chunks across 2 tenants.")

    # Test 1: Query as CoolBreeze
    query_vec = list(embedder.embed(["What is the diagnostic inspection fee?"]))[0].tolist()
    cb_hits = client.query_points(
        collection_name=COLLECTION,
        query=query_vec,
        query_filter=models.Filter(
            must=[models.FieldCondition(key="tenantId", match=models.MatchValue(value="coolbreeze_001"))]
        ),
        limit=3,
    ).points

    assert len(cb_hits) > 0
    assert all(hit.payload["tenantId"] == "coolbreeze_001" for hit in cb_hits)
    assert not any("DF-SECRET-99" in hit.payload["text"] for hit in cb_hits)
    print(f"CoolBreeze top hit: {cb_hits[0].payload['documentName']} p.{cb_hits[0].payload['pageNumber']} (score={cb_hits[0].score:.3f})")

    # Test 2: Query as DesertFrost
    df_hits = client.query_points(
        collection_name=COLLECTION,
        query=query_vec,
        query_filter=models.Filter(
            must=[models.FieldCondition(key="tenantId", match=models.MatchValue(value="desertfrost_002"))]
        ),
        limit=3,
    ).points
    assert len(df_hits) == 1
    assert df_hits[0].payload["tenantId"] == "desertfrost_002"
    assert "99 AED" in df_hits[0].payload["text"]
    print(f"DesertFrost top hit: {df_hits[0].payload['documentName']} p.{df_hits[0].payload['pageNumber']}")

    # Test 3: Clean delete of CoolBreeze rate-card-2026
    client.delete(
        collection_name=COLLECTION,
        points_selector=models.FilterSelector(
            filter=models.Filter(
                must=[
                    models.FieldCondition(key="tenantId", match=models.MatchValue(value="coolbreeze_001")),
                    models.FieldCondition(key="documentId", match=models.MatchValue(value="rate-card-2026")),
                ]
            )
        ),
    )
    remaining_rate_card = client.scroll(
        collection_name=COLLECTION,
        scroll_filter=models.Filter(
            must=[
                models.FieldCondition(key="tenantId", match=models.MatchValue(value="coolbreeze_001")),
                models.FieldCondition(key="documentId", match=models.MatchValue(value="rate-card-2026")),
            ]
        ),
    )[0]
    assert len(remaining_rate_card) == 0, "Expected 0 vectors left after document deletion"
    print("POC 2 PASSED: Tenant isolation and document vector cleanup verified.")


if __name__ == "__main__":
    main()
