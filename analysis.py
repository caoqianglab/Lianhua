"""Lianhua • paired-assay rank, membership and discrimination analysis, stdlib only."""
import csv
import io
import math
import statistics as stats
from bisect import bisect_left, bisect_right
from collections import defaultdict

FIELDS = ('cohort', 'id', 'marker', 'rna', 'protein', 'label')
MAX_ROWS = 75000
MAX_GROUPS = 500
MAX_PAIRS = 12000


def number(value, line):
    if not value:
        return None
    try:
        x = float(value)
        if math.isfinite(x) and '_' not in value:
            return x
    except ValueError:
        pass
    raise ValueError(f'Row {line}: measurements must be finite numbers or blank.')


def read_table(text):
    if not isinstance(text, str) or len(text.encode('utf-8')) > 8_000_000:
        raise ValueError('Use a UTF-8 CSV file of up to 8 MB.')
    reader = csv.reader(io.StringIO(text.lstrip('\ufeff'), newline=''), strict=True)
    groups, labels, keys = defaultdict(list), {}, set()
    try:
        header = [x.strip().lower() for x in next(reader, [])]
        if sorted(header) != sorted(FIELDS):
            raise ValueError('Expected exactly these headings: ' + ', '.join(FIELDS))
        for raw in reader:
            line = reader.line_num
            if not raw:
                continue
            if len(raw) != len(header):
                raise ValueError(f'Row {line}: expected six fields.')
            row = dict(zip(header, [v.strip() for v in raw]))
            cohort, sid, marker = (row[x] for x in FIELDS[:3])
            if any(not s or len(s) > 100 or any(ord(c) < 32 or c in "\u202e\u202d" for c in s)
                   for s in (cohort, sid, marker)):
                raise ValueError(f'Row {line}: enter a cohort, ID and marker of 1–100 printable characters.')
            key = cohort, marker, sid
            if key in keys:
                raise ValueError(f'Row {line}: duplicate patient within cohort and marker.')
            keys.add(key)
            label = row['label']
            if label not in ('0', '1', ''):
                raise ValueError(f'Row {line}: pathology label must be 0, 1 or blank.')
            label = int(label) if label else None
            if label is not None and labels.setdefault((cohort, sid), label) != label:
                raise ValueError(f'Row {line}: conflicting labels for this patient. Use one endpoint per cohort.')
            a, b = [number(row[x], line) for x in ('rna', 'protein')]
            groups[cohort, marker].append((sid, a, b, label))
            if len(keys) > MAX_ROWS or len(groups) > MAX_GROUPS:
                raise ValueError('Limit each analysis to 75,000 rows and 500 marker groups.')
    except csv.Error as exc:
        raise ValueError(f'Invalid CSV structure near line {reader.line_num}.') from exc
    if not groups:
        raise ValueError('No data rows were found.')
    return groups


def percentiles(values):
    s = sorted(values)
    return [(bisect_left(s, v) + bisect_right(s, v)) / (2 * len(s)) for v in values]


def placements(pos, neg):
    """P(positive > negative) with half credit for a tie, by case and control."""
    a, b = sorted(pos), sorted(neg)
    return ([(bisect_left(b, v) + bisect_right(b, v)) / (2 * len(b)) for v in pos],
            [1 - (bisect_left(a, v) + bisect_right(a, v)) / (2 * len(a)) for v in neg])


def discrimination(points):
    pos, neg = [[r for r in points if r[3] == y] for y in (1, 0)]
    result = dict(positive=len(pos), labeled=len(pos) + len(neg),
                  aucRna=None, aucProtein=None, delta=None, lo=None, hi=None, p=None, q=None)
    if not pos or not neg:
        return result
    a, b = [placements([r[i] for r in pos], [r[i] for r in neg]) for i in (1, 2)]
    result.update(aucRna=stats.fmean(a[0]), aucProtein=stats.fmean(b[0]))
    diff = result['delta'] = result['aucProtein'] - result['aucRna']
    if min(len(pos), len(neg)) < 2:
        return result
    var = sum(stats.variance([u-v for u, v in zip(bj, aj)]) / len(aj) for aj,bj in zip(a,b))
    if var > 1e-24:
        se = math.sqrt(var)
        radius = 1.959963984540054 * se
        result.update(lo=max(-1, diff-radius), hi=min(1, diff+radius),
                      p=math.erfc(abs(diff) / (se * math.sqrt(2))))
    return result


