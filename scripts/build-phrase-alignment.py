#!/usr/bin/env python3
"""Author aligned meaning groups as word counts in exact source order.
Every word must be included once. Reordered and discontinuous correspondences
are represented explicitly; this is not a literal word-for-word translation."""
import json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
folder=root/'app/phrase-alignment'
lessons=json.loads(Path(sys.argv[1]).read_text())['lessons']
records={}
for p in sorted(folder.glob('*.txt')):
 ls=[l for l in lessons if l['level'].lower()==p.stem]; lines=p.read_text().splitlines()
 assert len(lines)==len(ls),(p,len(lines),len(ls))
 for idx,(line,l) in enumerate(zip(lines,ls),1):
  labels,*cols=line.split('|'); labels=labels.split(';')
  assert len(cols)==3,(p,idx)
  rows={}
  for lang,key,col in zip(['Spanish','English','Vietnamese'],['target','anchor','bridge'],cols):
   words=l['sentence'][key].split(); offset=0; segments=[]
   for token in col.split():
    m=re.fullmatch(r'([a-z])(\d+)',token);assert m,(p,idx,token)
    group=ord(m[1])-97;n=int(m[2]);assert n>0 and group<len(labels),(p,idx,token)
    seg=' '.join(words[offset:offset+n]);segments.append({'group':group,'text':seg});offset+=n
   assert offset==len(words),(p,idx,lang,offset,len(words),l['sentence'][key])
   assert set(x['group'] for x in segments)==set(range(len(labels))),(p,idx,lang)
   rows[lang]=segments
  records[l['id']]={'labels':labels,'rows':rows}
(folder/'data.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
print(len(records),'fully partitioned aligned expressions')
