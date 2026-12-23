#!/usr/bin/env python3
"""크림이네 가계부 — 앱스토어 심사 준비·제출 (CI 전용, App Store Connect API).
 MODE=status  : 지금 상태만 읽는다(아무것도 안 바꿈)
 MODE=prepare : 버전·소개글·스크린샷·심사 정보를 채운다(제출은 안 함)
 MODE=submit  : 심사에 제출한다
 저장소가 공개라 기록에는 연락처·비밀번호를 찍지 않는다.
"""
import hashlib, json, os, pathlib, sys, time
import jwt, requests

OCEAN = os.environ.get('APP') == 'ocean'
BUNDLE = 'com.divinegenesis.oceanrumble' if OCEAN else 'com.divinegenesis.creambudget'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
P8 = open(os.environ['KEY_PATH']).read()
MODE = os.environ.get('MODE', 'status')
if os.environ.get('APP') == 'ocean' and MODE not in ('status', 'notes', 'submit'): MODE = 'status'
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
    for s in (sub.get('data') or []):
        print('[제출]', s['attributes'].get('state'), s['attributes'].get('submittedDate'), s['id'])
        c2, it = soft('GET', '/v1/reviewSubmissions/%s/items' % s['id'])
        for x in (it.get('data') or []): print('   항목:', x['attributes'].get('state'), x.get('id'))
    print('[콘텐츠권리]', a.get('contentRightsDeclaration'))


def first_version():
    vs = call('GET', '/v1/apps/%s/appStoreVersions' % AID, params={'limit': 10})['data']
    v = [x for x in vs if x['attributes'].get('appStoreState') in ('PREPARE_FOR_SUBMISSION', 'REJECTED', 'METADATA_REJECTED', 'DEVELOPER_REJECTED')]
    if not v: print('::error::[버전없음] 고칠 수 있는 버전이 없습니다:', [x['attributes'].get('appStoreState') for x in vs]); sys.exit(1)
    return v[0]

def step(name, code, j):
    ok = code < 300
    print('[%s] %s %s' % ('완료' if ok else '실패', name, '' if ok else '%s %s' % (code, json.dumps(j, ensure_ascii=False)[:500])))
    return ok

