import http.server, socketserver, json, re, subprocess, urllib.request, urllib.parse, os
env=dict(os.environ, PATH='/home/sandbox/.local/lib/python3.10/site-packages/pgserver/pginstall/bin:'+os.environ['PATH'], PGHOST='/tmp/pgsock', PGPORT='5433', PGUSER='postgres', PGPASSWORD='postgres')
DB='tx_mine'
USER='00000000-0000-4000-8000-000000000001'
PAIRS=[('33333333-3333-4333-8333-333333333333','5527c4c3-4dfc-490c-bb5c-45b583388406'),
       ('11111111-1111-4111-8111-111111111111','10000000-0000-4000-8000-000000000001'),
       ('55555555-5555-4555-8555-555555555501','6247adc9-694e-4065-a9a4-dffb87011cad')]
REAL={'livestock_head_extra_read','livestock_head_card_read','livestock_head_details_history','livestock_head_breeds','livestock_health_events_read'}
def to_real(s):
    for m,r in PAIRS: s=s.replace(m,r)
    return s
def to_mock(s):
    for m,r in PAIRS: s=s.replace(r,m)
    return s
def lit(v):
    if v is None: return 'NULL'
    if isinstance(v,bool): return 'true' if v else 'false'
    return "'"+str(v).replace("'","''")+"'"
def psql(sql):
    script=f"select set_config('request.jwt.claim.sub','{USER}',false);\nset role authenticated;\n{sql}\n"
    p=subprocess.run(['psql','-d',DB,'-At','-q','-v','ON_ERROR_STOP=1'],input=script,capture_output=True,text=True,env=env)
    return p
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self,code,body,headers=None):
        b=body.encode(); self.send_response(code)
        self.send_header('content-type','application/json'); self.send_header('content-length',str(len(b)))
        for k,v in (headers or {}).items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(b)
    def forward(self):
        n=int(self.headers.get('content-length') or 0); body=self.rfile.read(n) if n else None
        req=urllib.request.Request('http://127.0.0.1:54329'+self.path,data=body,method=self.command,headers={k:v for k,v in self.headers.items() if k.lower()!='host'})
        try: r=urllib.request.urlopen(req); code=r.status; data=r.read(); hd=r.headers
        except urllib.error.HTTPError as e: code=e.code; data=e.read(); hd=e.headers
        self.send_response(code)
        for k in ('content-type','content-range'):
            if hd.get(k): self.send_header(k,hd[k])
        self.send_header('content-length',str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        u=urllib.parse.urlparse(self.path)
        m=re.match(r'/rest/v1/(\w+)$',u.path)
        if not(m and m.group(1) in REAL): return self.forward()
        t=m.group(1); q=urllib.parse.parse_qsl(u.query); cols='*'; where=[]; order=''; limit=''
        for k,v in q:
            v=to_real(v)
            if k=='select': cols=','.join(c for c in v.split(',') if re.fullmatch(r'\w+',c))
            elif k=='order': c,d=(v.split('.')+['asc'])[:2]; order=f' order by {c} {d}' if re.fullmatch(r'\w+',c) else ''
            elif k=='limit': limit=f' limit {int(v)}'
            elif re.fullmatch(r'\w+',k):
                if v.startswith('eq.'): where.append(f"{k}::text={lit(v[3:])}")
                elif v=='not.is.null': where.append(f'{k} is not null')
                elif v=='is.null': where.append(f'{k} is null')
        w=(' where '+' and '.join(where)) if where else ''
        p=psql(f"select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)::text from (select {cols} from public.{t}{w}{order}{limit}) t;")
        if p.returncode: return self.send(400,json.dumps({'message':p.stderr}))
        out=p.stdout.strip().splitlines()[-1]
        self.send(200,to_mock(out),{'content-range':'0-0/*'})
    def do_POST(self):
        u=urllib.parse.urlparse(self.path)
        m=re.match(r'/rest/v1/rpc/(\w+)$',u.path)
        if not m or not m.group(1).startswith(('set_livestock_head','add_livestock_head')): return self.forward()
        n=int(self.headers.get('content-length') or 0); args=json.loads(to_real(self.rfile.read(n).decode()) or '{}')
        a=', '.join(f"{k} => {lit(v)}" for k,v in args.items() if re.fullmatch(r'\w+',k))
        p=psql(f"select to_json(public.{m.group(1)}({a}));")
        if p.returncode:
            msg=re.search(r'ERROR:\s+(.*)',p.stderr); self.send(400,json.dumps({'code':'P0001','message':msg.group(1) if msg else p.stderr,'details':None,'hint':None})); return
        self.send(200,to_mock(p.stdout.strip().splitlines()[-1]))
class S(socketserver.ThreadingMixIn,http.server.HTTPServer): daemon_threads=True
S(('127.0.0.1',54330),H).serve_forever()
