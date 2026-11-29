# MAXGAIN 제품검색 v1 운영 기준선 — 2026-11-29

이 문서의 v1 완료는 현재 운영에 반영된 제품검색 기준선을 고정한다는 뜻이다. 규격 조건검색이나 이미지 Hub 절체까지 완료했다는 판정은 아니다. 합성 샘플은 운영 완료 근거에서 제외한다.

## 운영 범위와 근거

- 공개 저장소: ceranix26/maxgain-homepage. 원격 main 커밋 2636e976898869e65385e37230e4b560a370a687을 11월 29일 20시대 KST에 다시 읽어 확인했다. 이 커밋은 재고 JSON 한 파일만 갱신했다.
- 마지막 공개 HTTP 읽기: 2026-11-29 15:55 KST, Codespace 요청 기준. /product-search 200, SHA f6d2e5f86feb7185b4f724b7c60869fbd21a79aeeeadb5dd18560a0923f64795. 이번 문서 작업에서 브라우저 조작은 다시 시험하지 않았다.
- /data/inventory-status.json: HTTP 200, 기준일 20261129, 정확 PN 13,166건, SHA 4df5c5f258616fd1737ed7bc331b55a8f46620e8e73eb1c7efdeb3de21df4149. 같은 main 커밋의 파일과 바이트 일치.
- /data/catalog-display-specs.v1.json: HTTP 200, SHA 7cf8df785d110a31aeaa7455ae890ce9e8a9acbababf7c80cbe6ed49dfa121b0. Walsin 정확 PN 2건의 승인 표시 규격 4건·12건. 11월 26일 PC/모바일 상세 표시 검증을 오늘 시험으로 승격하지 않는다.
- /data/catalog-facet-index.v1.json: HTTP 404. 공개 조건검색 자료가 없어 기존 품번검색 안내 경로를 사용한다.
- 재고는 Hub가 활성 MAXGAIN 품목과 ECOUNT READ 재고를 결합해 정적 JSON으로 게시한다. 브라우저는 ERP 키나 실수량을 받지 않는다. legacy 제조사·별칭·이미지는 기존 정적 자료다.

## v1 후속 backlog

1. 규격 조건검색 발행: Hub의 현재 승인 이력·공식 원본 SHA·정확 활성 PN·대칭 공차 파생 정책 검증과 private manifest, 발행 직전 최신성·Git parent/CAS·게시 ACK가 남았다. 11월 29일 공개형 후보 2 PN의 소비기 사전검사는 후보 SHA 912bbc17409f584e789d1d6e1ef0517b24b8f1e77e3310c2bd59568fd88045e1 및 당일 재고 SHA로 통과했지만 publicationAllowedByThisReport=false다. 후보는 공개 파일이 아니다. 이미 승인된 ±1%를 재승인 요청하거나 DB의 미승인 bounds를 승인으로 바꾸지 않는다.
2. 제품이미지 Hub 절체: Hub 이미지 수신·검토·게시의 실운영 연결, 기존 직접 이미지 GitHub Action 중단·복구 검증이 남았다. 합성 6파일 소비기 검사는 운영 이미지 발행 근거가 아니다.
3. 운영 복구 관측: 재고 공개 SHA와 커밋은 확인했지만 서버 내부 cron/pending/게시 실패 후 복구 로그는 이번에 재확인하지 않았다. 공개 브라우저의 현재 품번검색·이미지·모바일 조작도 이번 문서 작업에서 재시험하지 않았다.
4. 회사 분리 경계: 기존 공개 사이트는 MAXGAIN용이다. product-specs·제조사·별칭·이미지 정적 자료에는 회사 필드가 없어 CERANIX로 자동 복사하지 않는다. 새 CERANIX 공개 사이트는 현재 범위 밖이다.

지금 새로 필요한 사람 판단은 0건이다. 위 1~3번은 기술 산출물과 실제 관측이 먼저 필요하다.

## 비공개 복구 근거

- 현재 운영 커밋 전체의 Git 추적 소스 압축: .private-backups/homepage-v1-source-2636e97.tar.gz, SHA256 1d415413a4a731f2aadd7cf39bf7f199054f994d1d40b8233e8411ea05e35add, 326개 archive entry. 압축본은 공개 저장소에 포함하지 않는다.
- 같은 커밋의 공개 검색 JSON 6파일과 참조 WebP 1파일: .private-backups/public-search-2636e97/. manifest.json SHA256 b3742aa0d9f505bef61a437622459d23b4062c187dba7dadbcc6d89b05e6d28f. 검증기로 7개 파일의 바이트 SHA·구조·facet 부재를 확인했다.
- 복구는 대상 커밋의 깨끗한 checkout에서 manifest의 원바이트를 복사하고 구조·SHA를 검사한 뒤 별도 게시 판단을 한다. 이전 dbdf160 백업은 역사 자료로 보존하지만 현재 재고의 복원본으로 쓰지 않는다.
- 원래 Codespace 작업 폴더의 미커밋 변경, 비밀파일, Hub 원본·승인 원장, 실제 공개 JSON은 이 문서 커밋에 넣지 않는다.

상세 상태는 [제품검색 백엔드 목차](PRODUCT-SEARCH-BACKEND.md), [절체 복구 기록](../scripts/hub-migration/RECOVERY-MANIFEST.md), [이미지 절체 절차](PRODUCT-IMAGE-HUB-CUTOVER.md)를 참조한다.
