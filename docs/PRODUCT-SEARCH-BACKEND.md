# MAXGAIN 제품검색 백엔드 — 상태와 문서 목차

**첫 진입점:** [현재 상태](../CURRENT_STATUS.md). 운영 기준선의 세부 근거는 [2026-11-29 v1 운영 기준선](PRODUCT-SEARCH-V1-BASELINE-20261129.md)에 있다. 아래 본문은 11월 28일 조사 기록이며 이후 상태로 자동 갱신되지 않는다.

마지막 공개 읽기 확인: **2026-11-28 19:51 KST**. 대상은 GitHub `ceranix26/maxgain-homepage`의 `main` `350d44498aa78a26d402bb070e6dcd368c236957`와 `www.maxgain.co.kr` 정적 응답이다. 아래 HTTP 결과는 Codespace의 기본 `curl` GET에서 확인했다. 01:25 KST의 별도 비교에서는 같은 Codespace의 기본 Python `urllib`가 모든 경로에서 HTTP 403을 받았다. Python 결과를 이번에 다시 시험하지 않았으며, 이를 방문자 전체 장애나 조건검색 파일의 상태와 혼동하지 않는다. 이 확인에는 실제 방문자 브라우저 클릭 시험과 Hub DB·서버 로그 조회가 포함되지 않는다.

## 어디에서 무엇을 읽는가

| 데이터·기능 | 운영 경로와 현재 확인 | 판정 |
|---|---|---|
| 제품검색 페이지 | `/product-search`, HTTP 200, SHA `f6d2e5f86feb7185b4f724b7c60869fbd21a79aeeeadb5dd18560a0923f64795` | 정적 페이지 제공 확인. 이번 브라우저 조작 미검증 |
| 재고 | `data/inventory-status.json`, HTTP 200, SHA `88d54d300684d75404b067be368a01e8b677b952354f3b3a47c0fe36646ec714`, `baseDate=20261128`, 정확 PN 13,166건 | Hub 수집 후 정적 JSON 게시. 공개 바이트 SHA가 `main`의 같은 파일과 일치. 브라우저가 ERP를 직접 조회하지 않음 |
| 승인 규격 표시 | `data/catalog-display-specs.v1.json`, HTTP 200, SHA `7cf8df785d110a31aeaa7455ae890ce9e8a9acbababf7c80cbe6ed49dfa121b0` | Walsin 정확 PN 2건: 1003의 4필드, 1004의 12필드. 공개 파일의 승인 상태 구조 검증됨 |
| 규격 조건검색 | `data/catalog-facet-index.v1.json`, HTTP 404 | 현재 공개 산출물 부재. UI 소비기는 경로를 요청하고 404에서는 품번검색 안내로 돌아감. Hub의 현재 승인·공차 계약 및 trusted publisher 확인 필요 |
| legacy 제품·제조사·별칭·이미지 | `data/product-specs.json`, `product-manufacturers.json`, `product-aliases.json`, `product-image-index.json`과 로컬 WebP | 정적 자료. legacy 후보를 Hub 공식 승인이나 ERP 품목 연결로 자동 승격하지 않음 |

재고·표시 JSON은 코드에서 로드하는 공개 산출물이다. 이 표의 SHA는 **11월 28일 해당 시각의 응답**이며 이후 갱신을 보증하지 않는다. 이번 `main`의 `350d444`는 08:15:05 KST에 Hub 명의로 `data/inventory-status.json` 한 파일만 갱신했고 공개 SHA와 일치했다. 서버 내부 cron/pending/정리 로그는 이번에 조회하지 않았다. GitHub API에서 옛 ECOUNT workflow는 `disabled_manually`, 이미지 workflow는 `active`였다. 이미지 workflow의 가장 최근 실행 기록은 2026-10-29 17:37 KST 성공이며 11월 28일 새 실행은 확인되지 않았다. 현재 main의 specs에는 원격 이미지 URL 참조 0건이지만, 이미지 workflow의 직접 외부 GET 경로는 활성 구성으로 남아 있다. 제조사·Mouser 직접수집 스크립트의 현재 실행 여부는 미확인이다. 외부 API를 직접 호출하는 코드가 저장소에 남아 있는 것과 **지금 실행 중인 것**을 구분한다.

## 현재 운영, 격리 후보, 남은 연결

1. **운영:** 품번검색 페이지·정적 재고·legacy 상세·승인 규격 표시(2품번). 11월 28일 공개 재고 한 주기 게시를 공개 바이트 SHA와 Git 커밋에서 확인했으나 내부 실패 복구 상태는 별도 관측 대상이다.
2. **격리 후보:** `/workspaces/maxgain-cutover-recovery`의 `codex/hub-cutover-recovery-20261128`는 별도 원격 보존 브랜치다. [복구 기록](../scripts/hub-migration/RECOVERY-MANIFEST.md)에 감사 브랜치 출처, 새로 재구성한 검증 도구, 실제 시험과 private 백업을 구분했다. 이 브랜치의 코드는 `main` 운영·공개에 반영되지 않았다. 격리 브랜치의 로컬 정적 재고는 11월 27일 snapshot으로, **오늘 공개 재고의 11월 28일 SHA와 다르다**. 실제 게시 전 검사는 오늘 공개 바이트와 Hub가 고정한 SHA를 새로 전달해 실행해야 한다.
3. **미완료:** 조건검색용 승인 facet 산출물과 Hub trusted 게시기 결합. Hub에서 `tolerance_percent=±1%`가 승인됐다는 이전 운영 READ 기록과 별개로, `tolerance_bounds_percent`의 게시 해석과 현행 revision/review chain을 발행 시 검증해야 한다. 기존 승인을 다시 요청하거나 미승인 값을 승인으로 바꾸지 않는다.
4. **이미지 후속:** Hub의 실제 제품이미지 core 합성 후보 6파일을 private에서 SHA 교차 검증했지만, 실운영 이미지 수집·검토·게시 경로로 승격된 것은 아니다. 옛 이미지 Action과 Hub 수집 경로의 운영 절체도 미확인이다.

