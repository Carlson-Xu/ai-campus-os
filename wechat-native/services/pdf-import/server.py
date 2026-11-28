"""Private CloudBase container. Never expose this endpoint via public ingress."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
from extract import MAX_BYTES

MAX_BODY = 90000
SLOT = threading.BoundedSemaphore(1)


def app(env, start):
    def reply(status, obj):
        data = json.dumps(obj, ensure_ascii=False).encode('utf8')
        start(status, [('Content-Type','application/json; charset=utf-8'), ('Cache-Control','no-store'), ('Content-Length',str(len(data)))])
        return [data]
    path = env.get('PATH_INFO','')
    if path not in ('/courses','/excerpts') or env.get('REQUEST_METHOD')!='POST':
        return reply('404 Not Found', {'error':'接口不存在。'})
    # Trusted only behind private WeChat ingress that strips client-supplied identity.
    if not env.get('HTTP_X_WX_OPENID'):
        return reply('403 Forbidden', {'error':'请从已登录的小程序发起。'})
    if not SLOT.acquire(blocking=False):
        return reply('429 Too Many Requests', {'error':'服务繁忙，请稍后重试。'})
    try:
        n = int(env.get('CONTENT_LENGTH') or 0)
        if not 1<=n<=MAX_BODY:
            return reply('413 Payload Too Large', {'error':'请拆分至 64 KiB 以内。'})
        payload = json.loads(env['wsgi.input'].read(n))
        data = base64.b64decode(payload['pdf'],validate=True)
        if len(data)>MAX_BYTES or not data.startswith(b'%PDF-'):
            return reply('400 Bad Request', {'error':'仅支持 64 KiB 以内的 PDF。'})
        result = subprocess.run([sys.executable,'-I',str(Path(__file__).with_name('extract.py')),path[1:]], input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,timeout=12)
        if not result.stdout:
            return reply('422 Unprocessable Entity', {'error':'文件解析超限，请拆分后重试。'})
        obj = json.loads(result.stdout)
        return reply('422 Unprocessable Entity' if 'error' in obj else '200 OK', obj)
    except subprocess.TimeoutExpired:
        return reply('422 Unprocessable Entity', {'error':'解析超时，请拆分文件。'})
    except (KeyError,ValueError,TypeError,UnicodeError):
        return reply('400 Bad Request', {'error':'请求格式无效。'})
    finally:
        SLOT.release()


if __name__=='__main__':
    from waitress import serve
    serve(app,host=os.environ.get('HOST','127.0.0.1'), port=int(os.environ.get('PORT','8080')),threads=2,max_request_body_size=MAX_BODY,inbuf_overflow=MAX_BODY+1,connection_limit=12,channel_timeout=20)
