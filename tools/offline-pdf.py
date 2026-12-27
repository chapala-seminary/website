#!/usr/bin/env python3
"""Printable course PDFs: one file per course, for study or review without internet.

    python3 tools/offline-pdf.py --courses CTSPent,CTSLA --out ../pdf-out      # build, then PDFs
    python3 tools/offline-pdf.py --dist /path/site/dist --courses … --out …    # reuse a finished build
    options: --edition 2026-12-24   --keep-html   --keep-build

Each file holds the whole English course: every unit's lesson, the five
readings (Part I and Part II), the assigned textbook selections, and for
Language Appreciation the Hebrew and Greek laboratories as a printed
word-by-word reader. No test and no answer key is in the file; the site is
built with placeholder keys (see tools/offline-zim.py), so no real answer can
reach it.

The text comes from the same pages a student opens. After each file is made the
tool compares it with src/content/lessons block by block, and stops if a block
of a lesson, or a reading, is missing. So a course revised on the site is
revised here by running the same command again.

Needs: node_modules (npm ci) and `pip install beautifulsoup4 lxml playwright pypdf`.
Write the PDFs outside the repository.
"""
import argparse, datetime, glob, html as H, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, unicodedata
from bs4 import BeautifulSoup, Comment

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SITE = 'https://chapalaseminary.org'
spec = importlib.util.spec_from_file_location('offline_zim', os.path.join(ROOT, 'tools/offline-zim.py'))
zimtool = importlib.util.module_from_spec(spec); spec.loader.exec_module(zimtool)

