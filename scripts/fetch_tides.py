#!/usr/bin/env python3
"""Fetch ADMIRALTY high/low predictions for Southend and write tides.json.

Runs inside GitHub Actions. The subscription key comes from the ADMIRALTY_KEY
repository secret and is never written to the published site.

    python3 scripts/fetch_tides.py _site/tides.json

If the key is missing or the request fails, it reuses the currently published
tides.json (PREVIOUS_URL) when that still covers the coming days; otherwise it
writes nothing and the app falls back to its rough sea model.
"""
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request

API = 'https://admiraltyapi.azure-api.net/uktidalapi/api/V1/Stations/0110/TidalEvents?duration=7'
STATION = 'Southend-on-Sea (0110), reference for Leigh'


def parse(raw):
    if not isinstance(raw, list):
        raise ValueError('unexpected response shape')
    events = {}
    for e in raw:
        if not isinstance(e, dict) or e.get('Filtered'):
            continue
        kind = {'HighWater': 'High', 'LowWater': 'Low'}.get(e.get('EventType'))
        h = e.get('Height')
        if not kind or isinstance(h, bool) or not isinstance(h, (int, float)) or not math.isfinite(h):
            continue
        try:
            stamp = dt.datetime.fromisoformat(str(e['DateTime']).replace('Z', '+00:00'))
        except (KeyError, ValueError):
            continue
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=dt.timezone.utc)  # ADMIRALTY times are UTC
        t = round(stamp.timestamp())
        events[t] = {'t': t, 'h': round(float(h), 3), 'type': kind,
                     'approx': bool(e.get('IsApproximateTime') or e.get('IsApproximateHeight'))}
    out = sorted(events.values(), key=lambda x: x['t'])
    if len(out) < 4:
        raise ValueError('too few events returned')
    return out


def fetch(url, headers=None):
    req = urllib.request.Request(url, headers=dict({'Accept': 'application/json', 'User-Agent': 'TIDE-site-builder'}, **(headers or {})))
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read(4_000_000).decode('utf-8'))


def previous():
    url = os.environ.get('PREVIOUS_URL')
    if not url:
        return None
    try:
        data = fetch(url)
        if data.get('events') and data['events'][-1]['t'] > time.time() + 2 * 86400:
            print('Reusing the published tides.json, which still covers the next two days.')
            return data
    except (urllib.error.URLError, OSError, ValueError, KeyError, TypeError):
        pass
    return None


def main(path):
    key = os.environ.get('ADMIRALTY_KEY', '').strip()
    data = None
    if not key:
        print('::warning::ADMIRALTY_KEY secret is not set; the site will use its fallback sea model.')
    else:
        try:
            events = parse(fetch(API, {'Ocp-Apim-Subscription-Key': key}))
            data = {'source': 'admiralty', 'station': STATION, 'fetched': round(time.time()), 'events': events,
                    'attribution': 'Contains ADMIRALTY® tidal data: © Crown Copyright and database right.'}
            print('Fetched %d events from ADMIRALTY.' % len(events))
        except urllib.error.HTTPError as e:
            print('::warning::ADMIRALTY returned HTTP %s (check the key, subscription or quota).' % e.code)
        except (urllib.error.URLError, OSError, ValueError) as e:
            print('::warning::Could not fetch ADMIRALTY predictions: %s' % type(e).__name__)
    data = data or previous()
    if data is None:
        return
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'tides.json')
