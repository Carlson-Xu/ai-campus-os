"""Extract evidence from text PDFs. No network, rendering, OCR or model calls."""
import io
import json
import re
import sys
import unicodedata
from pathlib import Path

MAX_BYTES = 64 * 1024
MAX_PAGES = 8
MAX_TEXT = 12000
MAX_ROWS = 80
DAY = re.compile(r'(?:周|星期|礼拜)([一二三四五六日天1-7])|\b(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b', re.I)
CLOCK = re.compile(r'(?<!\d)(\d{1,2}:\d{2})\s*[-~至–—]\s*(\d{1,2}:\d{2})(?!\d)')
WEEKS = re.compile(r'(?:第\s*)?(\d{1,2})(?:\s*[-~至–—]\s*(\d{1,2}))?\s*周|\bweeks?\s*(\d{1,2})(?:\s*[-~–]\s*(\d{1,2}))?', re.I)
PERIOD = re.compile(r'第?\s*(\d{1,2})(?:\s*[-~至–—]\s*(\d{1,2}))?\s*节')
ROOM = re.compile(r'(?:地点|教室|room)\s*[:：]?\s*([^|;；]+?)(?=\s+(?:教师|teacher)\s*[:：]|[|;；]|$)', re.I)
TEACHER = re.compile(r'(?:教师|老师|teacher)\s*[:：]\s*([^|;；]+?)(?=\s+(?:教室|地点|room)\s*[:：]|[|;；]|$)', re.I)
SCAN = '没有读到文字层（可能是扫描件或空白页）。未配置 OCR 或视觉模型，请导出可复制文字的 PDF。'


def candidate(line, page):
    text = unicodedata.normalize('NFKC', line).strip()
    days = list(DAY.finditer(text))
    t, p = CLOCK.search(text), PERIOD.search(text)
    if len(days) != 1 or not (t or p):
        return None
    d = days[0]
    zh, en = d.groups()
    dow = (int(zh) if zh.isdigit() else '一二三四五六日'.index(zh.replace('天','日'))+1) if zh else ['mon','tue','wed','thu','fri','sat','sun'].index(en.lower())+1
    ws = list(WEEKS.finditer(text))
    w = ws[0] if len(ws) == 1 else None
    # Non-contiguous weeks must be completed by hand, never flattened to a range.
    if w and re.search(r'\d\s*[,、，]\s*\d', text):
        w = None
    start_week = (w[1] or w[3]) if w else ''
    end_week = (w[2] or w[4] or start_week) if w else ''
    parity = 'odd' if re.search(r'单周|\bodd\b',text,re.I) else ('even' if re.search(r'双周|\beven\b',text,re.I) else 'all')
    room, teacher = ROOM.search(text), TEACHER.search(text)
    name = text
    for pat in (ROOM, TEACHER, DAY, CLOCK, PERIOD, WEEKS):
        name = pat.sub(' ', name)
    name = re.sub(r'单周|双周|每周|\b(?:odd|even)\b',' ',name,flags=re.I).strip(' |·;,，；-()')
    return dict(page=page, source=line[:360], name=' '.join(name.split())[:100], weekday=dow,
                start=t[1].zfill(5) if t else '', end=t[2].zfill(5) if t else '',
                periodStart=int(p[1]) if p else 0, periodEnd=int(p[2] or p[1]) if p else 0,
                **{'from':start_week,'to':end_week,'parity':parity},
                location=room[1].strip()[:100] if room else '', teacher=teacher[1].strip()[:100] if teacher else '')


def grid_rows(page):
    # Only a ruled weekly grid with explicit day headers and time/period rows.
    for table in page.extract_tables():
        columns = {}
        for row in table:
            cells = [' '.join((c or '').split()) for c in row]
            heads = {i:c for i,c in enumerate(cells) if DAY.fullmatch(c)}
            if len(heads) >= 2:
                columns = heads
                continue
            slot = next((c for i,c in enumerate(cells) if i not in columns and (CLOCK.fullmatch(c) or PERIOD.fullmatch(c))), None)
            if columns and slot:
                for i,d in columns.items():
                    if i<len(cells) and cells[i]:
                        yield f'{d} | {slot} | {cells[i]}'


def extract(data, mode='courses'):
    import pdfplumber
    if len(data)>MAX_BYTES or not data.startswith(b'%PDF-'):
        raise ValueError('请选择不超过 64 KiB 的真实 PDF 文件。')
    if mode not in ('courses','excerpts'):
        raise ValueError('未知模式。')
    out, excerpts, scan, remaining, skipped = [], [], [], MAX_TEXT, 0
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        pages = len(pdf.pages)
        if pdf.doc.encryption:
            raise ValueError('不支持加密 PDF，请先自行导出未加密副本。')
        if mode=='courses' and pages>MAX_PAGES:
            raise ValueError('课表最多 8 页，请先拆分文件。')
        truncated = pages>MAX_PAGES
        for number, page in enumerate(pdf.pages[:MAX_PAGES],1):
            text = (page.extract_text() or '').strip()
            if not text:
                scan.append(number)
                continue
            if len(text)>remaining:
                truncated = True
            if mode=='courses' and truncated:
                raise ValueError('课表文字过多，请拆分文件。')
            excerpt = text[:remaining]
            remaining -= len(excerpt)
            if excerpt:
                excerpts.append(dict(page=number,text=excerpt))
            if mode=='courses':
                grid = list(grid_rows(page))
                for line in grid or text.splitlines():
                    c = candidate(line,number)
                    if c:
                        out.append(c)
                    else:
                        skipped += 1
                    if len(out)>MAX_ROWS:
                        raise ValueError('候选超过 80 条，请拆分文件。')
            page.close()
    if not excerpts:
        raise ValueError(SCAN)
    info = dict(pages=pages, truncated=truncated, scanPages=scan)
    if mode=='excerpts':
        return dict(**info, excerpts=excerpts)
    return dict(**info, candidates=out, skipped=skipped)


def run(data, mode):
    try:
        return extract(data, mode)
    except ValueError as e:
        # Only return our fixed messages, never a dependency's document data.
        if e.__traceback__.tb_next and e.__traceback__.tb_next.tb_next is None:
            return {'error':str(e)}
    except Exception:
        pass
    return {'error':'PDF 无法读取：可能已加密、损坏或编码不受支持。'}


if __name__=='__main__':
    # Production Linux worker applies resource limits before importing pdfplumber.
    if sys.platform.startswith('linux'):
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (384<<20,384<<20))
        resource.setrlimit(resource.RLIMIT_CPU, (8,8))
    mode = sys.argv[1] if len(sys.argv)>1 else 'courses'
    if len(sys.argv)>2:
        with Path(sys.argv[2]).open('rb') as f:
            data = f.read(MAX_BYTES+1)
    else:
        data = sys.stdin.buffer.read(MAX_BYTES+1)
    result = run(data, mode)
    sys.stdout.buffer.write(json.dumps(result,ensure_ascii=False).encode('utf8'))
    sys.exit(int('error' in result))
