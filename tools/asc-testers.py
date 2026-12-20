#!/usr/bin/env python3
# 오션럼블(새 앱)의 TestFlight 내부 테스터에 팀 사람(홍균·시뇽)을 넣는다.
#  - App Store Connect API 열쇠(OCEAN_ASC_*)로 실행. 로그는 공개이므로 이름·메일은 찍지 않는다(개수·상태만).
#  - 하는 일: 내부 테스트 그룹 찾기(없으면 '가족' 만들기, 모든 빌드 자동 배포) → 팀 사용자 전원을 그 그룹 테스터로 → 빌드 상태 출력
import os, sys, time, json, jwt, requests
BUNDLE = os.environ.get("BUNDLE_ID", "com.divinegenesis.oceanrumble")
API = "https://api.appstoreconnect.apple.com"
def token():
    now = int(time.time())
    return jwt.encode({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
                      open(os.environ["KEY_PATH"]).read(), algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"]})
def call(method, path, body=None, ok=(200, 201, 204)):
    r = requests.request(method, API + path, headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"},
                         data=json.dumps(body) if body is not None else None, timeout=60)
    if r.status_code not in ok:
        errs = []
        try: errs = [(e.get("code"), e.get("title"), (e.get("detail") or "")[:200]) for e in r.json().get("errors", [])]
        except Exception: pass
        return None, r.status_code, errs
    return (r.json() if r.content else {}), r.status_code, []
def must(method, path, body=None):
    d, st, errs = call(method, path, body)
    if d is None: print(f"::error::{method} {path.split('?')[0]} → {st} {errs}"); sys.exit(1)
    return d

app = must("GET", f"/v1/apps?filter[bundleId]={BUNDLE}")["data"]
if not app: print("::error::앱을 찾지 못했습니다"); sys.exit(1)
app_id = app[0]["id"]; print("앱:", app[0]["attributes"]["name"])

groups = must("GET", f"/v1/apps/{app_id}/betaGroups?limit=50")["data"]
internal = [g for g in groups if g["attributes"].get("isInternalGroup")]
print(f"테스트 그룹 {len(groups)}개 (내부 {len(internal)}개)")
if internal:
    grp = internal[0]
else:
    grp = must("POST", "/v1/betaGroups", {"data": {"type": "betaGroups",
        "attributes": {"name": "가족", "isInternalGroup": True, "hasAccessToAllBuilds": True},
        "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
    print("내부 그룹 '가족' 만듦")
gid = grp["id"]; all_builds = grp["attributes"].get("hasAccessToAllBuilds")
print("그룹:", grp["attributes"]["name"], "· 모든 빌드 자동 배포:", all_builds)

users = must("GET", "/v1/users?limit=200")["data"]
print(f"팀 사용자 {len(users)}명")
have = {t["id"] for t in must("GET", f"/v1/betaGroups/{gid}/betaTesters?limit=200")["data"]}
added = already = failed = 0
for u in users:
    a = u["attributes"]; email = a.get("username") or a.get("email")
    if not email: continue
    found = must("GET", "/v1/betaTesters?limit=5&filter[email]=" + requests.utils.quote(email, safe=""))["data"]
    if found and found[0]["id"] in have: already += 1; continue
    if found:
        d, st, errs = call("POST", f"/v1/betaGroups/{gid}/relationships/betaTesters", {"data": [{"type": "betaTesters", "id": found[0]["id"]}]})
    else:
        d, st, errs = call("POST", "/v1/betaTesters", {"data": {"type": "betaTesters",
            "attributes": {"email": email, "firstName": a.get("firstName") or "", "lastName": a.get("lastName") or ""},
            "relationships": {"betaGroups": {"data": [{"type": "betaGroups", "id": gid}]}}}})
    if d is None: failed += 1; print(f"::warning::테스터 추가 실패 {st} {errs}")
    else: added += 1
print(f"테스터: 새로 넣음 {added} · 이미 있음 {already} · 실패 {failed}")

# 테스터 상태 확인 + 초대가 안 받아진 사람에게 초대 메일 다시 보내기 (이름·메일은 찍지 않음)
ts = must("GET", f"/v1/betaGroups/{gid}/betaTesters?limit=200")["data"]
for n, t in enumerate(ts, 1):
    a = t["attributes"]; print(f"테스터 {n}: 상태 {a.get('state')} · 초대 방식 {a.get('inviteType')}")
    if a.get("state") not in ("INSTALLED", "ACCEPTED"):
        d, st, errs = call("POST", "/v1/betaTesterInvitations", {"data": {"type": "betaTesterInvitations",
            "relationships": {"app": {"data": {"type": "apps", "id": app_id}}, "betaTester": {"data": {"type": "betaTesters", "id": t["id"]}}}}})
        print(f"  초대 메일 다시 보내기:", "보냄" if d is not None else f"실패 {st} {errs}")
builds = must("GET", f"/v1/builds?filter[app]={app_id}&sort=-uploadedDate&limit=5&include=buildBetaDetail")
detail = {i["id"]: i["attributes"] for i in builds.get("included", []) if i["type"] == "buildBetaDetails"}
for b in builds["data"]:
    a = b["attributes"]; bd = detail.get((b["relationships"].get("buildBetaDetail", {}).get("data") or {}).get("id"), {})
    print(f"빌드 {a.get('version')} · 처리 {a.get('processingState')} · 만료 {a.get('expired')} · 암호화 답 {a.get('usesNonExemptEncryption')} · 내부 테스트 상태 {bd.get('internalBuildState')}")
if not all_builds and builds["data"]:
    d, st, errs = call("POST", f"/v1/betaGroups/{gid}/relationships/builds", {"data": [{"type": "builds", "id": builds["data"][0]["id"]}]})
    print("최신 빌드를 그룹에 연결:", "완료" if d is not None else f"실패 {st} {errs}")
if failed and not added and not already: sys.exit(1)
