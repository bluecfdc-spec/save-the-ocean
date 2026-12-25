#!/usr/bin/env python3
"""App Store Connect 앱 화면 자동 채우기 (CI 전용) — 오션럼블 iOS 1.0

채우는 것: 소개글(한국어·영어)·키워드·프로모션 문구·지원/개인정보 주소·부제, 6.9형 스크린샷,
카테고리(게임 > 아케이드), 연령 등급 답변, 최신 빌드 연결, 이용권 상품 심사용 사진.
못 하는 것(애플이 프로그램으로 열어 주지 않음): 앱 개인정보 설문, 가격·국가, 심사 연락처, 최종 심사 제출.
각 단계는 따로 돌아서, 하나가 실패해도 나머지는 계속한다. 결과는 맨 끝 요약에 나온다.
"""
import hashlib, os, sys, time, pathlib
import jwt, requests

BUNDLE = 'com.divinegenesis.oceanrumble'
PRODUCT = 'ocean_season_pass'
KEY_ID, ISSUER, KEY_PATH = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID'], os.environ['KEY_PATH']
P8 = open(KEY_PATH, 'rb').read().decode()
API = 'https://api.appstoreconnect.apple.com'
STORE = pathlib.Path(__file__).resolve().parent.parent / 'store'
RESULTS = []

def token():
    now = int(time.time())
    return jwt.encode({'iss': ISSUER, 'iat': now, 'exp': now + 900, 'aud': 'appstoreconnect-v1'}, P8, algorithm='ES256', headers={'kid': KEY_ID})

class ApiError(Exception): pass

def call(method, path, **kw):
    url = path if path.startswith('http') else API + path
    r = requests.request(method, url, headers={'Authorization': 'Bearer ' + token()}, timeout=90, **kw)
    if r.status_code >= 300:
        raise ApiError('%s %s → %s: %s' % (method, path.split('?')[0], r.status_code, r.text[:600]))
    return r.json() if r.text else {}

def step(name):
    def wrap(fn):
        try:
            out = fn(); RESULTS.append(('✅', name, out or ''))
        except Exception as e:
            RESULTS.append(('❌', name, str(e)[:700]))
        return fn
    return wrap

KO = {
    'description': (
        '바다 위 구축함을 몰고 심해의 적 잠수함을 격침하세요.\n'
        '좌우로 움직이고, 폭뢰를 떨어뜨리고, 세력의 필살기로 판을 뒤집으세요.\n\n'
        '• 세 세력 중 하나를 고르세요: 서지 · 게일 · 솔라 (언제든 바꿀 수 있어요)\n'
        '• 1등부터 한눈에 보이는 시즌 순위판과 내 최고 점수의 전체 등수\n'
        '• 시즌 TOP 10, 내 최고 기록과 전체 등수, 시즌별 명예의 전당\n'
        '• 플레이는 무료·무제한. 순위판 기록 등록은 시즌마다 3회 무료, 그 뒤엔 시즌 이용권\n'
        '• 광고 없음'),
    'keywords': '잠수함,해전,구축함,폭뢰,아케이드,슈팅,랭킹,순위,세력,바다,럼블',
    'promotionalText': '세 세력의 바다 전쟁! 잠수함을 격침하고 시즌 TOP 10에 이름을 올리세요.',
    'supportUrl': 'https://bluecfdc-spec.github.io/save-the-ocean/',
}
EN = {
    'description': (
        'Command a destroyer and sink enemy submarines in the deep.\n'
        "Move left and right, drop depth charges, and turn the tide with your faction's special attack.\n\n"
        '• Pick a faction: Surge · Gale · Solar (switch any time)\n'
        "• A clear season ranking from 1st place down, with your own rank always in view\n"
        '• Season TOP 10, your best score and overall rank, and a Hall of Fame for every season\n'
        '• Free, unlimited play. Post to the leaderboard 3 times free each season, then with a Season Pass\n'
        '• No ads'),
    'keywords': 'submarine,naval,destroyer,depth charge,arcade,shooter,ranking,faction,war,ocean,rumble',
    'promotionalText': 'A three-faction war beneath the waves! Sink submarines and claim a spot in the Season TOP 10.',
    'supportUrl': 'https://bluecfdc-spec.github.io/save-the-ocean/',
}
PRIVACY = 'https://bluecfdc-spec.github.io/save-the-ocean/privacy.html'
SUBTITLE = {'ko': '심해 잠수함을 격침하라', 'en-US': 'Sink the deep-sea subs'}

