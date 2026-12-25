#!/usr/bin/env python3
"""오션럼블 심사 상태 확인 + (승인돼서 '개발자 출시 대기'이면) 출시 — CI 전용.
RELEASE=1 일 때만 출시 요청을 보낸다. 결과는 요약에 적는다."""
import os, sys, time, jwt, requests
BUNDLE, PRODUCT = 'com.divinegenesis.oceanrumble', 'ocean_season_pass'
KEY_ID, ISSUER = os.environ['ASC_KEY_ID'], os.environ['ASC_ISSUER_ID']
P8 = open(os.environ['KEY_PATH']).read()
API = 'https://api.appstoreconnect.apple.com'
def tok():
    n = int(time.time()); return jwt.encode({'iss': ISSUER, 'iat': n, 'exp': n + 900, 'aud': 'appstoreconnect-v1'}, P8, algorithm='ES256', headers={'kid': KEY_ID})
def call(m, p, **kw):
    r = requests.request(m, API + p, headers={'Authorization': 'Bearer ' + tok()}, timeout=60, **kw)
    if r.status_code >= 300: raise SystemExit('::error::%s %s → %s %s' % (m, p, r.status_code, r.text[:500]))
    return r.json() if r.text else {}
out = []
app = call('GET', '/v1/apps', params={'filter[bundleId]': BUNDLE})['data'][0]
out.append('앱 id %s (%s)' % (app['id'], app['attributes']['name']))
vers = call('GET', '/v1/apps/%s/appStoreVersions' % app['id'], params={'filter[platform]': 'IOS', 'limit': 5})['data']
for v in vers:
    a = v['attributes']; out.append('버전 %s: %s / 출시 방식 %s' % (a['versionString'], a.get('appVersionState') or a['appStoreState'], a.get('releaseType')))
iap = call('GET', '/v1/apps/%s/inAppPurchasesV2' % app['id'], params={'filter[productId]': PRODUCT})['data']
for i in iap: out.append('상품 %s: %s' % (i['attributes']['productId'], i['attributes']['state']))
v = vers[0]; st = v['attributes']['appStoreState']
if os.environ.get('RELEASE') == '1':
    if st == 'PENDING_DEVELOPER_RELEASE':
        call('POST', '/v1/appStoreVersionReleaseRequests', json={'data': {'type': 'appStoreVersionReleaseRequests',
            'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': v['id']}}}}})
        out.append('✅ 출시 요청 보냄 (보통 몇 시간~하루 안에 스토어에 보임)')
        time.sleep(10)
        out.append('지금 상태: ' + call('GET', '/v1/appStoreVersions/' + v['id'])['data']['attributes']['appStoreState'])
    else:
        out.append('출시 안 함: 상태가 %s (승인 대기·이미 출시 등)' % st)
out.append('스토어 주소: https://apps.apple.com/kr/app/id%s' % app['id'])
print('\n'.join(out))
s = os.environ.get('GITHUB_STEP_SUMMARY')
if s: open(s, 'a').write('## 오션럼블 상태\n' + '\n'.join('- ' + x for x in out) + '\n')
