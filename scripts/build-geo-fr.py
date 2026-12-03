#!/usr/bin/env python3
"""
Construit la table « adresse IP -> ville approximative » utilisée par le site (src/lib/visitor-geo.ts).

Source : base DB-IP « IP to City Lite » (licence CC BY 4.0, https://db-ip.com), mise à jour chaque mois,
publiée sur npm par le projet ip-location-db. On ne garde que les adresses situées en France.
Tout se fait sur notre serveur : l'adresse IP d'un visiteur n'est jamais envoyée à un service extérieur.

Mise à jour (une fois par mois suffit) :
    npm pack @ip-location-db/dbip-city-mmdb && tar xzf ip-location-db-dbip-city-mmdb-*.tgz
    pip install maxminddb
    npm pack @etalab/decoupage-administratif && mkdir da && tar xzf etalab-decoupage-administratif-*.tgz -C da
    python3 scripts/build-geo-fr.py package/ da/package/data/   # écrit data/geo/fr-*.bin.gz et data/geo/fr-cities.json.gz

Le référentiel officiel des communes (Etalab, Licence Ouverte) rétablit les accents et ajoute le département
et le code postal principal de chaque ville.

Format (petit-boutiste, compressé gzip) :
    fr-v4.bin : n x uint32 (début de plage IPv4) puis n x uint16 (index de ville, 65535 = hors France)
    fr-v6.bin : n x uint64 (64 premiers bits du début de plage IPv6) puis n x uint16 (idem)
    fr-cities.json : [[ville, région, latitude, longitude, département, code postal], ...]
"""
import gzip, json, struct, sys, os, unicodedata
from collections import OrderedDict
import maxminddb

REGIONS = {
    'Ile-de-France': 'Île-de-France', 'Rhone-Alpes': 'Auvergne-Rhône-Alpes', 'Auvergne-Rhone-Alpes': 'Auvergne-Rhône-Alpes',
    "Provence-Alpes-Cote d'Azur": "Provence-Alpes-Côte d'Azur", 'Provence': "Provence-Alpes-Côte d'Azur",
    'New Aquitaine': 'Nouvelle-Aquitaine', 'Brittany': 'Bretagne', 'Normandy': 'Normandie', 'Bourgogne': 'Bourgogne-Franche-Comté',
    'Bourgogne-Franche-Comte': 'Bourgogne-Franche-Comté', 'Corsica': 'Corse', 'Grande-terre': 'Guadeloupe', 'Les Abymes': 'Guadeloupe',
    'Basse-terre': 'Guadeloupe', 'Fort-de-france': 'Martinique', 'Le Marin': 'Martinique', 'Cayenne': 'Guyane',
    'Saint-paul': 'La Réunion', 'Province Nord': 'Nouvelle-Calédonie', 'Collectivity of Saint Martin': 'Saint-Martin',
}
NONE = 0xFFFF

src = sys.argv[1] if len(sys.argv) > 1 else 'package'
ref = sys.argv[2] if len(sys.argv) > 2 else None

def norm(s):
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
    return ''.join(ch if ch.isalnum() else ' ' for ch in s).replace(' st ', ' saint ').split()

communes = {}
if ref:
    regions = {r['code']: r['nom'] for r in json.load(open(os.path.join(ref, 'regions.json'), encoding='utf-8'))}
    depts = {d['code']: d['nom'] for d in json.load(open(os.path.join(ref, 'departements.json'), encoding='utf-8'))}
    for c in json.load(open(os.path.join(ref, 'communes.json'), encoding='utf-8')):
        if c.get('type') != 'commune-actuelle': continue
        communes.setdefault(' '.join(norm(c['nom'])), []).append({
            'nom': c['nom'], 'region': regions.get(c.get('region'), ''), 'dept': f"{depts.get(c.get('departement'), '')} ({c.get('departement')})",
            'cp': (c.get('codesPostaux') or [''])[0], 'pop': c.get('population') or 0,
        })

def official(city, region):
    cands = communes.get(' '.join(norm(city)), [])
    same = [c for c in cands if norm(c['region']) == norm(region)]
    pick = same or (cands if len(cands) == 1 else [])
    return max(pick, key=lambda c: c['pop']) if pick else None
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'geo')
cities = OrderedDict()  # (ville, région) -> [index, somme lat, somme lng, n]

def city_index(rec):
    region = REGIONS.get(rec.get('state1') or '', rec.get('state1') or '')
    key = (rec.get('city') or '', region)
    c = cities.get(key)
    if c is None:
        if len(cities) >= NONE: raise SystemExit('trop de villes')
        c = cities[key] = [len(cities), 0.0, 0.0, 0]
    c[1] += rec.get('latitude') or 0; c[2] += rec.get('longitude') or 0; c[3] += 1
    return c[0]

def build(version, shift):
    reader = maxminddb.open_database(os.path.join(src, f'dbip-city-ipv{version}.mmdb'))
    starts, idx = [], []
    def push(start, i):
        if starts and starts[-1] == start: return          # plage plus fine que /64 en IPv6 : on garde la première
        if idx and idx[-1] == i and (i == NONE or prev_end[0] == start): return  # plages contiguës de la même ville
        starts.append(start); idx.append(i)
    prev_end = [None]
    for net, rec in reader:
        start, end = int(net.network_address) >> shift, (int(net.broadcast_address) >> shift) + 1
        if rec.get('country_code') != 'FR':
            push(start, NONE)
        else:
            if prev_end[0] is not None and prev_end[0] != start: push(prev_end[0], NONE)  # trou dans la base
            push(start, city_index(rec))
        prev_end[0] = end
    return starts, idx

v4s, v4i = build(4, 0)
v6s, v6i = build(6, 64)
fmt = lambda n, c: '<' + c * n
with gzip.open(os.path.join(out, 'fr-v4.bin.gz'), 'wb', 9) as f:
    f.write(struct.pack(fmt(len(v4s), 'I'), *v4s)); f.write(struct.pack(fmt(len(v4i), 'H'), *v4i))
with gzip.open(os.path.join(out, 'fr-v6.bin.gz'), 'wb', 9) as f:
    f.write(struct.pack(fmt(len(v6s), 'Q'), *v6s)); f.write(struct.pack(fmt(len(v6i), 'H'), *v6i))
table, matched = [], 0
for (city, region), v in cities.items():
    o = official(city, region)
    matched += bool(o)
    table.append([o['nom'] if o else city, o['region'] if o else region, round(v[1] / v[3], 3), round(v[2] / v[3], 3), o['dept'] if o else '', o['cp'] if o else ''])
print(f'{matched} villes rapprochées du référentiel officiel')
with gzip.open(os.path.join(out, 'fr-cities.json.gz'), 'wt', 9, encoding='utf-8') as f:
    json.dump(table, f, ensure_ascii=False, separators=(',', ':'))
print(f'IPv4 : {len(v4s)} plages, IPv6 : {len(v6s)} plages, {len(table)} villes')
