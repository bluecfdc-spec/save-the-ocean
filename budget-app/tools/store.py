#!/usr/bin/env python3
"""크림이네 가계부 — 앱스토어 심사 준비·제출 (CI 전용, App Store Connect API).
 MODE=status  : 지금 상태만 읽는다(아무것도 안 바꿈)
 MODE=prepare : 버전·소개글·스크린샷·심사 정보를 채운다(제출은 안 함)
 MODE=submit  : 심사에 제출한다
 저장소가 공개라 기록에는 연락처·비밀번호를 찍지 않는다.
"""
import hashlib, json, os, pathlib, sys, time
import jwt, requests

BUNDLE = 'com.divinegenesis.creambudget'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
P8 = open(os.environ['KEY_PATH']).read()
MODE = os.environ.get('MODE', 'status')
API = 'https://api.appstoreconnect.apple.com'
HERE = pathlib.Path(__file__).resolve().parent.parent / 'store'

def token():
    now = int(time.time())
    return jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 900, 'aud': 'appstoreconnect-v1'}, P8, algorithm='ES256', headers={'kid': KEY_ID})

def call(method, path, ok=(), **kw):
    r = requests.request(method, API + path, headers={'Authorization': 'Bearer ' + token()}, timeout=60, **kw)
    if r.status_code >= 300 and r.status_code not in ok:
        print('::error::%s %s → %s: %s' % (method, path, r.status_code, r.text[:700].replace('\n', ' '))); sys.exit(1)
    try: return r.json()
    except Exception: return {}

def soft(method, path, **kw):
    r = requests.request(method, API + path, headers={'Authorization': 'Bearer ' + token()}, timeout=60, **kw)
    try: j = r.json()
    except Exception: j = {}
    return r.status_code, j

allapps = call('GET', '/v1/apps', params={'limit': 50})['data']
for x in allapps: print('[전체앱]', x['attributes'].get('bundleId'), x['attributes'].get('name'))
apps = [x for x in allapps if x['attributes'].get('bundleId') == BUNDLE]
if not apps: print('::error::[앱없음] App Store Connect 에 앱 레코드가 없습니다'); sys.exit(1)
app = apps[0]; AID = app['id']; a = app['attributes']
print('[앱] id=%s 이름=%s sku=%s 기본언어=%s' % (AID, a.get('name'), a.get('sku'), a.get('primaryLocale')))

def status():
    vs = call('GET', '/v1/apps/%s/appStoreVersions' % AID, params={'limit': 10})['data']
    for v in vs:
        va = v['attributes']
        print('[버전] %s 상태=%s 공개방식=%s 저작권=%s id=%s' % (va.get('versionString'), va.get('appStoreState'), va.get('releaseType'), bool(va.get('copyright')), v['id']))
        c, b = soft('GET', '/v1/appStoreVersions/%s/build' % v['id'])
        print('   빌드:', (b.get('data') or {}).get('attributes', {}).get('version') if c < 300 else c)
        locs = call('GET', '/v1/appStoreVersions/%s/appStoreVersionLocalizations' % v['id'])['data']
        for l in locs:
            la = l['attributes']
            sets = call('GET', '/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % l['id'], params={'include': 'appScreenshots'})
            shots = {s['attributes']['screenshotDisplayType']: len(s['relationships']['appScreenshots']['data']) for s in sets['data']}
            print('   [%s] 설명=%d자 키워드=%s 지원URL=%s 스크린샷=%s' % (la['locale'], len(la.get('description') or ''), bool(la.get('keywords')), la.get('supportUrl'), shots))
        c, rd = soft('GET', '/v1/appStoreVersions/%s/appStoreReviewDetail' % v['id'])
        d = (rd.get('data') or {}).get('attributes') if c < 300 else None
        print('   심사정보:', {k: bool(d.get(k)) for k in ('contactFirstName', 'contactPhone', 'contactEmail', 'demoAccountName', 'demoAccountPassword', 'notes')} if d else '없음(%s)' % c)
    infos = call('GET', '/v1/apps/%s/appInfos' % AID, params={'include': 'primaryCategory,ageRatingDeclaration'})
    for i in infos['data']:
        ia = i['attributes']
        print('[앱정보] 상태=%s 등급=%s 분류=%s id=%s' % (ia.get('appStoreState') or ia.get('state'), ia.get('appStoreAgeRating'), (i['relationships'].get('primaryCategory', {}).get('data') or {}).get('id'), i['id']))
        for l in call('GET', '/v1/appInfos/%s/appInfoLocalizations' % i['id'])['data']:
            la = l['attributes']; print('   [%s] 이름=%s 부제=%s 개인정보URL=%s' % (la['locale'], la.get('name'), la.get('subtitle'), la.get('privacyPolicyUrl')))
    bs = call('GET', '/v1/builds', params={'filter[app]': AID, 'sort': '-uploadedDate', 'limit': 3})['data']
    for b in bs:
        ba = b['attributes']; print('[빌드] %s 처리=%s 만료=%s 암호화신고=%s 올린날=%s' % (ba['version'], ba['processingState'], ba['expired'], ba.get('usesNonExemptEncryption'), ba['uploadedDate'][:10]))
    c, p = soft('GET', '/v1/apps/%s/appPriceSchedule' % AID, params={'include': 'manualPrices,baseTerritory'})
    print('[가격]', c, 'manual=%d' % len(((p.get('data') or {}).get('relationships', {}).get('manualPrices', {}).get('data')) or []) if c < 300 else '')
    c, av = soft('GET', '/v2/appAvailabilities/%s' % AID)
    print('[판매지역]', c, (av.get('data') or {}).get('attributes') if c < 300 else '')
    c, sub = soft('GET', '/v1/apps/%s/reviewSubmissions' % AID, params={'limit': 5})
    for s in (sub.get('data') or []): print('[제출]', s['attributes'].get('state'), s['attributes'].get('submittedDate'), s['id'])
    print('[콘텐츠권리]', a.get('contentRightsDeclaration'))

if MODE == 'status': status()
