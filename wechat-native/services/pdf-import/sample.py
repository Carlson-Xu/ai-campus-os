"""Generate an original, deterministic PDF (standard Helvetica, no bundled fonts)."""
from pathlib import Path
import zlib


def make_pdf(streams):
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>',
            ('<< /Type /Pages /Count %d /Kids [%s] >>' % (len(streams),' '.join(f'{4+i*2} 0 R' for i in range(len(streams))))).encode(),
            b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    for n,s in enumerate(streams):
        objs.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {5+n*2} 0 R >>'.encode())
        s=zlib.compress(s.encode('ascii'))
        objs.append(f'<< /Length {len(s)} /Filter /FlateDecode >>\nstream\n'.encode()+s+b'\nendstream')
    doc=bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'); offsets=[]
    for i,obj in enumerate(objs,1):
        offsets.append(len(doc)); doc.extend(f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n')
    xref=len(doc);doc.extend(f'xref\n0 {len(objs)+1}\n0000000000 65535 f \n'.encode())
    for off in offsets: doc.extend(f'{off:010} 00000 n \n'.encode())
    doc.extend(f'trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode());return bytes(doc)


def text(x,y,s,size=12):
    return f'BT /F1 {size} Tf {x} {y} Td ({s}) Tj ET\n'


def sample():
    # Page 1 is a list; page 2 is a bordered timetable with day headers.
    a=text(48,732,'Demo timetable - course list',20)+text(48,680,'Mon 08:00-09:40 | Data Design | Weeks 1-16 | Room: A101')
    b=text(48,732,'Demo timetable - weekly grid',20)
    for x in (40,155,365,572): b+=f'{x} 600 m {x} 690 l S\n'
    for y in (600,645,690): b+=f'40 {y} m 572 {y} l S\n'
    b+=text(48,665,'Time')+text(165,665,'Wed')+text(375,665,'Fri')+text(48,620,'10:00-11:30')+text(165,620,'Studio | Weeks 2-14 even')+text(375,620,'Reading | Weeks 1-15 odd')
    return make_pdf([a,b])

if __name__=='__main__':
    Path(__file__).with_name('demo-timetable.pdf').write_bytes(sample())