# ---- 앱 / 버전 찾기 ----
apps = call('GET', '/v1/apps', params={'filter[bundleId]': BUNDLE})['data']
if not apps:
    print('::error::App Store Connect 에 %s 앱이 없습니다 (신규 앱을 먼저 만들어야 함)' % BUNDLE); sys.exit(1)
APP = apps[0]['id']
vers = call('GET', '/v1/apps/%s/appStoreVersions' % APP, params={'filter[platform]': 'IOS', 'limit': 10})['data']
editable = [v for v in vers if v['attributes']['appStoreState'] in ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED')]
if not editable:
    print('::error::수정할 수 있는 버전이 없습니다: %s' % [(v['attributes']['versionString'], v['attributes']['appStoreState']) for v in vers]); sys.exit(1)
VER = editable[0]['id']
print('앱', APP, '버전', editable[0]['attributes']['versionString'], editable[0]['attributes']['appStoreState'])

def version_locs():
    return {l['attributes']['locale']: l for l in call('GET', '/v1/appStoreVersions/%s/appStoreVersionLocalizations' % VER)['data']}

def put_version_loc(locale, attrs):
    locs = version_locs()
    if locale in locs:
        call('PATCH', '/v1/appStoreVersionLocalizations/' + locs[locale]['id'], json={'data': {'type': 'appStoreVersionLocalizations', 'id': locs[locale]['id'], 'attributes': attrs}})
    else:
        call('POST', '/v1/appStoreVersionLocalizations', json={'data': {'type': 'appStoreVersionLocalizations', 'attributes': dict(attrs, locale=locale),
            'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': VER}}}}})

@step('한국어 소개글·키워드·프로모션 문구·지원 주소')
def _():
    locs = version_locs()
    ko = next((k for k in locs if k.startswith('ko')), 'ko')
    put_version_loc(ko, KO); return ko

@step('영어 소개글·키워드·프로모션 문구·지원 주소')
def _():
    put_version_loc('en-US', EN)

@step('앱 정보: 부제·개인정보처리방침 주소·카테고리')
def _():
    infos = call('GET', '/v1/apps/%s/appInfos' % APP)['data']
    info = next((i for i in infos if i['attributes'].get('appStoreState') != 'READY_FOR_SALE'), infos[0])
    locs = {l['attributes']['locale']: l for l in call('GET', '/v1/appInfos/%s/appInfoLocalizations' % info['id'])['data']}
    for loc, sub in SUBTITLE.items():
        key = next((k for k in locs if k.split('-')[0] == loc.split('-')[0]), None)
        attrs = {'subtitle': sub, 'privacyPolicyUrl': PRIVACY}
        if key:
            call('PATCH', '/v1/appInfoLocalizations/' + locs[key]['id'], json={'data': {'type': 'appInfoLocalizations', 'id': locs[key]['id'], 'attributes': attrs}})
        else:
            call('POST', '/v1/appInfoLocalizations', json={'data': {'type': 'appInfoLocalizations', 'attributes': dict(attrs, locale=loc, name='Ocean Rumble'),
                'relationships': {'appInfo': {'data': {'type': 'appInfos', 'id': info['id']}}}}})
    globals()['INFO'] = info['id']
    subs = [c['id'] for c in call('GET', '/v1/appCategories/GAMES/subcategories', params={'limit': 50})['data']]
    rel = {'primaryCategory': {'data': {'type': 'appCategories', 'id': 'GAMES'}},
           'secondaryCategory': {'data': {'type': 'appCategories', 'id': 'ENTERTAINMENT'}}}
    arcade = next((c for c in subs if 'ARCADE' in c), None)
    action = next((c for c in subs if 'ACTION' in c), None)
    if arcade: rel['primarySubcategoryOne'] = {'data': {'type': 'appCategories', 'id': arcade}}
    if action: rel['primarySubcategoryTwo'] = {'data': {'type': 'appCategories', 'id': action}}
    call('PATCH', '/v1/appInfos/' + info['id'], json={'data': {'type': 'appInfos', 'id': info['id'], 'relationships': rel}})
    return '게임 > %s, %s / 엔터테인먼트' % (arcade, action)

