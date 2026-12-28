"""Offline exercises for the Viking queue. No network or live state changes."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from types import SimpleNamespace
from email.utils import formatdate
import json
import runpy
import gzip

with TemporaryDirectory() as temp, patch.object(Path,'home',return_value=Path(temp)):
    home=Path(temp)/'homepage-dev/maxgain-catalog-review'
    home.mkdir(parents=True)
    url='https://www.viking.com.tw/en/category/Inductor-WL.html?page=2'
    (home/'queue.json').write_text(json.dumps([url]))
    (home/'sources.json').write_text('{}')
    mod=runpy.run_path(str(Path(__file__).with_name('catalog-watch.py')))
    run=mod['collect_viking']
    clock=[1700000000]
    run.__globals__['time']=SimpleNamespace(time=lambda: clock[0])
    state=home/'viking-rate.json'
    cursor=home/'cursor'
    def attempt(status,raw=b'',delay=''):
        run.__globals__['viking_request']=lambda target:(status,raw,delay)
        run()
        return json.loads(state.read_text())['next']-clock[0]
    assert attempt(429,delay='4500')==4500
    run.__globals__['viking_request']=lambda *_:1/0
    run()
    assert not cursor.exists()
    clock[0]+=4500
    assert attempt(429)==7200
    clock[0]+=7200
    assert attempt(503,delay=formatdate(clock[0]+8000,usegmt=True))>=8000
    clock[0]+=8001
    assert attempt(200,b'class="current">03</a> href="/en/product/')>0
    assert not cursor.exists()
    clock[0]=json.loads(state.read_text())['next']
    valid=b'class="current">02</a> href="/en/product/WL.html"'
    assert attempt(200,valid)==65
    assert cursor.read_text()=='1' and gzip.open(home/'pending/viking/0.gz').read()==valid
    assert json.loads(state.read_text())['failures']==0
    print('Viking retry, delay, page validation and recovery passed')