def upload_shots(loc_id, dtype, files):
    sets = call('GET', '/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % loc_id, params={'include': 'appScreenshots'})
    cur = [x for x in sets['data'] if x['attributes']['screenshotDisplayType'] == dtype]
    if cur and len(cur[0]['relationships']['appScreenshots']['data']) == len(files): print('[완료] 스크린샷 %s (이미 있음)' % dtype); return
    if cur:
        sid = cur[0]['id']
        for sh in cur[0]['relationships']['appScreenshots']['data']: soft('DELETE', '/v1/appScreenshots/%s' % sh['id'])
    else:
        c, j = soft('POST', '/v1/appScreenshotSets', json={'data': {'type': 'appScreenshotSets', 'attributes': {'screenshotDisplayType': dtype},
            'relationships': {'appStoreVersionLocalization': {'data': {'type': 'appStoreVersionLocalizations', 'id': loc_id}}}}})
        if not step('스크린샷 묶음 ' + dtype, c, j): return
        sid = j['data']['id']
    for f in files:
        raw = (HERE / f).read_bytes()
        c, j = soft('POST', '/v1/appScreenshots', json={'data': {'type': 'appScreenshots', 'attributes': {'fileName': f, 'fileSize': len(raw)},
            'relationships': {'appScreenshotSet': {'data': {'type': 'appScreenshotSets', 'id': sid}}}}})
        if c >= 300: step('스크린샷 ' + f, c, j); continue
        shid = j['data']['id']
        for op in j['data']['attributes']['uploadOperations']:
            r = requests.request(op['method'], op['url'], headers={h['name']: h['value'] for h in op['requestHeaders']}, data=raw[op['offset']:op['offset'] + op['length']], timeout=120)
            if r.status_code >= 300: print('[실패] 올리기', f, r.status_code)
        c, j = soft('PATCH', '/v1/appScreenshots/%s' % shid, json={'data': {'type': 'appScreenshots', 'id': shid, 'attributes': {'uploaded': True, 'sourceFileChecksum': hashlib.md5(raw).hexdigest()}}})
        step('스크린샷 ' + f, c, j)

def prepare():
    M = json.loads((HERE / 'meta.json').read_text())
    c, j = soft('PATCH', '/v1/apps/%s' % AID, json={'data': {'type': 'apps', 'id': AID, 'attributes': {'contentRightsDeclaration': 'DOES_NOT_USE_THIRD_PARTY_CONTENT'}}}); step('콘텐츠 권리', c, j)
    info = call('GET', '/v1/apps/%s/appInfos' % AID)['data'][0]; IID = info['id']
    c, j = soft('PATCH', '/v1/appInfos/%s' % IID, json={'data': {'type': 'appInfos', 'id': IID, 'relationships': {'primaryCategory': {'data': {'type': 'appCategories', 'id': 'FINANCE'}}}}}); step('분류 금융', c, j)
    c, ar = soft('GET', '/v1/appInfos/%s/ageRatingDeclaration' % IID)
    if c < 300 and ar.get('data'):
        rid = ar['data']['id']; skip = ('kidsAgeBand', 'ageRatingOverride', 'ageRatingOverrideV2', 'koreaAgeRatingOverride', 'developerAgeRatingInfoUrl', 'seventeenPlus', 'gracRatingClassificationNumber')
        attrs = {k: 'NONE' for k, v in ar['data']['attributes'].items() if k not in skip and v is None}
        for _ in range(6):
            if not attrs: break
            c2, j2 = soft('PATCH', '/v1/ageRatingDeclarations/%s' % rid, json={'data': {'type': 'ageRatingDeclarations', 'id': rid, 'attributes': attrs}})
            if c2 < 300: break
            changed = False
            for e in j2.get('errors', []):
                k = ((e.get('source') or {}).get('pointer') or '').split('/')[-1]
                if k in attrs and attrs[k] == 'NONE': attrs[k] = False; changed = True
                elif k in attrs: del attrs[k]; changed = True
            if not changed: print('[연령오류]', json.dumps(j2, ensure_ascii=False)[:900]); break
        step('연령 등급 설문', c2 if attrs else 200, j2 if attrs else {})
    for l in call('GET', '/v1/appInfos/%s/appInfoLocalizations' % IID)['data']:
        c, j = soft('PATCH', '/v1/appInfoLocalizations/%s' % l['id'], json={'data': {'type': 'appInfoLocalizations', 'id': l['id'], 'attributes': {'subtitle': M['subtitle'], 'privacyPolicyUrl': M['privacyUrl']}}}); step('부제·개인정보 URL', c, j)
    v = first_version(); VID = v['id']
    c, j = soft('PATCH', '/v1/appStoreVersions/%s' % VID, json={'data': {'type': 'appStoreVersions', 'id': VID, 'attributes': {'copyright': M['copyright'], 'releaseType': 'MANUAL'}}}); step('저작권·수동 공개', c, j)
    b = [x for x in call('GET', '/v1/builds', params={'filter[app]': AID, 'sort': '-uploadedDate', 'limit': 5})['data'] if x['attributes']['processingState'] == 'VALID' and not x['attributes']['expired']]
    if b:
        c, j = soft('PATCH', '/v1/appStoreVersions/%s/relationships/build' % VID, json={'data': {'type': 'builds', 'id': b[0]['id']}}); step('빌드 %s 선택' % b[0]['attributes']['version'], c, j)
    for l in call('GET', '/v1/appStoreVersions/%s/appStoreVersionLocalizations' % VID)['data']:
        c, j = soft('PATCH', '/v1/appStoreVersionLocalizations/%s' % l['id'], json={'data': {'type': 'appStoreVersionLocalizations', 'id': l['id'],
            'attributes': {'description': M['description'], 'keywords': M['keywords'], 'supportUrl': M['supportUrl']}}}); step('소개글', c, j)
        upload_shots(l['id'], 'APP_IPHONE_67', ['iphone67_1.jpg', 'iphone67_2.jpg', 'iphone67_3.jpg'])
        upload_shots(l['id'], 'APP_IPAD_PRO_3GEN_129', ['ipad129_1.jpg', 'ipad129_2.jpg', 'ipad129_3.jpg'])
    # 가격 무료 + 판매 지역 한국
    c, pp = soft('GET', '/v1/apps/%s/appPricePoints' % AID, params={'filter[territory]': 'KOR', 'limit': 5})
    free = [x for x in (pp.get('data') or []) if float(x['attributes'].get('customerPrice') or 1) == 0]
    if free:
        c, j = soft('POST', '/v1/appPriceSchedules', json={'data': {'type': 'appPriceSchedules', 'relationships': {'app': {'data': {'type': 'apps', 'id': AID}},
            'baseTerritory': {'data': {'type': 'territories', 'id': 'KOR'}}, 'manualPrices': {'data': [{'type': 'appPrices', 'id': '${p0}'}]}}},
            'included': [{'type': 'appPrices', 'id': '${p0}', 'attributes': {'startDate': None}, 'relationships': {'appPricePoint': {'data': {'type': 'appPricePoints', 'id': free[0]['id']}}}}]}); step('가격 무료', c, j)
    else: print('[실패] 무료 가격 찾기', c, json.dumps(pp)[:300])
    c, av = soft('GET', '/v2/appAvailabilities/%s' % AID)
    if c == 404:
        ts = [t['id'] for t in call('GET', '/v1/territories', params={'limit': 200})['data']]
        c, j = soft('POST', '/v2/appAvailabilities', json={'data': {'type': 'appAvailabilities', 'attributes': {'availableInNewTerritories': False},
            'relationships': {'app': {'data': {'type': 'apps', 'id': AID}}, 'territoryAvailabilities': {'data': [{'type': 'territoryAvailabilities', 'id': '${%s}' % t} for t in ts]}}},
            'included': [{'type': 'territoryAvailabilities', 'id': '${%s}' % t, 'attributes': {'available': t == 'KOR'}, 'relationships': {'territory': {'data': {'type': 'territories', 'id': t}}}} for t in ts]}); step('판매 지역 한국', c, j)
    status()


def review():
    """심사 정보: 체험 계정(Firebase)을 만들거나 비밀번호를 새로 정하고, 애플 심사 칸에만 적는다. 비밀번호·전화번호는 기록에 찍지 않는다."""
    import re, secrets as sec
    M = json.loads((HERE / 'meta.json').read_text())
    ev = json.load(open(os.environ['GITHUB_EVENT_PATH'])); phone = ((ev.get('inputs') or {}).get('phone') or '').strip()
    if phone: print('::add-mask::' + phone)
    sa = json.loads(os.environ.get('FIREBASE_SA') or '{}')
    cfg = (HERE.parent.parent / 'firebase-config.js').read_text()
    pid = re.search(r'projectId\s*:\s*["\']([^"\']+)', cfg).group(1); akey = re.search(r'apiKey\s*:\s*["\']([^"\']+)', cfg).group(1)
    if sa.get('project_id') != pid: print('::error::[서버열쇠] FIREBASE_SA 프로젝트가 가계부 Firebase 와 다릅니다'); sys.exit(1)
    now = int(time.time())
    assertion = jwt.encode({'iss': sa['client_email'], 'scope': 'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform', 'aud': sa['token_uri'], 'iat': now, 'exp': now + 600}, sa['private_key'], algorithm='RS256')
    tok = requests.post(sa['token_uri'], data={'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': assertion}, timeout=60).json().get('access_token')
    if not tok: print('::error::[서버열쇠] 구글 토큰을 받지 못했습니다'); sys.exit(1)
    H = {'Authorization': 'Bearer ' + tok}; IT = 'https://identitytoolkit.googleapis.com/v1/projects/%s/accounts' % pid
    pw = 'Cb-' + sec.token_urlsafe(15); print('::add-mask::' + pw)
    found = (requests.post(IT + ':lookup', headers=H, json={'email': [M['demoEmail']]}, timeout=60).json().get('users') or [])
    if found: r = requests.post(IT + ':update', headers=H, json={'localId': found[0]['localId'], 'password': pw, 'emailVerified': True}, timeout=60)
    else: r = requests.post(IT, headers=H, json={'email': M['demoEmail'], 'password': pw, 'emailVerified': True}, timeout=60)
    print('[%s] 체험 계정 %s' % ('완료' if r.status_code < 300 else '실패', '비밀번호 새로 정함' if found else '새로 만듦') + ('' if r.status_code < 300 else ' %s %s' % (r.status_code, r.text[:300])))
    if r.status_code >= 300: sys.exit(1)
    t = requests.post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + akey, json={'email': M['demoEmail'], 'password': pw, 'returnSecureToken': True}, headers={'Referer': 'https://bluecfdc-spec.github.io/'}, timeout=60)
    print('[%s] 체험 계정 로그인 시험 %s' % ('완료' if t.status_code < 300 else '실패', '' if t.status_code < 300 else t.text[:200]))
    v = first_version(); VID = v['id']
    attrs = {'contactFirstName': M['contact']['firstName'], 'contactLastName': M['contact']['lastName'], 'contactEmail': M['contact']['email'],
             'demoAccountRequired': True, 'demoAccountName': M['demoEmail'], 'demoAccountPassword': pw, 'notes': M['notes']}
    if phone: attrs['contactPhone'] = phone
    c, rd = soft('GET', '/v1/appStoreVersions/%s/appStoreReviewDetail' % VID)
    if c < 300 and rd.get('data'):
        c, j = soft('PATCH', '/v1/appStoreReviewDetails/%s' % rd['data']['id'], json={'data': {'type': 'appStoreReviewDetails', 'id': rd['data']['id'], 'attributes': attrs}})
    else:
        c, j = soft('POST', '/v1/appStoreReviewDetails', json={'data': {'type': 'appStoreReviewDetails', 'attributes': attrs, 'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': VID}}}}})
    if c >= 300: j = {'errors': [{'detail': e.get('detail'), 'pointer': (e.get('source') or {}).get('pointer')} for e in j.get('errors', [])]}
    step('심사 정보', c, j)