CSS = '''
@font-face{font-family:Ancient;src:local("Cardo");unicode-range:U+0370-03FF,U+1F00-1FFF,U+0590-05FF,U+FB1D-FB4F,U+2C80-2CFF}
@page{size:Letter;margin:22mm 22mm 20mm}
*{box-sizing:border-box}
html{font:11pt/1.5 Ancient,"Liberation Serif","Times New Roman",serif;color:#1c1c1c}
body{margin:0}
h1,h2,h3,h4{color:#5a1f1f;line-height:1.25;break-after:avoid;font-weight:700}
h1{font-size:21pt;margin:0 0 5mm}h2{font-size:14.5pt;margin:7mm 0 2.5mm}h3{font-size:12.5pt;margin:5.5mm 0 2mm}h4{font-size:11.5pt;margin:4.5mm 0 1.5mm}
p{margin:0 0 3mm;orphans:3;widows:3}ul,ol{margin:0 0 3mm;padding-left:7mm}li{margin-bottom:1.2mm}
a{color:inherit;text-decoration:none}
.hw-card{break-inside:avoid;margin:0 0 3mm}.hw-name{font-weight:700}.hw-glyph{display:block;font-size:24pt;line-height:1.3}.hw-card ol{font-size:10pt;margin-bottom:0}
.word-header{background:#f6f1e6;border:.5pt solid #cbb98d;padding:2mm 4mm;margin:2mm 0 3mm;break-inside:avoid;break-after:avoid}.word-header .hb,.word-header .gk{font-size:23pt;line-height:1.4}.word-header .tx{font-style:italic;font-size:12pt}.word-header .sn,.word-header .gloss{font-size:10pt;display:inline-block;margin-right:6mm}
.lead,.subtitle{font-style:italic;margin-bottom:3mm}div+p{margin-top:3mm}
blockquote,.pull,.quote,.callout,.key,.box,.aside,.scripture,.illustration{border-left:2.5pt solid #b08324;margin:3mm 0;padding:1mm 0 1mm 4mm;break-inside:avoid-page}
span.scripture,span.quote,span.pull,span.key,span.box,span.aside,span.callout,span.illustration,em.scripture,em.quote{border:0;margin:0;padding:0}
img,svg.figure{max-width:100%!important;max-height:200mm;height:auto;display:block;margin:3mm auto;break-inside:avoid}
table{border-collapse:collapse;width:100%;margin:3mm 0;font-size:10pt}td,th{border:.5pt solid #a99;padding:1.4mm 2mm;text-align:left;vertical-align:top}th{background:#f3ece0}tr{break-inside:avoid}
.cover{height:232mm;display:flex;flex-direction:column;justify-content:center;text-align:center;break-after:page}
.cover .sem{font-size:13pt;letter-spacing:.06em;color:#5a1f1f}.cover .name{font-size:31pt;font-weight:700;color:#5a1f1f;line-height:1.15;margin:12mm 0 5mm}
.cover .desc{font-size:13pt;font-style:italic}.cover .by{font-size:14pt;margin-top:12mm}.cover .ed{margin-top:30mm;font-size:10.5pt;color:#555}
.newpage{break-before:page}.part{break-before:page;break-after:page;height:225mm;display:flex;flex-direction:column;justify-content:center;text-align:center}
.part .t{font-size:26pt;font-weight:700;color:#5a1f1f}.part p{margin:5mm 18mm 0}
.kicker{font-size:10pt;letter-spacing:.05em;color:#7a5a20;margin:0 0 1.5mm}.small,.muted{font-size:9.5pt;color:#444}
.toc{list-style:none;padding:0;margin:0}.toc li{display:flex;align-items:baseline;margin:0 0 1.5mm}.toc .dots{flex:1;border-bottom:1pt dotted #999;margin:0 2mm;min-width:8mm}
.toc .p{font-weight:700;margin-top:4mm;color:#5a1f1f}.toc .txt{max-width:88%}
.front{font-size:10pt;line-height:1.42}.front h2{font-size:13pt;margin:4mm 0 1.5mm}.front p{margin-bottom:2mm}
.shelf{break-inside:avoid;margin-bottom:4mm}.shelf p{margin:0}.shelf .u{font-size:9pt;color:#444;word-break:break-all}
.verse{margin:0 0 6mm;border-top:.7pt solid #b08324;padding-top:2mm}.verse h3{margin:0 0 1mm}
.orig{font-family:Cardo;font-size:17pt;line-height:1.75;margin:0 0 2mm;break-inside:avoid;break-after:avoid}.orig.he{direction:rtl;text-align:right}.orig.gr{font-size:14pt;line-height:1.55}
.words{font-size:9pt;width:100%}.words td,.words th{padding:.7mm 1.6mm;border-width:.4pt}.words .o{font-family:Cardo;font-size:12.5pt;line-height:1.35;white-space:nowrap}.words .he{direction:rtl;text-align:right}
'''
DROP = ('script,style,noscript,link,meta,button,input,select,textarea,label,form,nav,#cts-register,.greeting,aside.cts-textbook,'
        '.exam,.completion,.track-bar,#testBanner,#storageWarning,.test-banner,.storage-error,.hidden,.no-print,.cts-sync-status,'
        '.cts-language-controls,.toggle,.lang-es,.lang-toggle,.pick,.counter,.limit-note')
EXAM_HEAD = re.compile(r'^(Unit \d+ (Final )?Exam|Assessment|Part I+ ·|Part I+:|Submit|Examination|Review — |Written Work|Final Exam|Multiple Choice|Unit Exam)', re.I)
# Lesson blocks that are screen furniture or belong to the test, not the lesson.
FURNITURE = re.compile(r'^(Unit \d+ (Final )?Exam(ination)?$|Certificate track: the \d+|Submit|Reset|Catalog$|Back to|Next|Previous|← |→|Your Track$|Track:|'
                       r'(Master of (Theology|Divinity)|Certificate of Ministry|Associate) — |(Certificate|Associate|Assessment|Check My Answers)$|Written Work — |Review — |'
                       r'Required for the Th\.M\. and M\.Div\.|\d+ questions\. Tap|Part I+ · |\(\d+ · |Unit \d+ Examination|Dr\. Ted Rogers · Seminary Director$|'
                       r'Your Track:?$|Certificate \(MC only\)$|Master of Divinity \(MC \+ SA\)$|Master of Theology \(Th\.M\.\) Track$|↺|'
                       r'This is the final unit\. Once you pass|'
                       r'Glenda Rogers · Chapala|How We Got the Bible$|The Pentateuch$|Ruth and Esther$|Πεντάτευχος$|ΙΧΘΥΣ$)', re.I)
