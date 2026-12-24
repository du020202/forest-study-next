/* Supabase 연결 설정. 두 값 모두 공개되어도 되는 값이다 (접근 통제는 로그인 + RLS 가 한다).
   secret(service_role) 키는 절대 이 저장소에 넣지 않는다. */
window.STUDY_CONFIG = {
  url: 'https://ozswoplshqxqvgkvwwqq.supabase.co',
  key: 'sb_publishable_b0t6KIrwR8ifO3ph9JLApg_lowPwhzF',
  authKey: 'fdn.auth',        /* 가족 대시보드와 같은 로그인 세션을 쓴다 */
  bucket: 'study-scans',
  scanBudgetMB: 500,          /* 스캔 보관 예산. 80% 를 넘으면 경고한다 */
  kidName: '숲이',
  grade1Year: 2024            /* 초1 이 된 해 (3월 시작) */
};
