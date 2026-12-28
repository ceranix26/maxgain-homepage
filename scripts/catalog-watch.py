"""Read public manufacturer catalogs into a review queue. Never edit the checkout or ERP."""
import datetime as dt
import gzip
import html
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urlparse

HOME = Path.home() / 'homepage-dev' / 'maxgain-catalog-review'
HOME.mkdir(exist_ok=True, mode=0o700)
SOURCES = json.loads((HOME / 'sources.json').read_text())
ALLOWED = {'www.mentech-magnetic.com','www.johansontechnology.com','www.johansondielectrics.com',
           'www.viking.com.tw','products.sumida.com','prewell.com','www.crystal-optech.com',
           'itf.co.kr','www.sanlandtech.com','www.schott.com'}

def download(url, form=''):
    if urlparse(url).hostname not in ALLOWED:
        raise ValueError('unexpected source')
    cmd = ['curl','--proto','=https','--proto-redir','=https','--max-time','55',
           '--max-filesize','16000000','--compressed','-fsSL',url]
    if form:
        cmd.extend(['-H','X-Requested-With: XMLHttpRequest','-e',url,'-d',form])
    time.sleep(1)
    return subprocess.check_output(cmd)

def extract(raw):
    s = raw.decode('utf-8',errors='replace')
    if s.lstrip().startswith('{'):
        s=json.loads(s)['data']['html']
    if '<loc>' in s:
        values=sorted(set(re.findall(r'<loc>(.*?)</loc>',s)))
    else:
        s=re.sub(r'<!--.*?-->|<(script|style)\b.*?</\1>','',s,flags=re.S|re.I)
        vals=re.findall(r'<tr\b.*?</tr>|<a class="pa-textbox".*?</a>|<h[123]\b.*?</h[123]>|<div class="t1 f_24 sym">.*?</div>|<div class="th2">.*?</div>',s,re.S|re.I)
        if not vals:vals=[s]
        values=[' '.join(html.unescape(re.sub('<[^>]*>',' ',x)).split()) for x in vals]
    data='\n'.join(v for v in values if v).encode()
    if len(data)<5 or '系统发生错误' in s or 'Just a moment...' in s:
        raise ValueError('unexpected response')
    return data

def capture(path, data):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.with_suffix('.tmp').write_bytes(gzip.compress(data))
    path.with_suffix('.tmp').replace(path)

def main():
    mode=sys.argv[1] if len(sys.argv)>1 else 'weekly'
    now=dt.datetime.now()
    errors=[]; changes=[]; count=0
    if mode=='viking':
        queue=json.loads((HOME/'queue.json').read_text())
        cursor=HOME/'cursor'
        start=int(cursor.read_text()) if cursor.exists() else 0
        for i in range(start,min(len(queue),start+300)):
            url=queue[i]
            raw=download(url)
            if b'/en/product/' not in raw:raise ValueError('No Viking product links')
            capture(HOME/'pending'/'viking'/f'{i}.gz',raw)
            cursor.write_text(str(i+1))
        return
    for key,(code,url,form,cycle) in SOURCES.items():
        if cycle=='month' and mode=='weekly' and now.day>7:continue
        if mode=='probe' and key not in ('pw18','raw0','sch1'):continue
        try:
            baseline=HOME/'baseline'/(key+'.gz')
            if mode=='seed':
                p=Path(sys.argv[2])/key
                if key.startswith('raw'):p=p.parent.parent/key
                raw=(gzip.open(p).read() if key.endswith('.gz') else p.read_bytes()) if p.exists() else download(url,form)
                capture(baseline,extract(raw))
            else:
                data=extract(download(url,form))
                old=gzip.open(baseline).read() if baseline.exists() else b''
                if old!=data:
                    capture(HOME/'pending'/'changes'/(key+'.gz'),data)
                    before,after=set(old.splitlines()),set(data.splitlines())
                    changes.append([code,key,url,len(after-before),len(before-after)])
            count+=1
        except (ValueError,OSError,KeyError,subprocess.SubprocessError) as exc:
            errors.append([code,key,str(exc)[:120]])
    report={'at':now.isoformat(),'checked':count,'review':changes,'errors':errors}
    (HOME/(mode+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(count,'checked,',len(changes),'changed,',len(errors),'unavailable',errors[:2])
    if errors:sys.exit(1)
if __name__=='__main__':main()
