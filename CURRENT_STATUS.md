# MAXGAIN 홈페이지 제품검색 — 현재 상태

## 운영 확인

2026-12-03 09:00 KST 기준 GitHub `main`은 `ec3ae4d0c7c0038163791f3af8a4a7bdbfcdb769`다. 아래 공개 JSON 세 파일은 HTTP 200을 반환했고, 이 커밋의 파일과 SHA256이 일치했다.

| 공개 파일 | 확인 결과 |
| --- | --- |
| `data/inventory-status.json` | 12월 2일 13:47 KST 갱신, 기준일 12월 2일, 품번 13,166건 |
| `data/catalog-display-specs.v1.json` | 상세 표시 규격 품번 77건 |
| `data/catalog-facet-index.v1.json` | 조건검색 품번 2건. 12월 2일 12:33 KST에 확인한 404는 이번 조회에서 해소됨 |

이번 확인 범위는 공개 JSON과 GitHub 파일의 일치 여부다. 브라우저 검색과 필터 조작, Cloudflare 체크가 누락됐던 원인, 12월 3일 재고 수집 및 게시 작업의 내부 상태는 미확인이다. 공개 재고는 12월 2일 기준이다.

## 남은 작업

1. Hub에서 12월 3일 재고 수집·게시 기록을 확인하고 당일 공개 SHA를 대조한다. 새 Hub 경로로 절체할 때는 기존 정기 게시의 진행 중 작업을 확인하고 게시 주체를 한 곳으로 유지한다.
2. 공개 화면에서 조건검색 두 품번, 기존 품번검색 및 상세 규격을 확인한다.
3. Hub 제품이미지 게시 경로를 검증하고 기존 이미지 Action의 절체·복구를 확인한다.

현재 새로 필요한 사용자 판단은 0건이다. 다음 확인은 Hub의 12월 3일 재고 실행 기록과 공개 반영 여부다.

## 근거와 복구

- [v1 운영 기준선과 백업 해시](docs/PRODUCT-SEARCH-V1-BASELINE-20261129.md) · [문서 목차](docs/PRODUCT-SEARCH-BACKEND.md) · [절체 복구 기록](scripts/hub-migration/RECOVERY-MANIFEST.md) · [이미지 절체 절차](docs/PRODUCT-IMAGE-HUB-CUTOVER.md)
- v1 복구 백업은 11월 29일 기준이다. 최신 공개 파일 검증과 백업 기준 시점은 위 기록에서 확인할 수 있다.
