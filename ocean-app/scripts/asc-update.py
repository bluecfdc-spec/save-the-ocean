#!/usr/bin/env python3
"""오션럼블 새 버전을 만들어 애플 심사에 낸다 (CI 전용, Actions → ocean-app → update)
순서: 버전 만들기 → 소개글·새로운 기능·스크린샷 → 심사 메모 → 같은 버전의 최신 빌드 연결 → 심사 제출.
먼저 testflight 를 돌려 빌드를 올려 둬야 한다. 하나라도 실패하면 제출하지 않고 멈춘다. 승인되면 자동 공개(AFTER_APPROVAL).
로그는 공개되므로 심사 연락처 값은 절대 찍지 않는다."""
import ast, hashlib, os, pathlib, re, time
import jwt, requests

BUNDLE = 'com.divinegenesis.oceanrumble'
ROOT = pathlib.Path(__file__).resolve().parent.parent
STORE = ROOT / 'store'
VERSION = re.search(r'MARKETING_VERSION = ([\d.]+);', (ROOT / 'ios/App/App.xcodeproj/project.pbxproj').read_text()).group(1)
WHATS_NEW = {
    'ko': '점수판이 한눈에 보이게 바뀌었어요.\n• 1등부터 10등까지 한 화면에\n• 맨 아래에 내 최고 점수와 전체 등수\n• 점수 화면은 순위와 명예의 전당, 두 가지로 단순하게',
    'en': 'A clearer scoreboard.\n• 1st to 10th place on one screen\n• Your best score and overall rank always at the bottom\n• Just two boards now: Ranking and Hall of Fame',
    'ja': 'スコアボードが見やすくなりました。\n• 1位から10位までを1画面に\n• 一番下に自己ベストと全体順位\n• ランキングと殿堂の2つだけに',
}
# 소개글은 asc-listing.py 에 있는 것을 그대로 쓴다 (실행하지 않고 값만 읽음)
TEXT = {}
for n in ast.parse((ROOT / 'scripts/asc-listing.py').read_text()).body:
    if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and n.targets[0].id in ('KO', 'EN'):
        TEXT[n.targets[0].id.lower()] = ast.literal_eval(n.value)

KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
P8 = open(os.environ['KEY_PATH']).read()
API = 'https://api.appstoreconnect.apple.com'
out = []
def note(s):
    print(s, flush=True); out.append(s)
def call(m, p, ok404=False, **kw):
    n = int(time.time())
    tok = jwt.encode({'iss': ISSUER, 'iat': n, 'exp': n + 900, 'aud': 'appstoreconnect-v1'}, P8, algorithm='ES256', headers={'kid': KEY_ID})
    r = requests.request(m, API + p, headers={'Authorization': 'Bearer ' + tok}, timeout=90, **kw)
    if ok404 and r.status_code == 404: return {}
    if r.status_code >= 300: raise SystemExit('::error::%s %s → %s %s' % (m, p.split('?')[0], r.status_code, r.text[:900].replace('\n', ' ')))
    return r.json() if r.text else {}
def body(t, attrs=None, id=None, **rel):
    d = {'type': t}
    if id: d['id'] = id
    if attrs: d['attributes'] = attrs
    if rel: d['relationships'] = {k: {'data': {'type': v[0], 'id': v[1]}} for k, v in rel.items()}
    return {'data': d}

app = call('GET', '/v1/apps', params={'filter[bundleId]': BUNDLE})['data'][0]['id']
vers = call('GET', '/v1/apps/%s/appStoreVersions' % app, params={'filter[platform]': 'IOS', 'limit': 10})['data']
for v in vers: note('지금 버전 %s: %s' % (v['attributes']['versionString'], v['attributes']['appStoreState']))
EDIT = ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY')
cur = next((v for v in vers if v['attributes']['versionString'] == VERSION), None)
if cur and cur['attributes']['appStoreState'] not in EDIT:
    raise SystemExit('::error::버전 %s 은 이미 %s 상태라 고칠 수 없음' % (VERSION, cur['attributes']['appStoreState']))
if not cur:
    # 다른 번호로 준비 중인 버전이 있으면 그것을 건드리지 않고 멈춘다 (애플은 한 번에 하나만 허용)
    cur = call('POST', '/v1/appStoreVersions', json=body('appStoreVersions', {'platform': 'IOS', 'versionString': VERSION, 'releaseType': 'AFTER_APPROVAL'}, app=('apps', app)))['data']
    note('버전 %s 만듦' % VERSION)
else:
    call('PATCH', '/v1/appStoreVersions/' + cur['id'], json=body('appStoreVersions', {'releaseType': 'AFTER_APPROVAL'}, cur['id']))
VER = cur['id']

def upload(set_id, path):
    data = path.read_bytes()
    res = call('POST', '/v1/appScreenshots', json=body('appScreenshots', {'fileName': path.name, 'fileSize': len(data)}, appScreenshotSet=('appScreenshotSets', set_id)))['data']
    for op in res['attributes']['uploadOperations']:
        r = requests.request(op['method'], op['url'], headers={h['name']: h['value'] for h in op.get('requestHeaders', [])}, data=data[op['offset']:op['offset'] + op['length']], timeout=120)
        if r.status_code >= 300: raise SystemExit('::error::사진 올리기 실패 %s' % r.status_code)
    call('PATCH', '/v1/appScreenshots/' + res['id'], json=body('appScreenshots', {'uploaded': True, 'sourceFileChecksum': hashlib.md5(data).hexdigest()}, res['id']))
    return res['id']

