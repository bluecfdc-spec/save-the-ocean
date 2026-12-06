// ============================================================================
//  시즌 상태 — 이 파일은 GitHub Actions(.github/workflows/season.yml)가
//  매주 월요일 00:00(KST)에 tools/rollover.mjs 로 자동 갱신합니다. 손으로 고쳐도 됩니다.
// ============================================================================
//  SEASON_SUFFIX : 지금 점수가 쌓이는 게시판 접미사 (scores_s1, plays_s1 ...)
//  SEASON_START  : 현재 시즌 시작일 (YYYY-MM-DD)
//  SEASONS_DATA  : 끝난 시즌 1위 목록 (오래된 순). 시작 화면 "👑 시즌 1위"에 표시
window.SEASON_SUFFIX = "_s11";
window.SEASON_START = "2026-12-07";
window.SEASONS_DATA = [
  {
    "n": 1,
    "range": "09.29 ~ 10.04",
    "name": "홍균‘s뷘S2",
    "score": 40700
  },
  {
    "n": 2,
    "range": "10.05 ~ 10.11",
    "name": "요맨",
    "score": 20800
  },
  {
    "n": 3,
    "range": "10.12 ~ 10.18",
    "name": "",
    "score": 0
  },
  {
    "n": 4,
    "range": "10.19 ~ 10.25",
    "name": "",
    "score": 0
  },
  {
    "n": 5,
    "range": "10.26 ~ 11.01",
    "name": "",
    "score": 0
  },
  {
    "n": 6,
    "range": "11.02 ~ 11.08",
    "name": "",
    "score": 0
  },
  {
    "n": 7,
    "range": "11.09 ~ 11.15",
    "name": "",
    "score": 0
  },
  {
    "n": 8,
    "range": "11.16 ~ 11.22",
    "name": "",
    "score": 0
  },
  {
    "n": 9,
    "range": "11.23 ~ 11.29",
    "name": "",
    "score": 0
  },
  {
    "n": 10,
    "range": "11.30 ~ 12.06",
    "name": "",
    "score": 0
  }
];
