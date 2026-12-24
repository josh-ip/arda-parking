"""Rebuild the static map and parking data with Python 3 and curl. Run at repo root."""
import heapq
import json
import math
import re
import subprocess
import tempfile
import urllib.parse
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from layout import layout

BOX = "POLYGON ((-122.431 37.750, -122.401 37.750, -122.401 37.773, -122.431 37.773, -122.431 37.750))"
CENTER = [-122.416352192, 37.761414528]
SCALE = [88090, -111000]
TODAY = datetime.now(ZoneInfo("America/Los_Angeles")).date().isoformat()
CACHE = Path('.cache', TODAY)
CACHE.mkdir(exist_ok=True, parents=True)


def query(name, dataset, fields, where, limit=100000):
    file = CACHE / (name + '.json')
    if not file.exists():
        params = urllib.parse.urlencode({'$select': fields, '$where': where, '$limit': limit})
        url = f'https://data.sf.gov/resource/{dataset}.json?{params}'
        print('Fetching', name, flush=True)
        with tempfile.NamedTemporaryFile(dir=CACHE) as out:
            subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '150', url], stdout=out, check=True)
            out.seek(0)
            rows = json.load(out)
            if not isinstance(rows, list) or len(rows) >= limit:
                raise ValueError('Incomplete response for ' + name)
            file.write_bytes(Path(out.name).read_bytes())
    return json.loads(file.read_bytes())


def project(pair):
    return [round((n - c) * s, 1) for n, c, s in zip(pair, CENTER, SCALE)]


def path(row, field='shape'):
    return list(map(project, row[field]['coordinates']))


def nearest(point, line):
    def offset(a, b):
        dx, dy = b[0]-a[0], b[1]-a[1]
        x, y = point[0]-a[0], point[1]-a[1]
        t = max(0, min(1, (x*dx+y*dy) / (dx*dx+dy*dy or 1)))
        return x-t*dx, y-t*dy
    return min((offset(a, b) for a, b in zip(line, line[1:])), key=lambda v: math.hypot(*v))


def side_of_street(points, road):
    # Source W/E values also occur on east-west streets. Measure the curb
    # against the street centerline instead, including for curved roads.
    xy = [sum(axis) / len(axis) for axis in zip(*points)]
    a, b = min(zip(road, road[1:]), key=lambda ab: math.hypot(*nearest(xy, ab)))
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = math.hypot(dx, dy)
    if not length or math.hypot(*nearest(xy, [a,b])) > 24:
        return None
    offset = ((xy[1]-a[1])*dx - (xy[0]-a[0])*dy) / length
    x, y = -dy*offset/length, dx*offset/length
    if not 1.5 <= abs(offset) <= 24:
        return None
    return ('West' if x < 0 else 'East') if abs(x) > abs(y) else ('North' if y < 0 else 'South')


def name(s):
    s = (s or '').split(chr(92))[0].strip()
    s = re.sub(r' (ST|AVE|BLVD|WAY|ALY|PL|LN|CT|TER)$', '', s or '')
    return s.lower() if s[:1].isdigit() else s.title()


def minutes(t):
    h, m = map(int, t.split(':'))
    return 1440 if t == '23:59' else 60*h+m


def rule(row):
    kind = 'block'
    if row.get('policy_sub_category') == 'Street Cleaning':
        kind = 'clean'
    elif (row['policy_category'] == 'General Parking' and float(row.get('rate', 1)) == 0
          and row.get('max_stay_unit') == 'hour' and float(row.get('max_stay', 0)) >= 24):
        kind = 'free'
    elif (row['policy_category'] == 'General Parking' and float(row.get('rate', 1)) == 0
          and row.get('max_stay_unit') == 'hour' and 0 < float(row.get('max_stay', 0)) < 24):
        kind = 'limit'
    elif row['policy_category'] == 'Residential Permit Parking':
        kind = 'resident'
    days = row.get('days_of_week_int_list')
    if not days or not row.get('time_of_day_start') or not row.get('time_of_day_end'):
        return ['block', '0123456', 0, 1440, '12345']
    spec = [kind, days, minutes(row['time_of_day_start']), minutes(row['time_of_day_end']),
            row.get('weeks_of_month', '12345').replace(',', '')]
    if row.get('end_date') or row.get('start_date', '')[:10] > TODAY:
        spec += [row.get('start_date', '')[:10], row.get('end_date', '9999')[:10]]
    return spec