shots = []
for l in call('GET', '/v1/appStoreVersions/%s/appStoreVersionLocalizations' % VER)['data']:
    loc = l['attributes']['locale']; k = loc.split('-')[0]
    call('PATCH', '/v1/appStoreVersionLocalizations/' + l['id'], json=body('appStoreVersionLocalizations', dict(TEXT.get(k, {}), whatsNew=WHATS_NEW.get(k, WHATS_NEW['en'])), l['id']))
    if k in ('ko', 'en'):
        sets = call('GET', '/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % l['id'])['data']
        s = next((x for x in sets if x['attributes']['screenshotDisplayType'] == 'APP_IPHONE_67'), None)
        if s:
            for o in call('GET', '/v1/appScreenshotSets/%s/appScreenshots' % s['id'])['data']: call('DELETE', '/v1/appScreenshots/' + o['id'])
        else:
            s = call('POST', '/v1/appScreenshotSets', json=body('appScreenshotSets', {'screenshotDisplayType': 'APP_IPHONE_67'}, appStoreVersionLocalization=('appStoreVersionLocalizations', l['id'])))['data']
        shots += [upload(s['id'], STORE / ('iphone69_%s_%d.jpg' % (k, i))) for i in (1, 2, 3)]
    note('소개글·새로운 기능 (%s)' % loc)
for sid in shots:
    for _ in range(30):
        st = call('GET', '/v1/appScreenshots/' + sid)['data']['attributes']['assetDeliveryState']['state']
        if st == 'COMPLETE': break
        if st == 'FAILED': raise SystemExit('::error::사진 처리 실패')
        time.sleep(5)
    else: raise SystemExit('::error::사진 처리가 끝나지 않음')
note('스크린샷 %d장' % len(shots))

# 심사 메모 (연락처는 이전 버전 값이 이어진다 — 없으면 멈춤)
rd = call('GET', '/v1/appStoreVersions/%s/appStoreReviewDetail' % VER, ok404=True).get('data')
if not rd: raise SystemExit('::error::심사 연락처가 새 버전에 없음')
a = rd['attributes']
if not (a.get('contactEmail') and a.get('contactPhone') and a.get('contactLastName')): raise SystemExit('::error::심사 연락처가 비어 있음')
memo = 'Version %s simplifies the scoreboard: one ranking list (top 10 plus your own rank) and the hall of fame. Nothing else changed.\n\n' % VERSION
memo += (STORE / 'review_reply.txt').read_text().split('\n\n', 1)[1].replace('Attached. It starts', 'Provided with version 1.0. It starts')
call('PATCH', '/v1/appStoreReviewDetails/' + rd['id'], json=body('appStoreReviewDetails', {'notes': memo[:4000]}, rd['id']))
note('심사 메모')

for _ in range(50):
    bs = call('GET', '/v1/builds', params={'filter[app]': app, 'filter[preReleaseVersion.version]': VERSION, 'sort': '-uploadedDate', 'limit': 3})['data']
    if bs and bs[0]['attributes']['processingState'] == 'VALID': break
    print('빌드 처리 기다리는 중', [b['attributes']['processingState'] for b in bs], flush=True); time.sleep(30)
else: raise SystemExit('::error::%s 빌드가 아직 준비되지 않음 (testflight 를 먼저 돌리기)' % VERSION)
b = bs[0]
if b['attributes'].get('usesNonExemptEncryption') is None:
    call('PATCH', '/v1/builds/' + b['id'], json=body('builds', {'usesNonExemptEncryption': False}, b['id']))
call('PATCH', '/v1/appStoreVersions/%s/relationships/build' % VER, json={'data': {'type': 'builds', 'id': b['id']}})
note('빌드 %s 연결' % b['attributes']['version'])

subs = call('GET', '/v1/reviewSubmissions', params={'filter[app]': app, 'filter[platform]': 'IOS', 'filter[state]': 'READY_FOR_REVIEW'})['data']
sub = subs[0] if subs else call('POST', '/v1/reviewSubmissions', json=body('reviewSubmissions', {'platform': 'IOS'}, app=('apps', app)))['data']
if not call('GET', '/v1/reviewSubmissions/%s/items' % sub['id'])['data']:
    call('POST', '/v1/reviewSubmissionItems', json=body('reviewSubmissionItems', None, reviewSubmission=('reviewSubmissions', sub['id']), appStoreVersion=('appStoreVersions', VER)))
call('PATCH', '/v1/reviewSubmissions/' + sub['id'], json=body('reviewSubmissions', {'submitted': True}, sub['id']))
time.sleep(8)
note('✅ 심사 제출함 — %s 상태: %s' % (VERSION, call('GET', '/v1/appStoreVersions/' + VER)['data']['attributes']['appStoreState']))
s = os.environ.get('GITHUB_STEP_SUMMARY')
if s: open(s, 'a').write('## 오션럼블 업데이트\n' + '\n'.join('- ' + x for x in out) + '\n')
