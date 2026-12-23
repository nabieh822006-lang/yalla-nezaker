import json, subprocess, urllib.request as u
PROJ = 'yalla-nezaker'
content = open('r.rules', encoding='utf-8').read()
tok = subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()
hdr = {'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'}
def call(url, body, method=None):
    req = u.Request(url, json.dumps(body).encode(), hdr, method=method)
    return json.load(u.urlopen(req, timeout=60))
rs = call('https://firebaserules.googleapis.com/v1/projects/%s/rulesets' % PROJ,
          {'source': {'files': [{'name': 'firestore.rules', 'content': content}]}})
print('ruleset:', rs['name'])
rel = call('https://firebaserules.googleapis.com/v1/projects/%s/releases/cloud.firestore' % PROJ,
           {'release': {'name': 'projects/%s/releases/cloud.firestore' % PROJ, 'rulesetName': rs['name']}},
           method='PATCH')
print('release:', rel['name'], rel.get('rulesetName'))