def fetch():
    geo = f"intersects(shape,'{BOX}')"
    line = f"intersects(line,'{BOX}')"
    roads = query('roads', '3psu-pn9h', 'cnn,streetname,line,oneway', 'active=true AND '+line)
    sweeps = query('sweeps', 'yhqp-riqs', 'cnn,blockside,weekday,fromhour,tohour,week1,week2,week3,week4,week5,holidays', line)
    common = 'policy_category,policy_sub_category,days_of_week_int_list,weeks_of_month,start_date,end_date,time_of_day_start,time_of_day_end,label'
    subset = "in ('General Parking','No Parking Some Time')"
    curbs = query('curbs', 'wntw-x37e', 'curb_zone_id,street_cnn,street_name,cross_street_start_name,cross_street_end_name,side_of_street,num_spaces,length_ft,'+common.replace(',label','')+',max_stay,max_stay_unit,rate,label,shape,data_as_of', geo+' AND policy_category '+subset)
    others = query('others', 'wntw-x37e', 'curb_zone_id,'+common, geo+' AND policy_category not '+subset)
    meters = query('meters', '8vzz-qzz9', 'street_seg_ctrln_id,active_meter_flag,shape', geo+" and on_offstreet_type='ON'")
    permits = query('permits', 'x8nh-xzn6', 'cnn,permit_type,permit_start_date,permit_end_date', "permit_zipcode in ('94110','94103','94107') or analysis_neighborhood in ('Mission','Potrero Hill','Mission Bay','South of Market')")
    closures = query('closures', '8x25-yybr', 'cnn,start_dt,end_dt', geo+" and upper(status)='PERMITTED'")
    parks = query('parks', 'gtr9-ntp6', 'property_name,shape', geo)
    buildings = query('buildings', 'ynuv-fyni', 'shape', geo)
    return roads, sweeps, curbs, others, meters, permits, closures, parks, buildings


def polygons(rows):
    for row in rows:
        for poly in row['shape']['coordinates']:
            pts = [list(map(round, project(pair))) for pair in poly[0][:-1]]
            if len(pts) < 3:
                continue
            yield pts


def distances(roads, streets):
    # Street-network walking estimate. Start at the projection of Arda's
    # address onto Shotwell, then work outward through shared intersections.
    graph = defaultdict(list)
    for row in roads:
        if re.search(r'HWY|RAMP|FREEWAY|^I-', row.get('streetname', '')):
            continue
        line = streets[row['cnn']]
        a, b = tuple(line[0]), tuple(line[-1])
        length = sum(map(math.dist, line, line[1:]))
        graph[a].append((b, length))
        graph[b].append((a, length))
    home = streets['11836000']
    entry = [-v for v in nearest([0, 0], home)]
    queue = [(math.dist(p, entry), tuple(p)) for p in (home[0], home[-1])]
    heapq.heapify(queue)
    best = {}
    while queue:
        d, p = heapq.heappop(queue)
        if p in best:
            continue
        best[p] = d
        for end, length in graph[p]:
            if end not in best:
                heapq.heappush(queue, (d+length, end))
    return best, entry


def access(line, road, best, entry, same_block):
    # Approximate a curb stretch by its center and project onto the road
    # for a Street View link, keeping the actual curb for directions.
    center = [(a+b)/2 for a, b in zip(line[0], line[-1])]
    delta = nearest(center, road)
    view = [round(c-d, 1) for c, d in zip(center, delta)]
    legs = [math.dist(p, view) + best[tuple(p)] for p in (road[0], road[-1]) if tuple(p) in best]
    if same_block:
        legs.append(math.dist(view, entry))
    return dict(view=view, meters=round(min(legs)) if legs else None)


