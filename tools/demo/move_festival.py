"""Brings the demo festival of a running instance to a new centre. Everything on the map moves
with it; participants and what they own are untouched. The same thing the organizer does from
the console with "Adu festivalul la locația mea", for when the place is known by its coordinates.

    python tools/demo/move_festival.py <lat> <lng> [base-url]     (default: http://127.0.0.1:5173)

The organizer password is read from user-secrets on this machine and is never printed.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

if len(sys.argv) < 3:
    sys.exit(__doc__)
LAT, LNG = float(sys.argv[1]), float(sys.argv[2])
BASE = sys.argv[3].rstrip('/') if len(sys.argv) > 3 else 'http://127.0.0.1:5173'
PROJECT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'BeyondFest.Server')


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


listed = subprocess.run(['dotnet', 'user-secrets', 'list', '--project', PROJECT], capture_output=True, text=True).stdout
password = next(line.split(' = ', 1)[1] for line in listed.splitlines() if line.startswith('Auth:AdminPassword'))
status, body = call('POST', '/api/admin/login', {'password': password})
if status != 200:
    sys.exit('organizer sign-in failed: HTTP %s' % status)

status, world = call('POST', '/api/admin/festival/move', {'position': {'lat': LAT, 'lng': LNG}}, body['token'])
print('move -> %s' % status)
if status == 200:
    centre = world['festival']['center']
    print('centre: %.7f, %.7f | zones: %d | resources: %d' % (centre['lat'], centre['lng'], len(world['zones']), len(world['spawns'])))
