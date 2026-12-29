import json,sys,re
d=json.load(open('/home/claude/shemmjunior/swahili-bible-edition/json/full_version/swahili-bible-edition.json'))['BIBLEBOOK']
# args: booknum:ch:v1-v2
for a in sys.argv[1:]:
    b,c,v=a.split(':'); r=[int(x) for x in v.split('-')]; r=r if len(r)>1 else r*2
    B=next(x for x in d if x['book_number'].strip()==b); C=next(x for x in B['CHAPTER'] if x['chapter_number'].strip()==c)
    print('##',B['book_name'],c); print(' '.join(x['verse_number']+' '+x['verse_text'].strip() for x in C['VERSES'] if x['verse_number'].strip().isdigit() and r[0]<=int(x['verse_number'])<=r[1]))
