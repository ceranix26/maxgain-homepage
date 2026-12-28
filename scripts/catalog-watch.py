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
from urllib.parse import urlparse, parse_qs
from email.utils import parsedate_to_datetime
import tempfile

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

# All Viking traffic (including the weekly comparison) shares one rate limit.
def atomic_text(path, value):
    temp = path.with_name(path.name + '.tmp')
    temp.write_text(value)
    temp.replace(path)

def retry_after(value, now):
    if not value:
        return 0
    if value.isdigit():
        return int(value)
    try:
        return max(0, int(parsedate_to_datetime(value).timestamp()-now)+1)
    except (TypeError, ValueError, OverflowError):
        return 0

def viking_request(url):
    if urlparse(url).hostname != 'www.viking.com.tw' or not url.startswith('https://'):
        raise ValueError('invalid Viking URL')
    with tempfile.TemporaryDirectory(dir=HOME) as folder:
        headers = Path(folder)/'headers'
        response = subprocess.run(['curl','--proto','=https','--proto-redir','=https',
            '--max-time','55','--max-filesize','16000000','--compressed','-fsSL',
            '-D',str(headers),url],capture_output=True)
        http = headers.read_text(encoding='latin-1') if headers.exists() else ''
        codes = re.findall(r'^HTTP/\S+ (\d+)',http,re.M)
        delays = re.findall(r'^retry-after:[ \t]*([^\r\n]+)',http,re.I|re.M)
        status = int(codes[-1]) if codes else 0
        if response.returncode or not 200<=status<300:
            return status, b'', delays[-1].strip() if delays else ''
        return status, response.stdout, ''

def collect_viking():
    queue=json.loads((HOME/'queue.json').read_text())
    cursor=HOME/'cursor'
    state=HOME/'viking-rate.json'
    rate=json.loads(state.read_text()) if state.exists() else {}
    pending=HOME/'viking-checks'
    if time.time()<rate.get('next',0):
        print('Viking paused until',dt.datetime.fromtimestamp(rate['next']))
        return
    for step in range(12):
        i=int(cursor.read_text()) if cursor.exists() else 0
        check=next(iter(sorted(pending.glob('*.check'))),None) if step==0 or i>=len(queue) else None
        if not check and i>=len(queue):return
        key=check.name[:-6] if check else None
        url=SOURCES[key][1] if check else queue[i]
        remaining=rate.get('next',0)-time.time()
        if remaining>0:time.sleep(remaining)
        status,raw,delay=viking_request(url)
        try:
            if not raw:raise ValueError('empty response')
            if check:
                data=extract(raw)
                baseline=HOME/'baseline'/(key+'.gz')
                if not baseline.exists() or gzip.open(baseline).read()!=data:
                    capture(HOME/'pending'/'changes'/(key+'.gz'),data)
                check.unlink()
            else:
                page=int(parse_qs(urlparse(url).query)['page'][0])
                numbers={int(n) for n in re.findall(rb'class="current">([0-9]+)',raw)}
                if numbers!={page} or b'href="/en/product/' not in raw:
                    raise ValueError('Unexpected Viking page')
                capture(HOME/'pending'/'viking'/f'{i}.gz',raw)
                atomic_text(cursor,str(i+1))
        except (KeyError,ValueError,IndexError) as err:
            failures=rate.get('failures',0)+1
            now=time.time()
            base=3600 if status in (403,429) else 300
            wait=max(retry_after(delay,now),min(21600,base*2**min(failures-1,7)))
            rate=dict(next=now+wait,failures=failures,status=status,url=url,error=str(err))
            atomic_text(state,json.dumps(rate))
            print('Viking retry scheduled',status,'in',wait,'seconds at',i,flush=True)
            return
        rate=dict(next=time.time()+65,failures=0,status=status,url=url)
        atomic_text(state,json.dumps(rate))
        print('Viking checked',key or i,flush=True)


def main():
    mode=sys.argv[1] if len(sys.argv)>1 else 'weekly'
    now=dt.datetime.now()
    errors=[]; changes=[]; count=0
    if mode=='viking':
        collect_viking()
        return
    for key,(code,url,form,cycle) in SOURCES.items():
        if code=='vk' and mode=='weekly':
            folder=HOME/'viking-checks'
            folder.mkdir(exist_ok=True)
            (folder/(key+'.check')).touch()
            continue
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