def hypergeom(n, a, b):
    """Overlap distribution for fixed margins, normalized recursively from the mode."""
    low, high = max(0, a + b - n), min(a, b)
    mode = (a + 1) * (b + 1) // (n + 2)
    w = [0.] * (high - low + 1)
    w[mode-low] = 1.
    for j in range(mode, high):
        w[j+1-low] = w[j-low] * ((a-j)*(b-j)) / ((j+1)*(n-a-b+j+1))
    for j in range(mode, low, -1):
        w[j-1-low] = w[j-low] * (j*(n-a-b+j)) / ((a-j+1)*(b-j+1))
    total = math.fsum(w)
    return low, [x/total for x in w]


def stratified(margins, both):
    first, second = [hypergeom(*m) for m in margins]
    offset = first[0] + second[0]
    tail = [0.] * (len(second[1])+1)
    for i in reversed(range(len(second[1]))):
        tail[i] = second[1][i] + tail[i+1]
    return min(1., math.fsum(v * tail[min(len(tail)-1, max(0, both-offset-i))]
                             for i, v in enumerate(first[1])))


def top_counts(x, y, fraction):
    k = max(1, math.ceil(len(x)*fraction - 1e-10))
    a, b = sorted(x)[-k], sorted(y)[-k]
    u = {i for i,v in enumerate(x) if v >= a}
    v = {i for i,z in enumerate(y) if z >= b}
    return k, u, v


def analyze_group(cohort, marker, rows, fraction):
    complete = sorted(r for r in rows if r[1] is not None and r[2] is not None)
    n = len(complete)
    if not 2 <= n <= MAX_PAIRS:
        raise ValueError(f'{cohort} / {marker} needs 2–12,000 complete pairs. Found {n}.')
    a, b = [[r[j] for r in complete] for j in (1, 2)]
    x, y = percentiles(a), percentiles(b)
    rho = stats.correlation(x, y) if len(set(x))>1 and len(set(y))>1 else None
    k, u, v = top_counts(a, b, fraction)
    both = len(u & v)
    retention, expected = both / len(u), len(v) / n
    result = dict(cohort=cohort, marker=marker, total=len(rows), n=n,
                  missingRna=sum(r[1] is None for r in rows), missingProtein=sum(r[2] is None for r in rows),
                  rho=rho, k=k, rnaCount=len(u), proteinCount=len(v), both=both, retention=retention,
                  expected=expected, enrichment=retention/expected, jaccard=both/len(u|v),
                  stratExpected=None, minRetention=None, maxRetention=None, excess=None, identityP=None, identityQ=None,
                  curve=[], points=[], **discrimination(complete))
    if result['labeled']==n and 0<result['positive']<n:
        strata = [{i for i,r in enumerate(complete) if r[3]==g} for g in (0,1)]
        margins = [(len(s), len(s&u), len(s&v)) for s in strata]
        null = math.fsum(r*p/m for m,r,p in margins) / len(u)
        result.update(stratExpected=null, excess=retention-null, identityP=stratified(margins,both),
                      minRetention=sum(max(0,r+p-m) for m,r,p in margins)/len(u),
                      maxRetention=sum(min(r,p) for m,r,p in margins)/len(u))
    for t in range(5, 51, 5):
        _, uu, vv = top_counts(a, b, t/100)
        result['curve'].append(dict(fraction=t/100, retention=len(uu&vv)/len(uu), jaccard=len(uu&vv)/len(uu|vv)))
    for i,(sid,r,p,label) in enumerate(complete):
        side = ('neither','rna','protein','both')[int(i in u)+2*int(i in v)]
        result['points'].append(dict(id=sid, rna=r, protein=p, label=label, x=x[i], y=y[i], side=side))
    return result


def adjust(groups, raw, adj):
    valid = sorted((g for g in groups if g[raw] is not None), key=lambda g:g[raw])
    bound = 1.
    for i in reversed(range(len(valid))):
        bound = valid[i][adj] = min(bound, valid[i][raw]*len(valid)/(i+1))


def analyze(csv, fraction=0.20):
    if type(fraction) not in (float, int) or not .05 <= fraction <= .50:
        raise ValueError('Set a fraction between 5% and 50%.')
    table = read_table(csv)
    groups = [analyze_group(*name, rows, fraction) for name, rows in table.items()]
    adjust(groups, 'p', 'q')
    adjust(groups, 'identityP', 'identityQ')
    return dict(rows=sum(map(len, table.values())), groups=groups)