def submit():
    VID = None  # 묶음이 비어 있을 때만 버전을 찾는다 (다시 제출할 때는 버전이 이미 들어 있음)
    c, subs = soft('GET', '/v1/apps/%s/reviewSubmissions' % AID, params={'filter[state]': 'READY_FOR_REVIEW,UNRESOLVED_ISSUES', 'filter[platform]': 'IOS'})
    if subs.get('data'): SID = subs['data'][0]['id']
    else:
        c, j = soft('POST', '/v1/reviewSubmissions', json={'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': {'data': {'type': 'apps', 'id': AID}}}}})
        if not step('제출 묶음 만들기', c, j): sys.exit(1)
        SID = j['data']['id']
    c, items = soft('GET', '/v1/reviewSubmissions/%s/items' % SID)
    if not (items.get('data') or []):
        VID = first_version()['id']
        c, j = soft('POST', '/v1/reviewSubmissionItems', json={'data': {'type': 'reviewSubmissionItems', 'relationships': {'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': SID}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': VID}}}}})
        if c >= 300:
            for e in j.get('errors', []): print('[막힘]', e.get('code'), '|', e.get('detail'), '|', json.dumps((e.get('meta') or {}), ensure_ascii=False)[:600])
            print('::error::[제출못함] 버전을 제출 묶음에 넣지 못했습니다'); sys.exit(1)
        print('[완료] 버전 넣기')
    for x in (items.get('data') or []):  # 거절된 항목은 '해결함' 표시를 해야 다시 제출된다
        if x['attributes'].get('state') == 'REJECTED':
            c, j = soft('PATCH', '/v1/reviewSubmissionItems/%s' % x['id'], json={'data': {'type': 'reviewSubmissionItems', 'id': x['id'], 'attributes': {'resolved': True}}})
            print('[항목 해결 표시]', c, [e.get('detail') for e in j.get('errors', [])] if c >= 300 else j['data']['attributes'].get('state'))
    c, j = soft('PATCH', '/v1/reviewSubmissions/%s' % SID, json={'data': {'type': 'reviewSubmissions', 'id': SID, 'attributes': {'submitted': True}}})
    if c >= 300:
        for e in j.get('errors', []): print('[막힘]', e.get('code'), '|', e.get('detail'), '|', json.dumps((e.get('meta') or {}), ensure_ascii=False)[:600])
        print('::error::[제출못함]'); sys.exit(1)
    print('[완료] 심사 제출 — 상태:', j['data']['attributes'].get('state'))

def notes():
    """오션럼블: 애플이 물은 정보를 심사 메모(Notes)에도 넣는다."""
    txt = (HERE.parent.parent / 'ocean-app' / 'store' / 'review_reply.txt').read_text()
    txt = txt.split('1. Screen recording')[0].replace('A screen recording made on a physical iPhone is attached.', '').strip() + '\n\n' + '2. Purpose' + txt.split('2. Purpose', 1)[1]
    vs = call('GET', '/v1/apps/%s/appStoreVersions' % AID, params={'limit': 5})['data']
    c, rd = soft('GET', '/v1/appStoreVersions/%s/appStoreReviewDetail' % vs[0]['id'])
    if c >= 300 or not rd.get('data'): print('[실패] 심사 정보 없음', c); sys.exit(1)
    old = rd['data']['attributes'].get('notes') or ''
    new = txt if txt[:60] in old else (old.strip() + '\n\n---\n' + txt).strip()
    print('[메모] 기존 %d자 → 새 %d자' % (len(old), len(new)))
    c, j = soft('PATCH', '/v1/appStoreReviewDetails/%s' % rd['data']['id'], json={'data': {'type': 'appStoreReviewDetails', 'id': rd['data']['id'], 'attributes': {'notes': new[:4000]}}})
    step('심사 메모 넣기', c, {'errors': [e.get('detail') for e in j.get('errors', [])]} if c >= 300 else {})

if MODE == 'notes' and OCEAN: notes()
elif MODE == 'status': status()
elif MODE == 'submit': submit()
elif MODE == 'review': review()
elif MODE == 'prepare': prepare()

