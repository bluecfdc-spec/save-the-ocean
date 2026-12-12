// ─────────────────────────────────────────────────────────────
//  스페이스럼블 앱 전용 설정 — 계정이 생기면 값만 채우면 됩니다 (space-app/스페이스앱_인계.md)
// ─────────────────────────────────────────────────────────────
window.APP_CONFIG = {
  // RevenueCat 공개 API 키 (RevenueCat → 스페이스럼블 Project → API keys). 공개 키라 저장소에 있어도 됨
  rcAppleKey: "",          // "appl_..."
  rcGoogleKey: "",         // "goog_..."
  // 시즌 이용권 상품 ID (App Store: 자동 갱신 안 되는 구독 / Google Play: 일회성 상품 — 같은 ID)
  productId: "space_season_pass",
  fallbackPrice: { ko: "₩2,900" },
  // 결제 확인 서버 (Firebase Functions, 서울) — 오션럼블과 같은 서버, 스페이스럼블 전용 함수 이름
  functionsBase: "https://asia-northeast3-save-the-ocean-a96f1.cloudfunctions.net",
  fnClaim: "spaceClaimPass",
  fnDelete: "spaceDeleteMe"
};