# Old Testament Survey's reading room has its own page prefix.
ROOM = {'CTS': 'CTSOTS'}
norm = lambda s: re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', s)).lower()


def text(el):
    return re.sub(r'\s+', ' ', el.get_text(' ', strip=True)).strip() if el else ''


def tidy(s):
    """Text as a heading: no emoji, one space."""
    return re.sub(r'\s+', ' ', re.sub(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]', '', s)).strip(' ·—|')


def soup_of(dist, page):
    with open(os.path.join(dist, page), encoding='utf8') as f:
        return BeautifulSoup(f.read(), 'lxml')


def clean(el, keep_colors=False):
    """Strip everything that only works on a screen; keep the words, tables and pictures."""
    for x in el.find_all(string=lambda t: isinstance(t, Comment)):
        x.extract()
    for x in el.select(DROP):
        if not x.decomposed:
            x.decompose()
    for x in el.select('iframe,video,audio'):
        x.decompose()
    for a in el.select('a'):
        href = a.get('href', '')
        if re.match(r'https?://', href) and 'chapalaseminary.org' not in href:
            a.attrs = {'href': href}
        else:
            a.unwrap()
    for d in el.select('details'):
        for s in d.select(':scope > summary'):
            s.name = 'h4'
        d.name = 'div'; d.attrs.pop('open', None)
    KEEP = {'pull', 'quote', 'callout', 'key', 'box', 'aside', 'small', 'muted', 'note', 'scripture', 'illustration', 'lead', 'hw-card',
            'hw-name', 'hw-glyph', 'word-header', 'word-box', 'hb', 'gk', 'tx', 'sn', 'gloss', 'subtitle'}
    for x in el.find_all(True):
        if x.find_parent('svg') or x.name == 'svg':
            continue
        keep = {k: v for k, v in x.attrs.items() if k in ('href', 'src', 'alt', 'colspan', 'rowspan', 'dir', 'lang')}
        cls = [c for c in x.get('class', []) if c in KEEP]
        if cls:
            keep['class'] = cls
        if re.search(r'(border-left|background)', x.get('style', '')) and x.name in ('div', 'p') and len(text(x)) < 1200:
            keep['class'] = keep.get('class', []) + ['box']
        x.attrs = keep
    for x in el.find_all(string=True):
        t = re.sub(r'[\U0001F300-\U0001FAFF\uFE0F]\s?', '', x)
        if t != x:
            x.replace_with(t)
    for x in reversed(el.find_all(['p', 'div', 'span', 'section', 'article', 'h2', 'h3', 'h4', 'ul', 'li', 'strong', 'em'])):
        if not text(x) and not x.find(['img', 'svg', 'table']):
            x.decompose()
    for x in el.select('span'):
        if not (set(x.attrs) - {'lang'}) and x.get('lang', 'en') == 'en':
            x.unwrap()
    for x in el.select('h1'):
        x.name = 'h2'
    return el


def unit_part(dist, page, n):
    s = soup_of(dist, page)
    head = s.select_one('header.cts-masthead')
    main = s.select_one('main.lesson') or s.select_one('main')
    for x in s.select('[aria-label="Resize"]'):
        x.decompose()
    # the exam: the block round the questions, or a card that starts with an exam heading
    for x in main.select('#questionsContainer, [id^="mcq"], #examSection'):
        if x.decomposed:
            continue
        box = x.find_parent(class_='exam') or x.find_parent(class_='card') or x
        if len(text(box)) < 1500:
            box.decompose()
    for x in main.select('.card, section'):
        if not x.decomposed and len(text(x)) < 1500 and EXAM_HEAD.match(tidy(text(x))):
            x.decompose()
    for x in main.select('#cts-further-video, .cts-further-video, .further-study'):
        if not x.decomposed:
            x.decompose()
    # last block of the page: the pointer to the reading room
    for x in main.find_all('div', recursive=False):
        if text(x).lstrip('📖 ').startswith('Course Readings — Required'):
            x.decompose()
    # the same pointer, and the video link, when they sit deeper in the page
    for x in main.find_all(['p', 'div', 'aside', 'section', 'h2', 'h3', 'h4']):
        if not x.decomposed and len(text(x)) < 1500 and re.match(r'(Course Readings — Required|Certificate and Associate:|Further study video|Open Course Readings)', tidy(text(x))):
            x.decompose()
    lines = []
    if head:
        for x in head.select(DROP):
            if not x.decomposed:
                x.decompose()
        lines = [tidy(text(x)) for x in head.select('h1,.course,.unit,p,.pull') if text(x) and re.search('[A-Za-z]{3}', text(x)) and not re.search(r'— Unit \d+$', text(x))]
    h1 = tidy(text(head.select_one('h1'))) if head and head.select_one('h1') else f'Unit {n}'
    others = [x for x in lines if x != h1]
    clean(main)
    main.name = 'div'; main.attrs = {}
    return h1, others, main


def unit_title(dist, prefix, n):
    s = soup_of(dist, f'{prefix}Course.html')
    for li in s.select('ol.units li'):
        t = text(li)
        if re.match(rf'{n}\.\s', t):
            return re.sub(rf'^Unit {n}\s*[-–—:]\s*', '', t.split('.', 1)[1].strip())
    return None


def digest(dist, page):
    s = soup_of(dist, page)
    body = s.select_one('.lang .cts-reading') or s.select_one('.lang') or s.select_one('.wrap')
    title = tidy(text(body.select_one('h1')))
    body.select_one('h1').decompose()
    clean(body); body.name = 'div'; body.attrs = {}
    return title, body


def readings(dist, prefix):
    """[(title, note, Part I, Part II)] in the reading room's order."""
    room = soup_of(dist, f'{prefix}Readings.html')
    masters = soup_of(dist, f'{prefix}Masters.html')
    part2 = [a['href'].lstrip('/').split('?')[0] for a in masters.select('a[href*="_Part2_digest"]')]
    out = []
    for p2 in dict.fromkeys(part2):
        t2, b2 = digest(dist, p2)
        p1 = p2.replace('_Part2_digest', '_digest')
        name = re.sub(r'\s*—\s*Part (II|2).*$', '', t2)
        if os.path.exists(os.path.join(dist, p1)):
            t1, b1 = digest(dist, p1)
        else:  # the room holds Part I itself
            # the entry whose title shares the most words with this one
            words = set(re.findall(r'\w{4,}', name.lower()))
            card = max(room.select('#cts-readings article, article.entry'),
                       key=lambda a: len(words & set(re.findall(r'\w{4,}', text(a.select_one('h3,.title')).lower()))))
            t1 = tidy(text(card.select_one('h3,.title')))
            src = card.select_one('.dg-scroll') or card.select_one('details') or card.select_one('.actions')
            b1 = BeautifulSoup('<div></div>', 'lxml').div
            lead = card.find('p', recursive=False)
            if lead and not card.select_one('.dg-scroll'):
                b1.append(lead)
            for sm in src.select('summary'):
                sm.decompose()
            b1.append(src); clean(b1)
        out.append((t1, p1, p2, b1, b2))
    return out


def textbook(dist, src, code):
    for f in sorted(glob.glob(os.path.join(src, 'src/content/textbooks/*.json'))):
        d = zimtool.load(f)
        if d.get('course') != code or d.get('countsAs'):
            continue
        if d['slug'] == 'joshua':
            body = joshua_chapters(dist)
        else:
            body = BeautifulSoup(f"<div>{d['body']['en']}</div>", 'lxml').div
            clean(body)
        yield d['title']['en'], (d.get('subtitle') or {}).get('en', ''), d['credits']['en'], body


def title_case(s):
    small = {'a', 'an', 'and', 'at', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with'}
    ws = s.rstrip('._').lower().split()
    return ' '.join(w if i and w in small and not ws[i - 1].endswith(':') else w[:1].upper() + w[1:] for i, w in enumerate(ws))


def joshua_chapters(dist):
    """Blaikie's assigned chapters, set as paragraphs from the plain-text edition."""
    s = soup_of(dist, 'textbooks/CTSJoshua_Blaikie_English.html')
    wanted = [a['href'].lstrip('#') for a in s.select('#cts-assigned-chapters a[href^="#"]')]
    if len(wanted) < 10:
        sys.exit('offline-pdf: the list of assigned Joshua chapters was not found')
    note = s.select_one('.note')
    out = [f'<div class="box"><p>{H.escape(text(note))}</p></div>'] if note else []
    for cid in dict.fromkeys(wanted):
        raw = s.find(id=cid).select_one('pre').get_text()
        raw = re.sub(r'\[Pg \d+\]', '', raw).replace('--', '—')
        blocks = [b.strip('\n') for b in re.split(r'\n\s*\n', raw) if b.strip()]
        title, rest = blocks[0].strip(), blocks[1:]
        sub = re.sub(r'\s+', ' ', rest.pop(0)).strip(' _')
        roman = title.replace('CHAPTER', '').strip(' .')
        out.append(f'<h2 class="newpage">Chapter {roman}. {H.escape(title_case(sub))}</h2>')
        for b in rest:
            t = H.escape(re.sub(r'\s+', ' ', b).strip())
            t = re.sub(r'_([^_]+)_', r'<em>\1</em>', t)
            tag = 'blockquote' if re.match(r'^ {2,}', b) else 'p'
            out.append(f'<{tag}>{t}</{tag}>')
    return BeautifulSoup('<div>' + ''.join(out) + '</div>', 'lxml').div


def labs(dist):
    """The Hebrew and Greek laboratories as a printed word-by-word reader."""
    out = []
    for page, book in (('CTSLAGenesis1HebrewLab.html', 'Genesis'), ('CTSLAJohn1GreekLab.html', 'John')):
        s = soup_of(dist, page)
        d = json.loads(s.select_one('script[type="application/json"]').string)
        notes = d.get('notes') or d.get('observations') or {}
        he = book == 'Genesis'
        rows = []
        for v in d['verses']:
            line = ''.join(w['t'] + (w.get('a') or '') + (' ' if re.search(r'[,.;·:]$', w.get('a') or '') else '') for w in v['w']).strip()
            trs = []
            for w in v['w']:
                if he:
                    gl = ' + '.join(p['gloss'] for p in w['parts'] if p['gloss'] and p['gloss'] not in ('(et)', '-')) or '(grammatical marker)'
                    tl = ''.join(p.get('trans') or '' for p in w['parts']).rstrip(':')
                    lem = ' + '.join(p['lemma'] for p in w['parts'])
                    mor = ' + '.join(p['m'] for p in w['parts'])
                    cells = [('o he', w['t']), ('', tl), ('', gl), ('o he', lem), ('', mor)]
                else:
                    gl = w['g'] if w['g'] and w['g'] != '-' else '(grammatical word)'
                    cells = [('o', w['t']), ('', gl), ('o', w['l']), ('', w['m'])]
                trs.append('<tr>' + ''.join(f'<td class="{c}"{" lang=he dir=rtl" if "he" in c.split() else ""}>{H.escape(t)}</td>' for c, t in cells) + '</tr>')
            hd = ['Hebrew', 'Transliteration', 'English gloss', 'Dictionary form', 'Morphology code'] if he else ['Greek', 'English gloss', 'Dictionary form', 'Morphology code']
            n = (notes.get(str(v['v'])) or {}).get('en')
            rows.append(f'<div class="verse"><h3>{book} 1:{v["v"]}</h3><p class="orig {"he" if he else "gr"}">{H.escape(line)}</p>'
                        f'<table class="words"><thead><tr>{"".join(f"<th>{x}</th>" for x in hd)}</tr></thead><tbody>{"".join(trs)}</tbody></table>'
                        f'<p><strong>Draft translation:</strong> {H.escape(v["trans"]["en"])}</p>' + (f'<p><strong>Note:</strong> {H.escape(n)}</p>' if n else '') + '</div>')
        credit = '<h3>Sources and license</h3>' + ''.join(f'<p class="small">{H.escape(x)}</p>' for x in d['source'].values())
        out.append((f'{"Hebrew" if he else "Greek"} Laboratory: {book} 1',
                    '<div class="box"><p><strong>Draft.</strong> The word notes and translations in this laboratory are drafts still under review. '
                    'On the website a student touches each word to see this information; here it is printed in full.</p></div>' + ''.join(rows) + credit))
    return out


def shelf(dist, prefix):
    s = soup_of(dist, f'{prefix}Readings.html')
    rows = []
    for a in s.select('.cts-shelf-entry'):
        g = lambda c: text(a.select_one('.cts-shelf-' + c))
        urls = [x['href'] for x in a.select('.cts-shelf-foot a[href^=http]')]
        rows.append(f'<div class="shelf"><p class="kicker">{H.escape(g("locus"))}</p><p><strong>{H.escape(g("title"))}</strong></p><p><em>{H.escape(g("byline"))}</em></p>'
                    f'<p>{H.escape(g("caption"))}</p>' + ''.join(f'<p class="u">{H.escape(u)}</p>' for u in urls) + '</div>')
    return rows


def facts(dist, prefix):
    s = soup_of(dist, f'{prefix}Course.html')
    li = [text(x) for x in s.select('ul.facts li')]
    get = lambda k: next((x.split(':', 1)[1].strip() for x in li if x.startswith(k)), '')
    return get('Author'), get('Counts toward')


# ---------------------------------------------------------------- one course
def compose(dist, src, code, edition):
    course = zimtool.load(os.path.join(src, 'src/content/courses', code + '.json'))
    units = sorted((zimtool.load(f) for f in glob.glob(os.path.join(src, 'src/content/units-public', code, '*.json'))), key=lambda u: u['unit'])
    if not units:
        sys.exit(f'offline-pdf: {code} is a single-page course; not supported yet')
    prefix = units[0]['pagePrefix']
    author, counts = facts(dist, prefix)
    name = course['title']['en']
    toc, body, entry = [], [], 0

    def add(kind, label):
        nonlocal entry
        entry += 1; toc.append((kind, label, f's{entry}')); return f's{entry}'

    def part(title, sub):
        body.append(f'<section class="part" id="{add("p", title)}"><div class="t">{H.escape(title)}</div><p>{H.escape(sub)}</p></section>')

    part('Lessons', f'{len(units)} units')
    for u in units:
        n = u['unit']
        h1, others, main = unit_part(dist, f'{prefix}Unit{n}.html', n)
        t = unit_title(dist, prefix, n) or h1
        lines = ''.join(f'<p class="small">{H.escape(x)}</p>' for x in [h1] + others if norm(x) not in (norm(t), norm(name)) and re.search('[A-Za-z]{3}', x) and not re.search(r'— Unit \d+$', x))
        body.append(f'<section class="unit newpage" data-unit="{n}"><p class="kicker">UNIT {n}</p><h1 id="{add("u", f"Unit {n}. {t}")}">{H.escape(t)}</h1>{lines}{main}</section>')
    rs = readings(dist, ROOM.get(prefix, prefix))
    if rs:
        part('Course readings', 'Five readings written by Chapala Theological Seminary. Part I is assigned; Part II goes deeper and is recommended for master’s students.')
        for i, (t, p1, p2, b1, b2) in enumerate(rs, 1):
            t = re.sub(r'^\d+\.\s*', '', t)
            body.append(f'<section class="newpage" data-page="{p1}"><p class="kicker">READING {i} · PART I</p><h1 id="{add("u", f"Reading {i}. {t} — Part I")}">{H.escape(t)}</h1>{b1}</section>')
            body.append(f'<section class="newpage" data-page="{p2}"><p class="kicker">READING {i} · PART II</p><h1 id="{add("u", f"Reading {i}. {t} — Part II")}">{H.escape(t)} — Part II</h1>{b2}</section>')
    if code == 'CTSLA':
        part('Language laboratories', 'Genesis 1 in Hebrew and John 1 in Greek, word by word. In the master’s reading test these take the place of Readings 3 and 4.')
        for t, h in labs(dist):
            body.append(f'<section class="newpage"><h1 id="{add("u", t)}">{t}</h1>{h}</section>')
    for t, sub, cred, b in textbook(dist, src, code):
        part('Textbook', t)
        body.append(f'<section class="newpage textbook"><h1 id="{add("u", t)}">{H.escape(t)}</h1><p><em>{H.escape(sub)}</em></p><p class="small">{H.escape(cred)}</p>{b}</section>')
    sh = shelf(dist, ROOM.get(prefix, prefix))
    if sh:
        body.append(f'<section class="newpage"><h1 id="{add("p", "For further study")}">For further study</h1><p>Public-domain works, optional. The addresses open the full books online.</p>{"".join(sh)}</section>')

    commit = subprocess.run(['git', 'rev-parse', '--short=8', 'HEAD'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    day = datetime.date.fromisoformat(edition).strftime('%B %d, %Y').replace(' 0', ' ')
    cover = (f'<section class="cover"><div class="sem">CHAPALA THEOLOGICAL SEMINARY</div><div class="name">{H.escape(name)}</div>'
             f'<div class="desc">{H.escape(course["description"]["en"])}</div><div class="by">{H.escape(author)}</div>'
             f'<div class="ed">Complete course text in English<br>Edition of {day}</div></section>')
    about = ('<section class="front"><h1>About this copy</h1>'
             f'<p>This is the complete English text of the course <strong>{H.escape(name)}</strong> as taught at chapalaseminary.org: all {len(units)} units, the five course readings'
             f'{", the two language laboratories" if code == "CTSLA" else ""} and the assigned textbook selections.</p>'
             '<h2>What is not here</h2><p>The unit tests, final review exam and master’s tests are taken online, and their answers are not printed here. '
             'The course may be read and studied without them.</p>'
             '<h2>About the seminary</h2><p>Chapala Theological Seminary offers free theological training for pastors and lay leaders. It is non-denominational. '
             'It is not accredited; its certificates and diplomas are internal ministry recognitions, not official degrees.</p>'
             '<h2>Sharing</h2><p>This copy may be shared freely for study and review. Please do not sell it.</p>'
             '<h2>Sources</h2><p>Unless another version is named, Scripture quotations are from the New King James Version®, copyright © 1982 by Thomas Nelson. '
             'The older works quoted in the textbook section and listed for further study are in the public domain. '
             'Some lesson and reading material was compiled by AI under the supervision of Chapala Theological Seminary.</p>'
             f'<p class="small">Questions or corrections: info@chapalaseminary.org · Edition {edition}, text {commit}</p></section>')
    return name, cover, about, toc, ''.join(body), units, rs


def page_html(name, cover, about, toc, body, pages):
    rows = ''.join(f'<li class="{k if k == "p" else ""}"><span class="txt">{H.escape(t)}</span><span class="dots"></span><span>{pages.get(i, "")}</span></li>' for k, t, i in toc)
    links = ''.join(f'<a href="#{i}">.</a>' for _, _, i in toc)
    return (f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>{H.escape(name)} — Chapala Theological Seminary</title><style>{CSS}</style></head><body>'
            f'{cover}{about}<section class="newpage"><h1>Contents</h1><ul class="toc">{rows}</ul></section>{body}</body></html>'), links


def render(browser, html, out, name):
    pg = browser.new_page()
    pg.set_content(html, wait_until='load')
    pg.evaluate('document.fonts.ready')
    foot = ('<div style="font:8pt Liberation Serif,serif;color:#555;width:100%;padding:0 22mm;display:flex;justify-content:space-between">'
            f'<span>Chapala Theological Seminary · {H.escape(name)}</span><span class="pageNumber"></span></div>')
    pg.pdf(path=out, prefer_css_page_size=True, print_background=True, display_header_footer=True, header_template='<span></span>', footer_template=foot, tagged=True, outline=True,
           margin=dict(top='22mm', bottom='20mm', left='22mm', right='22mm'))
    pg.close()


def section_pages(browser, html, toc, out, name):
    """Page of each contents entry: print once with a link to every entry, then read where the links go."""
    from pypdf import PdfReader
    links = '<section class="newpage">' + ''.join(f'<a href="#{i}">{i}</a> ' for _, _, i in toc) + '</section>'
    render(browser, html.replace('</body>', links + '</body>'), out, name)
    r = PdfReader(out)
    dests = r.named_destinations
    pages = {}
    for _, _, i in toc:
        d = dests.get(i) or dests.get('/' + i)
        if d is None:
            sys.exit(f'offline-pdf: no page found for contents entry {i}')
        pages[i] = r.get_destination_page_number(d) + 1
    return pages


def check(src, code, units, rs, html, pdf):
    """Every English block of every lesson, and every reading, must be in the file."""
    s = BeautifulSoup(html, 'lxml')
    missing, extra = [], []
    for u in units:
        n = u['unit']
        lesson = zimtool.load(os.path.join(src, 'src/content/lessons', code, f'{n}.json'))
        got = norm(text(s.select_one(f'[data-unit="{n}"]')))
        plain = lambda h: tidy(text(BeautifulSoup(h, 'lxml')))
        known = ''
        for b in lesson['blocks']:
            t = plain((b.get('text') or {}).get('en') or '')
            known += norm(t)
            if norm(t) and norm(t) not in got and not FURNITURE.match(t):
                missing.append((n, b['id'], b['type'], t[:110]))
        for x in s.select_one(f'[data-unit="{n}"]').find_all(string=True):
            t = norm(x)
            if len(t) > 3 and t not in known and not x.find_parent('svg'):
                extra.append((n, re.sub(r'\s+', ' ', x).strip()[:110]))
    from pypdf import PdfReader
    r = PdfReader(pdf)
    words = sum(len(p.extract_text().split()) for p in r.pages)
    return missing, extra, len(r.pages), words, len(text(s).split())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--dist'); ap.add_argument('--courses', required=True)
    ap.add_argument('--edition', default=datetime.date.today().isoformat())
    ap.add_argument('--keep-html', action='store_true'); ap.add_argument('--keep-build', action='store_true')
    a = ap.parse_args()
    out = os.path.abspath(a.out)
    if out == ROOT or out.startswith(ROOT + os.sep):
        sys.exit('offline-pdf: write the PDFs outside the repository')
    os.makedirs(out, exist_ok=True)
    known = {f[:-5] for f in os.listdir(os.path.join(ROOT, 'src/content/courses')) if f.endswith('.json')}
    courses = a.courses.split(',')
    if set(courses) - known:
        sys.exit('offline-pdf: unknown course: ' + ', '.join(sorted(set(courses) - known)))
    work = None
    if a.dist:
        dist = os.path.abspath(a.dist); src = os.path.dirname(dist)
    else:
        work = tempfile.mkdtemp(prefix='cts-pdf-')
        src = zimtool.build_subset(courses, work); dist = os.path.join(src, 'dist')
    from playwright.sync_api import sync_playwright
    bad = 0
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            for code in courses:
                name, cover, about, toc, body, units, rs = compose(dist, src, code, a.edition)
                slug = re.sub(r'[^A-Za-z0-9]+', '_', name).strip('_')
                pdf = os.path.join(out, f'CTS_{slug}_EN.pdf')
                first, _ = page_html(name, cover, about, toc, body, {i: 888 for _, _, i in toc})
                pages = section_pages(browser, first, toc, pdf, name)
                final, _ = page_html(name, cover, about, toc, body, pages)
                render(browser, final, pdf, name)
                missing, extra, np, wp, wh = check(src, code, units, rs, final, pdf)
                bad += len(missing)
                print(f'{code}: {os.path.basename(pdf)} · {np} pages · {wh} words · {len(units)} units · {len(rs)} readings (two parts each) · {os.path.getsize(pdf) / 1e6:.1f} MB', flush=True)
                for m in missing: print('  MISSING', *m)
                for e in extra: print('  not lesson text:', *e)
                if a.keep_html:
                    with open(pdf[:-4] + '.html', 'w', encoding='utf8') as f: f.write(final)
            browser.close()
    finally:
        if work and not a.keep_build:
            shutil.rmtree(work, ignore_errors=True)
    if bad:
        sys.exit(f'offline-pdf: {bad} lesson block(s) missing')


if __name__ == '__main__':
    main()
