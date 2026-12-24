# forest-study-next

숲이 성취 포트폴리오. 부모가 시험·수상·문제집·상담·교육비 이력을 기록하고, 증빙 스캔을 보관하고, 분석과 리포트를 뽑는 관리용 화면이다. 가족 계정으로 로그인해야 열린다. 이 저장소에는 공개 키만 있고 데이터는 없다.

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 틀과 스타일 |
| `config.js` | Supabase 주소와 공개 키, 학년 기준(`grade1Year`), 스캔 보관 예산 |
| `supa-study.js` | 로그인(가족 대시보드와 같은 세션), `study_` 읽기/쓰기, `family_` 읽기, 스캔 서명 주소 |
| `js/app.js` | 탭 등록, 역할별 메뉴, 주소 이동 |
| `js/ach.js` | 가족 대시보드 성취 데이터(`family_feed`, `family_ach_records`) 연동. 복사하지 않고 읽어서 합친다 |
| `js/records.js` | 성취 기록 모으기 (연동 성취 + 직접 등록 + 완독). 홈과 타임라인이 같이 쓴다 |
| `js/form.js` | 입력 폼과 상세 창 |
| `js/home.js` `js/timeline.js` `js/books.js` | 홈, 타임라인, 서재 |
| `js/scanfile.js` `js/scans.js` | 스캔 읽기·줄이기(WebP), 클리너 파일명 규칙, 스캔함 |
| `js/draft.js` `js/review.js` | AI 작업 묶음과 초안, 검수 화면 |
| `js/insight.js` `js/chart.js` | 분석 계산(추이·단원 정답률·오답 원인·인사이트 규칙), 차트 |
| `js/notes.js` `js/money.js` | 상담노트, 지출·일정 (부모 전용) |
| `js/analysis.js` `js/report.js` | 성적·분석 화면, A4 리포트 |
| `tools/scan-prompt.md` | AI 작업 묶음에 들어가는 지시문과 초안 형식 |
| `supabase/` | `study_` 테이블, RLS, `study-scans` 버킷, 검수 확정 함수 정의 (이미 적용됨, 여러 번 실행해도 된다) |
| `vendor/` | supabase-js, pdf.js 5.7.284, JSZip 3.10.2 |

## 권한

- 부모(`dad`, `mom`): 모든 기록 등록·수정, 스캔 업로드·검수, 상담 노트, 지출, 리포트.
- 아이(`kid`): `kid_visible` 인 성취·일정·문제집만 읽기. 상담 노트, 지출, 문항 기록은 읽을 수 없다.
- 로그인하지 않으면 아무것도 읽을 수 없다.

메뉴에서 탭을 숨기는 것은 편의이고, 실제 차단은 서버의 RLS 가 한다.

## 스캔 클리너 연동

클리너 결과(이미지 또는 ZIP)를 스캔함에 끌어다 놓는다. 파일명이 아래 규칙이면 종류·날짜·쪽·문항을 자동으로 채운다.

`{YYYYMMDD}_{종류}_{제목}_p{쪽}[_q{문항}][_clean|_orig].{webp|jpg|png}` (예: `20261205_exam_KMA_p02_clean.webp`)

종류는 `exam` `answer_sheet` `workbook` `award` `report_card` `other`. 같은 쪽의 `clean` 이 있으면 `orig` 는 올리지 않는다. 같이 넣은 `manifest.json` 의 `files: [{ file, role, kind, date, title, page, q }]` 가 있으면 파일명보다 우선한다.

## 단계

| 단계 | 내용 | 상태 |
|---|---|---|
| M0 | 스키마·버킷·RLS, 로그인, 역할별 메뉴, 홈 | 완료 |
| M1 | 타임라인, 서재, 시험 수동 등록, 아이 읽기 화면 | 완료 |
| M2 | 스캔 업로드·압축, 검수 화면, AI 작업 묶음 내보내기/가져오기 | 완료 |
| M3 | 성적 비교·인사이트, A4 리포트 | 완료 |
| M4 | 상담 노트, 지출·일정, 리포트의 상담 메모 | 완료 |

## 로컬에서 보기

```bash
python3 -m http.server 8765
```

브라우저에서 `http://localhost:8765` 를 연다.