@step('연령 등급 답변 (만화 같은 가벼운 폭력만 있음)')
def _():
    decl = call('GET', '/v1/appInfos/%s/ageRatingDeclaration' % INFO)['data']
    have = decl['attributes']
    want = {}
    for k, v in have.items():
        if k in ('violenceCartoonOrFantasy',): want[k] = 'INFREQUENT_OR_MILD'
        elif isinstance(v, bool) or k in ('gambling', 'unrestrictedWebAccess', 'lootBox', 'messagingAndChat', 'userGeneratedContent',
                                          'parentalControls', 'ageAssurance', 'advertising', 'healthOrWellnessTopics', 'seventeenPlus', 'kidsAgeBand'):
            if k == 'kidsAgeBand': continue
            want[k] = False
        elif k.endswith('Override') or k in ('ageRatingOverride', 'ageRatingOverrideV2', 'koreaAgeRatingOverride', 'developerAgeRatingInfoUrl'):
            continue
        else:
            want[k] = 'NONE'
    # 예전 형식 이름이 응답에 없을 때를 대비한 기본값
    for k in ('alcoholTobaccoOrDrugUseOrReferences', 'gamblingSimulated', 'horrorOrFearThemes', 'matureOrSuggestiveThemes',
              'medicalOrTreatmentInformation', 'profanityOrCrudeHumor', 'sexualContentGraphicAndNudity', 'sexualContentOrNudity',
              'violenceRealistic', 'violenceRealisticProlongedGraphicOrSadistic'):
        want.setdefault(k, 'NONE')
    want.setdefault('violenceCartoonOrFantasy', 'INFREQUENT_OR_MILD')
    want.setdefault('gambling', False); want.setdefault('unrestrictedWebAccess', False)
    import re
    for _ in range(4):
        try:
            call('PATCH', '/v1/ageRatingDeclarations/' + decl['id'], json={'data': {'type': 'ageRatingDeclarations', 'id': decl['id'], 'attributes': want}}); break
        except ApiError as e:
            fixes = re.findall(r"attribute '([a-zA-Z]+)'\. Expected an? ([A-Z]+)", str(e))
            if not fixes:
                bad = set(re.findall(r'/attributes/([a-zA-Z]+)', str(e)))
                if not bad: raise
                for k in bad: want.pop(k, None)
            for k, t in fixes: want[k] = False if t == 'BOOLEAN' else 'NONE'
    else:
        raise ApiError('연령 등급 4번 시도 실패')
    return ', '.join('%s=%s' % kv for kv in sorted(want.items()) if kv[1] not in ('NONE', False))

def upload_asset(create_path, rel_type, rel_key, rel_id, path):
    data = path.read_bytes()
    res = call('POST', create_path, json={'data': {'type': create_path.split('/')[-1], 'attributes': {'fileName': path.name, 'fileSize': len(data)},
        'relationships': {rel_key: {'data': {'type': rel_type, 'id': rel_id}}}}})['data']
    for op in res['attributes']['uploadOperations']:
        chunk = data[op['offset']:op['offset'] + op['length']]
        hdr = {h['name']: h['value'] for h in op.get('requestHeaders', [])}
        r = requests.request(op['method'], op['url'], headers=hdr, data=chunk, timeout=120)
        if r.status_code >= 300: raise ApiError('업로드 실패 %s' % r.status_code)
    call('PATCH', '%s/%s' % (create_path, res['id']), json={'data': {'type': create_path.split('/')[-1], 'id': res['id'],
        'attributes': {'uploaded': True, 'sourceFileChecksum': hashlib.md5(data).hexdigest()}}})
    return res['id']

def put_screens(locale_prefix, files):
    locs = version_locs()
    key = next((k for k in locs if k.startswith(locale_prefix)), None)
    if not key: raise ApiError('언어 %s 가 없음' % locale_prefix)
    loc_id = locs[key]['id']
    sets = call('GET', '/v1/appStoreVersionLocalizations/%s/appScreenshotSets' % loc_id)['data']
    s = next((x for x in sets if x['attributes']['screenshotDisplayType'] == 'APP_IPHONE_67'), None)
    if s:
        for old in call('GET', '/v1/appScreenshotSets/%s/appScreenshots' % s['id'])['data']:
            call('DELETE', '/v1/appScreenshots/' + old['id'])
    else:
        s = call('POST', '/v1/appScreenshotSets', json={'data': {'type': 'appScreenshotSets', 'attributes': {'screenshotDisplayType': 'APP_IPHONE_67'},
            'relationships': {'appStoreVersionLocalization': {'data': {'type': 'appStoreVersionLocalizations', 'id': loc_id}}}}})['data']
    for f in files:
        upload_asset('/v1/appScreenshots', 'appScreenshotSets', 'appScreenshotSet', s['id'], f)
    return '%d장' % len(files)

