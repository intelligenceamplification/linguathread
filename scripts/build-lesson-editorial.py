#!/usr/bin/env python3
"""Bind hand-edited teaching entries to exact published expressions/answer models."""
import json, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
folder=root/'app/lesson-editorial'
lessons={l['id']:l for l in json.loads(Path(sys.argv[1]).read_text())['lessons']}
records={}
for p in sorted(folder.glob('*.txt')):
 for n,line in enumerate(p.read_text().splitlines(),1):
  fields=line.split('|')
  assert len(fields)==9 and all(fields), (p,n)
  id,es,vi,esalt,vialt,d1,d2,estr,vitr=fields
  assert id in lessons and id not in records,(p,n,id)
  l=lessons[id]
  assert l['level'].lower()==p.stem,(p,n)
  assert len(set([d1,d2,l['sentence']['anchor']]))==3,(id,d1,d2)
  ep,ea=estr.split('>',1);vp,va=vitr.split('>',1)
  records[id]={'source':[l['sentence']['target'],l['sentence']['anchor'],l['sentence']['bridge']],
       'Spanish':{'note':es,'model':l['mastery']['answer'],'alternative':esalt,'transfer':{'prompt':ep,'answer':ea}},
       'Vietnamese':{'note':vi,'model':l['bridgeMastery']['answer'],'alternative':vialt,'transfer':{'prompt':vp,'answer':va}},
       'distractors':[d1,d2]}
out=folder/'data.json'
out.write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
print(f'{len(records)} lesson-specific editorial entries; {len(lessons)-len(records)} remaining')
