# 나니키루를 5344-lang.github.io/nanikiru/ 용으로 바꿔 저장소에 넣는다
import os,shutil
N='/home/claude/nanikiru';O='/home/claude/5344-lang.github.io/nanikiru';os.makedirs(O,exist_ok=True)
s=open(N+'/dist/index.html').read()
D='14장 중에 버릴 패를 고르면 몇 등인지, 혼천부터 노텐까지 등급과 이유를 알려줘요. 매일 한 문제씩 나와요.'
U='https://5344-lang.github.io/nanikiru/'
m=f'''<link rel="canonical" href="{U}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="뭘 버려야 할지 모름">
<meta property="og:description" content="{D}">
<meta property="og:url" content="{U}">
<meta property="og:image" content="{U}og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon"'''
assert s.count('<link rel="icon"')==1
s=s.replace('<link rel="icon"',m)
i=s.index('<meta name="claude:search"');s=s[:i]+s[s.index('\n',i)+1:]
f='</main>\n<script>';assert s.count(f)==1
s=s.replace(f,'<footer><a href="/">김마작 첫 화면</a><a href="/mahjong/about.html">소개</a><a href="/mahjong/privacy.html">개인정보처리방침</a><a href="https://mahjongboard.tistory.com">마작보드 블로그</a></footer>\n'+f)
s=s.replace('<small>🀄 김마작 🀄</small>','<small><a href="/">🀄 김마작 🀄</a></small>')
open(O+'/index.html','w').write(s)
S=O+'/source';shutil.rmtree(S,ignore_errors=True);shutil.copytree(N+'/src',S+'/src',ignore=shutil.ignore_patterns('worker.txt'));os.makedirs(S+'/gen')
for x in ('ev.cpp','live.cpp','live.wasm','fit.js','bank.js'):shutil.copy(N+'/gen/'+x,S+'/gen/')
for x in ('build.js','deploy.py'):shutil.copy(N+'/'+x,S)