@step('한국어 스크린샷 (iPhone 6.9형)')
def _():
    return put_screens('ko', [STORE / ('iphone69_ko_%d.jpg' % i) for i in (1, 2, 3)])

@step('영어 스크린샷 (iPhone 6.9형)')
def _():
    return put_screens('en', [STORE / ('iphone69_en_%d.jpg' % i) for i in (1, 2, 3)])

@step('이용권 상품 심사용 사진')
def _():
    iaps = call('GET', '/v1/apps/%s/inAppPurchasesV2' % APP, params={'filter[productId]': PRODUCT})['data']
    if not iaps: raise ApiError('상품 %s 가 아직 없음' % PRODUCT)
    iap = iaps[0]
    try:
        old = call('GET', '/v2/inAppPurchases/%s/appStoreReviewScreenshot' % iap['id']).get('data')
        if old: call('DELETE', '/v1/inAppPurchaseAppStoreReviewScreenshots/' + old['id'])
    except ApiError:
        pass
    upload_asset('/v1/inAppPurchaseAppStoreReviewScreenshots', 'inAppPurchases', 'inAppPurchaseV2', iap['id'], STORE / 'iap_review_ko.png')
    return '%s (%s, %s)' % (PRODUCT, iap['attributes'].get('inAppPurchaseType'), iap['attributes'].get('state'))

@step('심사 메모(이용권 상품)')
def _():
    iaps = call('GET', '/v1/apps/%s/inAppPurchasesV2' % APP, params={'filter[productId]': PRODUCT})['data']
    if not iaps: raise ApiError('상품 없음')
    note = ('무료 등록 3회를 다 쓴 뒤 기록 등록 화면에서 결제합니다. 시즌 1은 2027-03-31에 끝나며 다음 시즌은 다시 구매합니다. '
            '게임 플레이·세력 선택은 결제와 상관없이 무료·무제한입니다.')
    call('PATCH', '/v2/inAppPurchases/' + iaps[0]['id'], json={'data': {'type': 'inAppPurchases', 'id': iaps[0]['id'], 'attributes': {'reviewNote': note}}})

@step('최신 빌드를 1.0 버전에 연결')
def _():
    for _ in range(30):
        builds = call('GET', '/v1/builds', params={'filter[app]': APP, 'sort': '-uploadedDate', 'limit': 5})['data']
        ok = [b for b in builds if b['attributes']['processingState'] == 'VALID' and not b['attributes'].get('expired')]
        if builds and builds[0]['attributes']['processingState'] == 'VALID': break   # 가장 최근 빌드가 처리 끝날 때까지 기다림
        print('빌드 처리 기다리는 중…', [b['attributes']['processingState'] for b in builds]); time.sleep(30)
    if not ok: raise ApiError('아직 처리된 빌드가 없음 (애플 처리 중) — 잠시 뒤 다시 실행')
    b = ok[0]
    if b['attributes'].get('usesNonExemptEncryption') is None:
        try: call('PATCH', '/v1/builds/' + b['id'], json={'data': {'type': 'builds', 'id': b['id'], 'attributes': {'usesNonExemptEncryption': False}}})
        except ApiError: pass
    call('PATCH', '/v1/appStoreVersions/%s/relationships/build' % VER, json={'data': {'type': 'builds', 'id': b['id']}})
    return '빌드 %s' % b['attributes']['version']

print('\n==== 결과 ====')
summary = os.environ.get('GITHUB_STEP_SUMMARY')
lines = ['| | 항목 | 결과 |', '|---|---|---|'] + ['| %s | %s | %s |' % (a, b, str(c).replace('|', '/').replace('\n', ' ')) for a, b, c in RESULTS]
print('\n'.join(lines))
if summary:
    with open(summary, 'a') as f: f.write('## 앱 화면 자동 채우기\n' + '\n'.join(lines) + '\n')
