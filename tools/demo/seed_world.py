"""Puts the demo world on the map of a running instance and publishes it. Safe to run again: a
resource that is already on the map is not placed twice, and no participant is created.

    python tools/demo/seed_world.py [base-url]        (default: http://127.0.0.1:5173, the demo instance)

The organizer password is read from user-secrets on this machine and is never printed.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://127.0.0.1:5173'
PROJECT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'BeyondFest.Server')

# (resource, zone, metres north, metres east, chest content or None for the catalog's default)
PLAN = [
    ('chest_sponsor', 'sponsor-corner', 0, 0, None),
    ('chest_starter', 'chill-zone', 0, 0, None),
    ('npc_dj', 'discovery-stage', 0, 0, None),
    ('coin_bundle', 'prize-point', 0, 0, None),
    ('chest_rare', 'main-stage', 0, 0, {'tokens': 25, 'prizeKey': 'festival_tshirt'}),
    ('npc_explorer', 'chill-zone', 10, 8, None),
    ('npc_barista', 'sponsor-corner', -8, 8, None),
]


def call(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        request.add_header('Content-Type', 'application/json')
    if token:
        request.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, json.loads(response.read() or 'null')
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            return error.code, json.loads(raw)
        except ValueError:
            return error.code, None


def admin_token():
    listed = subprocess.run(['dotnet', 'user-secrets', 'list', '--project', PROJECT], capture_output=True, text=True).stdout
    password = next(line.split(' = ', 1)[1] for line in listed.splitlines() if line.startswith('Auth:AdminPassword'))
    status, body = call('POST', '/api/admin/login', {'password': password})
    if status != 200:
        sys.exit('organizer sign-in failed: HTTP %s' % status)
    return body['token']


def middle(polygon):
    return sum(p['lat'] for p in polygon) / len(polygon), sum(p['lng'] for p in polygon) / len(polygon)


admin = admin_token()
status, world = call('GET', '/api/admin/world', token=admin)
zones = {zone['key']: zone for zone in world['zones']}
on_map = {spawn['resourceKey'] for spawn in world['spawns'] if spawn['status'] in ('Draft', 'Published')}

for key, zone, north, east, content in PLAN:
    if key in on_map:
        continue
    lat, lng = middle(zones[zone]['polygon'])
    body = {'resourceKey': key, 'position': {'lat': lat + north / 111320.0, 'lng': lng + east / 79500.0}}
    if content:
        body['content'] = content
    status, placed = call('POST', '/api/admin/spawns', body, admin)
    if status != 200 and (north or east):
        body['position'] = {'lat': lat, 'lng': lng}
        status, placed = call('POST', '/api/admin/spawns', body, admin)
    print('place', key, 'in', zone, '->', status, (placed or {}).get('code', ''))

status, world = call('POST', '/api/admin/world/publish', token=admin)
print('publish ->', status)
print('on the map:', ', '.join('%s (%s)' % (spawn['name'], spawn['status']) for spawn in world['spawns']))
