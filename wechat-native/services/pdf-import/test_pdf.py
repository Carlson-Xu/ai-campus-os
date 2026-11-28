import base64
import io
import json
from pathlib import Path
import subprocess
import threading
import unittest
from wsgiref.simple_server import make_server
from extract import extract, run, candidate
from sample import make_pdf, sample, text
from server import app


class PdfTests(unittest.TestCase):
    def test_original_fixture(self):
        data=Path(__file__).with_name('demo-timetable.pdf').read_bytes()
        self.assertEqual(data,sample())
        r=extract(data)
        self.assertEqual([(c['page'],c['name'],c['parity']) for c in r['candidates']],[(1,'Data Design','all'),(2,'Studio','even'),(2,'Reading','odd')])
        self.assertEqual(r['candidates'][0]['location'],'A101')

    def test_chinese_periods(self):
        c=candidate('周二 第3-4节 | 数据科学 | 第2-16周 双周 | 地点: 教学楼 | 教师: 陈老师',2)
        self.assertEqual((c['name'],c['periodStart'],c['periodEnd'],c['end'],c['to'],c['teacher']),('数据科学',3,4,'','16','陈老师'))
        self.assertEqual(candidate('周二 8:00-9:30 | 数据科学 | 第1,3,5周',1)['from'],'')

    def test_no_text(self):
        # Actual embedded all-white 1x1 inline image, no text operators.
        scan=make_pdf(['q 100 0 0 100 50 50 cm BI /W 1 /H 1 /CS /G /BPC 8 /F /ASCIIHexDecode ID FF> EI Q'])
        self.assertIn('OCR',run(scan,'courses')['error'])
        self.assertIn('error',run(b'not a PDF','courses'))

    def test_excerpt_limit(self):
        data=make_pdf([text(20,700,'Page notes')]*9)
        r=extract(data,'excerpts');self.assertEqual(len(r['excerpts']),8);self.assertEqual(r['excerpts'][-1]['page'],8);self.assertTrue(r['truncated']);self.assertIn('8',run(data,'courses')['error'])
        r=extract(make_pdf([text(5,700,'x'*12001)]),'excerpts');self.assertEqual(len(r['excerpts'][0]['text']),12000);self.assertTrue(r['truncated'])

    def test_request_guard(self):
        status=[];body=json.dumps({'pdf':base64.b64encode(sample()).decode()}).encode();env=dict(REQUEST_METHOD='POST',PATH_INFO='/courses',CONTENT_LENGTH=str(len(body)),**{'wsgi.input':io.BytesIO(body)})
        app(env,lambda s,h:status.append(s));self.assertTrue(status[-1].startswith('403'))
        env.update(HTTP_X_WX_OPENID='demo',CONTENT_LENGTH='888888');app(env,lambda s,h:status.append(s));self.assertTrue(status[-1].startswith('413'))

    def test_page_to_actual_schedule(self):
        with make_server('127.0.0.1',0,app) as server:
            worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
            try:
                subprocess.run(['node',str(Path(__file__).with_name('demo-e2e.cjs')),f'http://127.0.0.1:{server.server_port}'],check=True,timeout=30)
            finally:
                server.shutdown();worker.join()

if __name__=='__main__':unittest.main(verbosity=2)
