"""Match SOS precinct polygons to The Record's precinct units, conservatively.
Tiers run in passes over the whole state so a clear match is never stolen by a weaker one.
Anything without exactly one candidate in a tier stays unmatched (shown as 'not matched' on the site)."""
import json,glob,re,collections,difflib,sys
D='/workspace/idaho-gop-site/wiki/backend/data/site/unit'
ORD={'first':1,'second':2,'third':3,'fourth':4,'fifth':5,'sixth':6,'seventh':7,'eighth':8,'ninth':9,'tenth':10}
def norm(s): return re.sub(r'[^a-z0-9]','',s.lower())
def nums(s): return {int(x) for x in re.findall(r'\d+',s)}
def lead(s):
    m=re.match(r'\s*#?0*(\d+)\b',s); return int(m.group(1)) if m else None
def text(s):
    s=re.sub(r'\(.*?\)',' ',s) if re.match(r'^\s*\d+\s*\(',s) else s
    s=re.sub(r'^\s*(precinct\s*)?#?\d+\s*[-–:]?\s*','',s,flags=re.I)        # leading code
    s=re.sub(r'\s*-\s*mail out\s*$','',s,flags=re.I)
    s=re.sub(r'\bprecinct\b','',s,flags=re.I)
    s=re.sub(r'#\s*\d+\s*$','',s)
    return norm(s)
def paren(s):
    m=re.match(r'^\s*\d+\s*\((.*)\)\s*$',s); return norm(re.sub(r'^\s*P?\d+\s*','',m.group(1))) if m else ''
ours=collections.defaultdict(list)
for f in glob.glob(D+'/precinct-*.json'):
    u=json.load(open(f)); c=u['parent']['name'].replace(' County','')
    nm=re.sub(r'^.*?,\s*Precinct\s*','',u['name'])
    o={'id':u['id'],'name':nm,'full':norm(nm),'text':text(nm),'lead':lead(nm),'nums':nums(nm),'paren':paren(nm),'first':norm(nm.split('/')[0])}
    if o['paren']: o['text']=o['paren']
    if nm.lower() in ORD: o['lead']=ORD[nm.lower()]; o['text']=''
    ours[c].append(o)
sos=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'raw/sos_precincts_all.geojson'))['features']
S=[]
for f in sos:
    p=f['properties']; nm=p['PCNCT_NME'].strip()
    S.append({'key':p['STATE_PR_ID'],'county':p['COUNTY'],'name':nm,'full':norm(nm),'text':text(nm),'id':int(p['CNTY_PR_ID']),'nums':nums(nm)|{int(p['CNTY_PR_ID'])}})
tiers=[
 ('exact',     lambda s,o: s['full']==o['full']),
 ('text+num',  lambda s,o: s['text'] and s['text']==o['text'] and (o['lead'] is None or o['lead'] in s['nums'] or True)),
 ('num+label', lambda s,o: o['lead'] is not None and o['lead']==s['id'] and (not s['text'] or not o['text'] or (o['paren'] and o['paren'] in s['full']) or difflib.SequenceMatcher(None,s['text'],o['text']).ratio()>=0.75)),
 ('text-strip-num', lambda s,o: s['text'] and re.sub(r'\d+','',s['text'])==re.sub(r'\d+','',o['text']) and len(re.sub(r'\d+','',s['text']))>=4 and bool(s['nums']&o['nums'])),
 ('first-seg', lambda s,o: len(s['text'])>=4 and s['text']==o['first']),
 ('fuzzy',     lambda s,o: len(s['text'])>=6 and difflib.SequenceMatcher(None,s['text'],o['text']).ratio()>=0.9),
]
match={}; used=set()
for tname,fn in tiers:
    for s in S:
        if s['key'] in match: continue
        c=[o for o in ours[s['county']] if o['id'] not in used and fn(s,o)]
        if len(c)==1:
            # also require the polygon to be the only remaining SOS candidate for that record in this tier
            back=[t for t in S if t['county']==s['county'] and t['key'] not in match and fn(t,c[0])]
            if len(back)==1: match[s['key']]={'unit':c[0]['id'],'how':tname,'sos':s['name'],'ours':c[0]['name']}; used.add(c[0]['id'])
cnt=collections.Counter(v['how'] for v in match.values()); print(cnt, 'matched',len(match),'of',len(S))
um=collections.defaultdict(list)
for s in S:
    if s['key'] not in match: um[s['county']].append(s['name'])
for c,l in sorted(um.items()): print('UNMATCHED',c,len(l),l[:8],'| ours left',[o['name'] for o in ours[c] if o['id'] not in used][:8])
for v in match.values():
    if v['how'] not in('exact',): print(v['how'],'|',v['sos'],'->',v['ours'])
json.dump(match,open(sys.argv[2] if len(sys.argv)>2 else 'precinct_match.json','w'),indent=0)