def curb_checks():
    geo = f"intersects(shape,'{BOX}')"
    regs = query('limits', 'hi6h-neyh', 'regulation,days,hrs_begin,hrs_end,rpparea1,hrlimit,exceptions,shape',
                 geo + ' and rpparea1 is not null')
    areas = defaultdict(list)
    days = {'M-F': '12345', 'M-Sa': '123456', 'M-Su': '0123456'}
    for r in regs:
        if (r['regulation'] != 'Time limited' or r.get('days') not in days or not r.get('hrlimit')
                or not r.get('hrs_begin') or not r.get('hrs_end')):
            continue
        start, end = (int(r[key]) for key in ('hrs_begin', 'hrs_end'))
        hours = [v//100*60 + v%100 for v in (start, end)]
        if not 0 <= hours[0] < hours[1] <= 1440:
            continue
        rule = ['rpp', days[r['days']], *hours, '12345']
        for line in r['shape']['coordinates']:
            areas[r['rpparea1']].append((list(map(project, line)), rule, r['hrlimit']))
    fixed = defaultdict(list)
    conflicts = query('curb_info', 'wntw-x37e', 'street_cnn,curb_zone_id,policy_category,shape',
                      geo + " and policy_category in ('Driveway','No Parking Anytime','Curb Ramp','Crosswalk','Bikeshare Parking')")
    for r in conflicts:
        fixed[r.get('street_cnn')].append(path(r))
    return areas, fixed


def restrict_visitors(zone, area, areas):
    # A permit exemption can coexist with general parking 24/7. A visitor
    # still needs explicit general coverage AND must avoid the posted hours.
    # Keep blocking ambiguous or unmatched exemptions.
    points = zone['line']
    center = [(a+b)/2 for a, b in zip(points[0], points[-1])]
    matches = {(tuple(rule), limit) for line, rule, limit in areas[area]
               if math.hypot(*nearest(center, line)) < 3.5}
    if len(matches) == 1:
        spec, limit = matches.pop()
        zone['rules'] = [r for r in zone['rules'] if r[0] != 'resident'] + [list(spec)]
        zone['permit'] = [area, limit]


def build():
    roads, sweeps, curbs, others, meters, permits, closures, parks, buildings = fetch()
    streets = {r['cnn']: path(r, 'line') for r in roads}
    best, entry = distances(roads, streets)
    basemap = [[name(r.get('streetname')), streets[r['cnn']], r['cnn']] for r in roads]
    rpp, fixed = curb_checks()
    block_sweeps = defaultdict(list)
    dow = ['Sun', 'Mon', 'Tues', 'Wed', 'Thu', 'Fri', 'Sat']
    for r in sweeps:
        if r['weekday'] in dow:
            weeks = ''.join(str(k) for k in range(1, 6) if r['week'+str(k)] == '1')
            block_sweeps[r['cnn'], r.get('blockside')].append(
                ['sweep', str(dow.index(r['weekday'])), int(r['fromhour'])*60, int(r['tohour'])*60, weeks])
    posts = defaultdict(list)
    for m in meters:
        posts[m.get('street_seg_ctrln_id')].append(project(m['shape']['coordinates']))
    rules = defaultdict(list)
    candidates = {}
    exemptions = defaultdict(set)
    for r in curbs + others:
        spec = rule(r)
        zid = r['curb_zone_id']
        rules[zid].append(spec)
        if spec[0] == 'resident':
            exemptions[zid].add(r.get('policy_sub_category', '').removeprefix('Residential Permit '))
        if spec[0] == 'free' and int(r.get('num_spaces', 0)) > 0:
            candidates[zid] = r
    faces = {}
    for zid, r in sorted(candidates.items()):
        cnn = r.get('street_cnn')
        if cnn not in streets:
            continue
        points = path(r)
        if any(math.hypot(*p) > 1100 for p in points):
            continue
        side = side_of_street(points, streets[cnn])
        if not side or any(math.hypot(*nearest(p, points)) < 3.5 for p in posts[cnn]):
            continue
        # Some block-length records duplicate smaller curb zones, spanning
        # actual driveways and crosswalks. Keep only the detailed inventory.
        if any(math.dist(line[0], line[-1]) > 1.5 and
               all(math.hypot(*nearest(p, points)) < 0.6 for p in (line[0], line[-1]))
               for line in fixed[cnn]):
            continue
        title, a, b = map(name, [r.get('street_name'), r.get('cross_street_start_name'), r.get('cross_street_end_name')])
        if not all([title, a, b]):
            continue
        if not block_sweeps[cnn, side] and not any(r[0] == 'clean' for r in rules[zid]):
            continue
        face = faces.setdefault((cnn, side), dict(id=cnn, street=title, a=a, b=b, side=side,
                                                  sweeps=block_sweeps[cnn, side], zones=[]))
        zone = dict(line=points, spaces=int(r['num_spaces']), rules=sorted(rules[zid]),
                    **access(points, streets[cnn], best, entry, cnn == '11836000'))
        if len(exemptions[zid]) == 1:
            restrict_visitors(zone, next(iter(exemptions[zid])), rpp)
        kind = layout(cnn, side, streets[cnn], points)
        if kind:
            width = 9 if kind == 'perpendicular' else 12
            count = math.floor(float(r['length_ft']) / width)
            zone.update(layout=kind, estimate=max(zone['spaces'], min(count, 2*zone['spaces'])))
        face['zones'].append(zone)
    ids = {f['id'] for f in faces.values()}
    alerts = [['permit', r['cnn'], r.get('permit_start_date','0000')[:10], r.get('permit_end_date','9999')[:10]] for r in permits if r.get('cnn') in ids]
    alerts += [['closure', r['cnn'], r.get('start_dt','0000'), r.get('end_dt','9999')] for r in closures if r.get('cnn') in ids]
    snapshot = dict(center=CENTER, scale=SCALE, asOf=curbs[0]['data_as_of'][:10], checked=TODAY,
                    faces=list(faces.values()), alerts=alerts)
    if len(faces) < 300 or not block_sweeps['874000', 'South'] or len(roads) < 800:
        raise ValueError('Unexpected source coverage')
    for filename, data in [('parking', snapshot), ('streets', dict(roads=basemap, parks=list(polygons(parks)))),
                           ('buildings', list(polygons(buildings)))]:
        out = Path('data', filename+'.json')
        out.write_text(json.dumps(data, separators=(',', ':'))+'\n')
        print(out, out.stat().st_size)


if __name__ == '__main__':
    build()
