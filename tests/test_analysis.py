import itertools
import math
from pathlib import Path
import unittest
from analysis import analyze, hypergeom, adjust, stratified

HEAD = 'cohort,id,marker,rna,protein,label\n'
CSV = HEAD+'C,01,M,0,2,0\nC,02,M,1,3,0\nC,03,M,2,4,1\nC,04,M,3,1,1\n'


class AnalysisTests(unittest.TestCase):
    def test_truth(self):
        g = analyze(CSV,.5)['groups'][0]
        self.assertEqual([g[k] for k in ('n','both','aucRna','aucProtein','delta','retention','stratExpected','identityP')],[4,1,1,.5,-.5,.5,.5,1])
        self.assertEqual(g['minRetention'],.5)
        self.assertEqual(g['maxRetention'],.5)
        self.assertEqual(g['points'][0]['id'],'01')
        self.assertEqual(g['points'][0]['x'],.125)

    def test_exact_distribution(self):
        for n in range(1,10):
            for a,b in itertools.product(range(n+1),repeat=2):
                lo, probs=hypergeom(n,a,b)
                for i,p in enumerate(probs,lo):
                    self.assertAlmostEqual(p,math.comb(a,i)*math.comb(n-a,b-i)/math.comb(n,b),14)
        margins=[(5,2,3),(6,4,2)]
        counts=[len(set(range(2))&set(s))+len(set(range(4))&set(t))
                for s in itertools.combinations(range(5),3) for t in itertools.combinations(range(6),2)]
        for i in range(6):
            self.assertAlmostEqual(stratified(margins,i),sum(c>=i for c in counts)/len(counts))

    def test_bh(self):
        groups=[dict(p=p) for p in (.09,.006,.05,.025,None)]
        adjust(groups,'p','q')
        for g,q in zip(groups,[.09,.024,.05*4/3,.05]):
            self.assertAlmostEqual(g['q'],q)
        self.assertNotIn('q',groups[-1])

    def test_boundary_and_missing(self):
        g=analyze(CSV.replace('M,2,4','M,3,4')+'C,05,M,,,1\nC,06,M,0,,0\n')['groups'][0]
        self.assertEqual((g['k'],g['rnaCount'],g['n'],g['total'],g['missingRna'],g['missingProtein']),(1,2,4,6,1,2))
        self.assertEqual(g['retention'],.5)
        self.assertEqual(g['points'][0]['rna'],0)
        self.assertEqual(g['points'][2]['x'],g['points'][3]['x'])

    def test_permutation_and_bom(self):
        text='\ufeff'+HEAD+'\n'.join(reversed(CSV.splitlines()[1:]))
        self.assertEqual(analyze(CSV),analyze(text))

    def test_incomplete_label(self):
        g=analyze(CSV.replace('M,3,1,1','M,3,1,'))['groups'][0]
        self.assertIsNone(g['stratExpected'])
        self.assertIsNone(g['p'])
        self.assertEqual(g['labeled'],3)
        g=analyze(CSV.replace(',1\n',',0\n'))['groups'][0]
        self.assertIsNone(g['aucRna'])

    def test_constant(self):
        g=analyze(HEAD+'A,1,M,1,1,0\nA,2,M,1,1,1')['groups'][0]
        self.assertIsNone(g['rho'])
        self.assertEqual(g['aucRna'],.5)
        self.assertEqual(g['identityP'],1)

    def test_invalid(self):
        for text in [CSV+'C,01,M,1,2,1', CSV+'C,01,M2,1,2,1', CSV+'C,07,M,-inf,2,1',
                     CSV+'C,07,M,NaN,2,1', CSV+'C,07,M,0,2,positive', CSV+'C,07,M,"abc',
                     CSV+'C,07,M,1,2', CSV.replace('marker','id'),HEAD,'',HEAD+'A,1,M,1,1,0']:
            with self.assertRaises(ValueError):
                analyze(text)
        for f in [.001, .501, float('nan'), True,'0.2']:
            with self.assertRaises(ValueError):
                analyze(CSV,f)

    def test_example(self):
        data=analyze(Path('web/example.csv').read_text())
        self.assertEqual(data['rows'],648)
        self.assertEqual(len(data['groups']),6)
        for g in data['groups']:
            self.assertGreaterEqual(g['identityQ'],g['identityP'])
            self.assertEqual(g['curve'][3]['retention'],g['retention'])
            self.assertLessEqual(g['minRetention'],g['retention'])
            self.assertGreaterEqual(g['maxRetention'],g['retention'])

if __name__=='__main__':
    unittest.main()