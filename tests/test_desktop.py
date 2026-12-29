from http.server import ThreadingHTTPServer
from http.client import HTTPConnection
import threading, io, json, unittest
from unittest.mock import patch
from lianhua import Handler, NoRedirect

ARGS=dict(provider='deepseek',key='dummy-test',model='model',question='Describe.',summary={'n':14})

class DesktopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        cls.port=cls.srv.server_port
        cls.host='127.0.0.1:'+str(cls.port)
        cls.t=threading.Thread(target=cls.srv.serve_forever,daemon=True)
        cls.t.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.t.join()
        cls.srv.server_close()

    def request(self, path, payload=None, **headers):
        c=HTTPConnection('127.0.0.1',self.port,timeout=10)
        h={'Content-Type':'application/json','X-Lianhua':'1',**headers}
        c.request('GET' if payload is None else 'POST',path,json.dumps(payload) if payload is not None else None,h)
        r=c.getresponse()
        data=r.read()
        c.close()
        return r.status,data

    def test_origin(self):
        for header in [{'Host':'other.test'}, {'Origin':'https://example.org'},
                       {'X-Lianhua':'0'}, {'Sec-Fetch-Site':'cross-site'}, {'Content-Type':'text/plain'}]:
            self.assertEqual(self.request('/analyze',{},**header)[0],403)

    def test_whitelist(self):
        for path in ['/analysis.py','/../lianhua.py','/tests/test_analysis.py','/..%2Fanalysis.py','/unavailable.png']:
            self.assertEqual(self.request(path)[0],404)

    def test_local_import(self):
        code,src=self.request('/example.csv')
        self.assertEqual(code,200)
        code,data=self.request('/analyze',{'csv':src.decode(),'fraction':.25},Origin='http://'+self.host)
        self.assertEqual(code,200)
        self.assertEqual(json.loads(data)['rows'],648)
        for p in [{'csv':'bad'}, {'fraction':True}, [], {'csv':chr(55296)}]:
            self.assertEqual(self.request('/analyze',p)[0],400)

    def test_assistant_filters(self):
        with patch('lianhua.urllib.request.build_opener') as opener:
            for changes in [dict(provider='other'),dict(summary={'id':'private'}),dict(summary={'points':[]}),
                            dict(summary={'marker':['Q']}),dict(summary={'cohort':'X'}),dict(model='../name')]:
                status,body=self.request('/assistant',{**ARGS,**changes})
                self.assertEqual(status,400)
                self.assertNotIn(b'dummy-test',body)
            opener.assert_not_called()

    def test_three_provider_protocols(self):
        for provider,host in [('openai','api.openai.com'),('gemini','generativelanguage.googleapis.com'),
                              ('deepseek','api.deepseek.com')]:
            with patch('lianhua.urllib.request.build_opener') as opener:
                response={'candidates':[{'content':{'parts':[{'text':'ok'}]}}]} if provider=='gemini' else {'choices':[{'message':{'content':'ok'}}]}
                opener.return_value.open.return_value=io.BytesIO(json.dumps(response).encode())
                status,payload=self.request('/assistant',{**ARGS,'provider':provider})
                self.assertEqual((status,json.loads(payload)),(200,{'answer':'ok'}))
                request=opener.return_value.open.call_args.args[0]
                self.assertEqual(request.host,host)
                self.assertNotIn(b'dummy-test',request.data)
                self.assertNotIn('dummy-test',request.full_url)
                self.assertIsInstance(opener.call_args.args[0],NoRedirect)

    def test_provider_error_redaction(self):
        with patch('lianhua.urllib.request.build_opener') as opener:
            opener.return_value.open.side_effect=ValueError('key-not-for-display')
            status,payload=self.request('/assistant',ARGS)
            self.assertEqual(status,400)
            self.assertNotIn(b'key-not-for-display',payload)
