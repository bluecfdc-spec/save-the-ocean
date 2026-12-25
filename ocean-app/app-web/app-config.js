// ─────────────────────────────────────────────────────────────
//  오션럼블 앱 전용 설정 — 계정이 생기면 값만 채우면 됩니다 (ocean-app/오션앱_인계.md)
// ─────────────────────────────────────────────────────────────
window.APP_CONFIG = {
  // RevenueCat 공개 API 키 (RevenueCat → Project → API keys). 공개 키라 저장소에 있어도 됨
  rcAppleKey: "appl_LMdebgPddqEAlioeleXcdnYrlOJ",  // 공개 키
  rcGoogleKey: "",         // "goog_..."
  // 시즌 이용권 상품 ID (App Store: 자동 갱신 안 되는 구독 / Google Play: 일회성 상품 — 같은 ID)
  productId: "ocean_season_pass",
  // 스토어 가격을 아직 못 읽었을 때 보여줄 표기
  fallbackPrice: { ko: "₩4,400", en: "₩4,400", ja: "₩4,400" },
  // 결제 확인 서버 (Firebase Functions, 서울)
  functionsBase: "https://asia-northeast3-save-the-ocean-a96f1.cloudfunctions.net"
};
// 앱 공지는 웹과 따로 (Firestore visits/notice_app)
window.NOTICE_DOC = "notice_app";