### 11월 28일 로컬 준비 현황

격리 브랜치에는 공개 전 facet 소비검사 `verify-facet-release.mjs`와 합성 7회귀, 제품이미지 SHA 후보검사, 고정 Git 커밋의 private 백업·손상 후 원바이트 정정 리허설이 있다. 이는 Hub의 현행 승인 lineage·원본 receipt 검증이나 실제 게시 성공을 대신하지 않는다. 실제 승인 facet 후보 파일을 아직 받지 못했으므로 공개 `data/catalog-facet-index.v1.json`은 생성하거나 추가하지 않았다.

### 정리 기록

- 삭제: `SETUP-ECOUNT-INVENTORY.md` 1파일. 옛 GitHub Actions의 ECOUNT 직접호출·Secrets 등록·수동 실행을 현재 설정처럼 안내해 운영 경로와 충돌했다. 파일은 원격 `main`의 이전 Git 기록 `dbdf160`에서 `git show dbdf160:SETUP-ECOUNT-INVENTORY.md`로 재현할 수 있다. 고유 승인·실패 근거는 포함하지 않았다.
- 과거 [프로젝트 기록](PROJECT-STATE.md)의 폐기된 “New Copilot Chat Start Prompt” 실행문만 제거했다. 10월 Johanson/Walsin 수집 수치·원문 판정·실패·검토 기록은 역사 자료로 남겼다.
- `.private-backups/public-search-dbdf160`의 정상본 바이트 백업과 `.private-backups/hub-image-synthetic`의 합성 fixture는 **삭제하지 않았다**. 둘 다 Git 제외 경로이며 원본/업무 DB·원장·기존 dirty 작업도 정리 대상이 아니다.
- 현재 Git 추적 변경에 재생성 캐시나 임시 로그는 없었다. 출처를 확인할 수 없는 파일을 불필요하다고 추정해 삭제하지 않았다.

## 사람 판단과 기술 대기 분리 — 2026-11-28

**지금 즉시 요청할 사람 판단: 0건.** Walsin 두 품번의 기존 `±1%` 승인을 반복 요청하지 않는다. 규격 조건검색 404는 Hub의 현행 승인 투영·trusted 게시기와 홈페이지 후보 검사/발행 절차가 남은 기술 작업이다. 새 실제 이미지가 없어도 이미지 API/게시·복구의 합성·격리 기술 검증을 진행할 수 있다.

후일 새로운 실제 규격·이미지 후보가 검토 화면에 올라오면 그 **정확한 원문·품번·revision·공개 영향**을 제시해 승인/보류를 묻는다. 현재는 해당 새 후보가 없어 사용자 선택 번호를 만들지 않는다. 공개 브라우저 클릭 검증과 Hub 서버 내부 로그 미확인도 사람 승인 요청이 아니라 검증 대기다.

## 문서 지도

- [11월 27일 운영 상태 기록](OPERATIONS-STATUS-20261127.md): 공개 재고·표시규격·팝업·VM 관련 **당일 읽기 근거**. 최신 상태 대신 쓰지 않는다.
- [격리 복구 기록](../scripts/hub-migration/RECOVERY-MANIFEST.md): 원격에 남은 감사 커밋과 소실된 미푸시 절체 후보의 차이, 재구성 코드와 검증 범위.
- [제품이미지 Hub 절체 준비](PRODUCT-IMAGE-HUB-CUTOVER.md): 옛 Action 중단 순서, 새 게시기 관문, 실패·결과 불명확 때 복구 기준. 아직 운영 절체 아님.
- [Hub 이전 감사 도구](../scripts/hub-migration/README.md), [필드 대응표](../scripts/hub-migration/CONTRACT-MAPPING.md): 7개 legacy + 3개 생성 산출물의 dry-run. 감사는 Hub 적재·승인·게시의 증거가 아니다.
- [2026-10월 프로젝트 기록](PROJECT-STATE.md): Johanson/Walsin 수집 결과·실패·판정의 역사 기록. VM 및 직접수집 명령은 현재 운영 절차가 아니다.
- [제품검색 화면 설계 기록](product-search-wireframe.md): 11월 19일 구현 전 와이어프레임. 실제 화면 계약은 현재 소스와 공개 응답으로 판단한다.
- [제품 방향](../PRODUCT.md): 사이트 목적과 공개 정보 원칙.

## 안전한 로컬 확인

격리 복사본에서만 다음 도구를 실행한다. 모두 로컬 파일 검사이며 ERP·제조사 API를 호출하거나 공개 push하지 않는다.

```bash
node scripts/hub-migration/verify-public-search-snapshot.mjs .
node scripts/hub-migration/verify-public-search-snapshot.test.mjs
node scripts/hub-migration/verify-product-image-bundle.test.mjs
MAXGAIN_BACKUP_REHEARSAL=.private-backups/public-search-dbdf160 node scripts/hub-migration/backup-public-search-snapshot.test.mjs
```

원래 Codespace 작업 폴더의 미커밋 변경, Hub 승인 원장, VM 자료·백업을 이 문서 정리 과정에서 변경하지 않는다.
