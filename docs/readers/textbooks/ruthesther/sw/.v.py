import json,sys
B=json.load(open('/home/claude/shemmjunior/swahili-bible-edition/json/full_version/swahili-bible-edition.json'))['BIBLEBOOK']
for a in sys.argv[1:]:
    b,c,v=a.split(':'); lo,hi=(v.split('-')*2)[:2]
    for k in B:
        if k['book_number']==b:
            for C in k['CHAPTER']:
                if C['chapter_number']==c:
                    for V in C['VERSES']:
                        if int(lo)<=int(V['verse_number'])<=int(hi): print(k['book_name'],c,V['verse_number'],V['verse_text'].strip())
