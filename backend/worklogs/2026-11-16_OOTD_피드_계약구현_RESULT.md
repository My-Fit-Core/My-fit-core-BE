# OOTD·피드 계약 구현 결과

- 무엇을: 조율된 OOTD 태그·추구미, PATCH 생략/null 구분, 캘린더 대표 메타데이터, 피드 7종 날씨 필터·수정과 본인 OOTD 복사를 구현했다. OpenAPI/Swagger 사본·API_DESIGN·DB_DESIGN·coverage 근거와 API 참조 HTML을 갱신했다.
- 왜: 프론트 CAL-01~05/ADD-14와 실제 서버 계약을 맞추고 목업에서 생략했던 소유권·활성 카탈로그·버전·멱등 검증을 서버에서 유지하기 위해서다. 프론트 수용 회신: `msg_620a648e63c3`.
- 검증: `npm --prefix backend ci`, `npm --prefix backend test` 144개 통과, `test:schema` 전체 19개 migration 및 SQL 테스트 통과, `coverage:contract` valid:true(53/53), Swagger `sync:check`, 참조 HTML 생성, 변경 파일 `git diff --check` 통과.
- 미검증: hosted Supabase Auth/Storage/PostgREST·Vercel 및 실제 프론트 연결, 원격 동시성. 테스트 DB는 PGlite이며 Auth/Storage는 스텁이다. 원격 변경·배포는 하지 않았다. 나머지 v0.5 초안과 Q1/Q2·디자인 확정은 별도다.

## 주요 변경 및 경계

- migration: `supabase/migrations/20261116043506_ootd_feed_tags.sql`. Supabase CLI 3.1.0의 로컬 `migration new`로 생성했다. 기존 migration은 수정하지 않았다. 새 컬럼·CHECK/FK·공개 피드 태그 페이지 인덱스 및 RPC/projection을 추가했다. 기존 피드 clear/cloudy/rain/snow는 태그로 이관하고 wind/unknown은 null, weather_code 원본은 보존한다.
- `lib/outfits.js`: POST 선택/null, PATCH 생략 유지/null 제거, 목록·상세·캘린더의 weather_tag/aesthetic_id 반환. garment_ids 필수·사진 업로드·expected_version·권한 검증 유지.
- `lib/feed.js`: weather_tag 7종 입력·필터, 구 weather_code 요청과 온도 필터 422. 소스 복사는 SQL 트랜잭션에서 처리하고 raw 요청의 presence flag를 멱등 식별에 포함한다. 원본을 편집한 뒤 같은 요청을 재시도해도 최초 게시물 ID와 메타데이터를 유지한다. 기존 태그 없는 RPC 호출/멱등 hash도 호환한다.
- `lib/recommendations.js`: Ootd 스키마를 반환하는 추천 채택 경로에도 새 필드를 반영했다. 추천 채택 자체가 사용자 선택 태그를 생성하지는 않는다.
- 피드 생성은 계속 private 초안이며 caption 필수다. 사진 자동 복사 없음. CAL-05는 별도 feed media 생성·업로드·검증 후 public 전환. 연결 아이템의 개인 옷장 사진은 공개하지 않는다.
- SQL `ootd_feed_tags.sql`: 메타데이터 생성·수정·null·버전충돌, 없는/비활성 추구미 거절, 다른 사용자의 원본 복사·수정·조회 차단, 원본 수정 후 피드 재시도·스냅샷 유지, 캘린더 태그, 익명 RPC 실행 차단을 검증한다. 기존 SQL 테스트가 사진·의류 연결·RLS·공개 조건을 계속 검증한다.

## 로컬 확인 범위

새 필드를 읽는 서버와 migration은 함께 적용해야 한다. 구 원격 DB에 새 서버만 연결하면 새 컬럼/RPC가 없어 실패할 수 있다. 이번 결과는 적용 준비가 된 로컬 변경이며 live 전환 완료가 아니다. 공통 SESSION_HANDOFF·분담 문서와 demo-app은 수정하지 않았다.

Supabase 지침 확인: [CLI v3 변경](https://supabase.com/changelog/supabase-cli-v3), [DB 함수 권한·security definer](https://supabase.com/docs/guides/database/functions). 원격 advisor는 실행하지 않았고 기존 로컬 SQL 권한 검증을 사용했다. `npm ci`는 기존 고정 의존성에서 moderate 1개/high 1개 취약점을 보고했으며 이번 기능 변경에서 의존성을 바꾸지는 않았다.
