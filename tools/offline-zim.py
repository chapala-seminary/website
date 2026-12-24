#!/usr/bin/env python3
"""Offline course packages for the free Kiwix reader (Android, iOS, desktop).

    python3 tools/offline-zim.py --out ../kiwix-out            # build site subset, then ZIMs
    python3 tools/offline-zim.py --dist /path/to/dist --out …  # reuse a finished build
    options: --langs en,es,fr   --courses CTS,CTSNT,…   --keep-build

One .zim file per language holds the seven foundation courses (Old and New
Testament Survey, Systematic Theology, Evangelism, Pastoral Ministries,
Church History, Preaching/WiseSpeak): every lesson, reading room and textbook
page, with the site's own styles. A student copies the file to a phone once
and studies with no internet. Tests are not in the package: the server draws
and grades them, so each exam block and every link to a test page becomes a
note that tests are taken online at chapalaseminary.org or with a
study-group coordinator.

How it works:
 1. Copies this checkout to a temporary folder, keeps only the chosen courses
    (a full build runs out of memory on a small machine), and runs the normal
    Astro build in live grading mode. The unit files are merged with STUB keys
    written here, never the private assessment-keys repository, so no real
    answer can reach a package. In the copy only, the stale-French check is
    relaxed (it would flag phrases of the courses left out) and the exam-review
    step, which needs the real keys and touches only test pages, is skipped.
 2. For each language, takes the course pages from dist/ (dist/es/, dist/fr/
    for Spanish and French), makes every link relative (Kiwix serves a ZIM
    under its own path, so "/assets/x.css" would break), points links to pages
    outside the package at the live site, replaces the language switcher and
    registration form with an offline banner, and writes the ZIM with libzim.

Needs: node_modules (npm ci) and `pip install libzim beautifulsoup4 lxml pillow`.
No ZIM file belongs in git; write them outside the repository.
"""
import argparse, datetime, glob, json, os, posixpath, re, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SITE = 'https://chapalaseminary.org'
FOUNDATION = ['CTS', 'CTSNT', 'CTSST', 'CTSEvangelism', 'CTSPM', 'CTSCH', 'CTS_WiseSpeak_Preaching']
ISO3 = {'en': 'eng', 'es': 'spa', 'fr': 'fra'}

T = {  # interface words of the package, in the reader's language
    'en': dict(
        title='Chapala Theological Seminary — Foundation Courses (offline)',
        short='CTS Foundation Courses',
        desc='Seven foundation courses of Chapala Theological Seminary for study without internet.',
        banner='Offline copy for study without internet. Lessons, readings and textbooks work here. '
               'Tests and exams are taken online at chapalaseminary.org, or with your study-group coordinator.',
        exam='This unit’s test is not in the offline copy. Tests are taken online at chapalaseminary.org '
             '(or with your study-group coordinator), where your answers are reviewed by CTS and your progress is kept.',
        testpage_h='Tests are taken online',
        testpage='Tests, unit exams, final exams, papers and certificates need the internet: the seminary’s '
                 'server draws the questions and records your progress. When you have a connection, open '
                 'chapalaseminary.org, or ask your study-group coordinator how your group takes its tests.',
        online='Open chapalaseminary.org',
        home='Home', courses='Courses', units='Units', course='Course page', readings='Readings',
        textbook='Textbook', intro='Free courses of Chapala Theological Seminary. Choose a course to begin.',
        register='To enroll, receive a student code and earn a certificate, register online at chapalaseminary.org.'),
    'es': dict(
        title='Seminario Teológico de Chapala — Cursos fundamentales (sin conexión)',
        short='Cursos fundamentales STC',
        desc='Siete cursos fundamentales del Seminario Teológico de Chapala para estudiar sin internet.',
        banner='Copia sin conexión para estudiar sin internet. Las lecciones, las lecturas y los libros de texto funcionan aquí. '
               'Los exámenes se presentan en línea en chapalaseminary.org, o con el coordinador de su grupo de estudio.',
        exam='El examen de esta unidad no está en la copia sin conexión. Los exámenes se presentan en línea en '
             'chapalaseminary.org (o con el coordinador de su grupo de estudio), donde CTS revisa sus respuestas y se guarda su progreso.',
        testpage_h='Los exámenes se presentan en línea',
        testpage='Los exámenes de unidad, exámenes finales, trabajos y certificados necesitan internet: el servidor del '
                 'seminario elige las preguntas y guarda su progreso. Cuando tenga conexión, abra chapalaseminary.org, '
                 'o pregunte al coordinador de su grupo de estudio cómo presenta su grupo los exámenes.',
        online='Abrir chapalaseminary.org',
        home='Inicio', courses='Cursos', units='Unidades', course='Página del curso', readings='Lecturas',
        textbook='Libro de texto', intro='Cursos gratuitos del Seminario Teológico de Chapala. Elija un curso para comenzar.',
        register='Para inscribirse, recibir un código de estudiante y obtener un certificado, regístrese en línea en chapalaseminary.org.'),
    'fr': dict(
        title='Séminaire théologique de Chapala — Cours fondamentaux (hors ligne)',
        short='Cours fondamentaux STC',
        desc='Sept cours fondamentaux du Séminaire théologique de Chapala pour étudier sans internet.',
        banner='Copie hors ligne pour étudier sans internet. Les leçons, les lectures et les manuels fonctionnent ici. '
               'Les examens se passent en ligne sur chapalaseminary.org, ou avec le coordinateur de votre groupe d’étude.',
        exam='L’examen de cette unité n’est pas dans la copie hors ligne. Les examens se passent en ligne sur '
             'chapalaseminary.org (ou avec le coordinateur de votre groupe d’étude), où CTS examine vos réponses et conserve votre progression.',
        testpage_h='Les examens se passent en ligne',
        testpage='Les examens d’unité, examens finaux, travaux et certificats demandent internet : le serveur du séminaire '
                 'choisit les questions et conserve votre progression. Quand vous avez une connexion, ouvrez chapalaseminary.org, '
                 'ou demandez au coordinateur de votre groupe d’étude comment votre groupe passe les examens.',
        online='Ouvrir chapalaseminary.org',
        home='Accueil', courses='Cours', units='Unités', course='Page du cours', readings='Lectures',
        textbook='Manuel', intro='Cours gratuits du Séminaire théologique de Chapala. Choisissez un cours pour commencer.',
        register='Pour vous inscrire, recevoir un code étudiant et obtenir un certificat, inscrivez-vous en ligne sur chapalaseminary.org.'),
}

TEST_PAGE = re.compile(r'(Test|Final|Paper|Masters|Certificate|OralExam)\.html$|^CTSOralExam')
OFFLINE_CSS = '''
.cts-seg,.cts-language-choices,#cts-register,.reg-form,.registration-bar,
#registrationBar,.lang-toggle,#langToggle,.cts-sync-status{display:none!important}
.cts-offline-banner{background:#fff6dc;border:2px solid #b08324;border-radius:10px;padding:10px 14px;
 margin:10px auto;max-width:860px;font:15px/1.45 Georgia,serif;color:#3a2a10}
.cts-offline-exam{background:#f3f0e8;border:2px dashed #7a5a20;border-radius:10px;padding:14px 16px;
 margin:18px 0;font:16px/1.5 Georgia,serif;color:#2a2010}
'''
# The site's language script sends a reader to /es/… or /fr/… by a stored
# choice. A package holds one language, so this one only fixes the classes
# and keeps the "show the original English" box of translated pages working.
OFFLINE_LANG_JS = '''(function(){"use strict";var b=document.body;if(!b)return;
var cur=b.getAttribute("data-page-lang")||"%s",src=b.getAttribute("data-source-lang")||"en";
["en","es","fr","sw","pt","ta","ht","both"].forEach(function(c){b.classList.toggle("lang-"+c,c===cur)});
b.setAttribute("data-lang",cur);b.setAttribute("data-show-source","false");document.documentElement.lang=cur;
function bi(t){var x=t[cur]||t[src]||"";return '<span class="cts-text-pair"><span class="cts-reading" lang="'+cur+'">'+x+"</span></span>"}
window.CTSLanguage={bi:bi,choose:function(){},lang:cur,sourceLang:src,storagePath:"/"+(b.getAttribute("data-language-page")||"")};
try{localStorage.setItem("cts_lang",cur)}catch(e){}
document.addEventListener("change",function(e){if(e.target.id!=="cts-show-source")return;
b.setAttribute("data-show-source",String(cur!==src&&e.target.checked));
document.dispatchEvent(new CustomEvent("cts-source",{detail:e.target.checked}))});
function tidy(){var box=document.getElementById("cts-show-source");if(box)box.checked=false;
if(cur===src){var c=document.querySelector(".cts-language-controls");if(c)c.style.display="none"}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",tidy);else tidy()})();'''


def run(cmd, cwd, env=None):
    print('$', ' '.join(cmd), flush=True)
    subprocess.run(cmd, cwd=cwd, env={**os.environ, **(env or {})}, check=True)


def load(path):
    with open(path, encoding='utf8') as f:
        return json.load(f)


# ---------------------------------------------------------------- 1. build
def build_subset(courses, work):
    site = os.path.join(work, 'site')
    skip = {'.git', 'node_modules', 'dist', '.astro', '.wrangler-local', 'e2e', 'test-results'}
    shutil.copytree(ROOT, site, ignore=lambda d, names: [n for n in names if d == ROOT and n in skip], symlinks=True)
    os.symlink(os.path.join(ROOT, 'node_modules'), os.path.join(site, 'node_modules'))
    keep = set(courses)
    for d in ('lessons', 'units-public', 'units'):
        for p in glob.glob(os.path.join(site, 'src/content', d, '*')):
            if os.path.basename(p) not in keep:
                shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    for d in ('textbooks', 'readings', 'finals', 'papers'):
        for f in glob.glob(os.path.join(site, 'src/content', d, '*.json')):
            if load(f).get('course') not in keep:
                os.remove(f)
    # Stub keys: the right shape for tools/private-units.mjs, no real answer.
    keys = os.path.join(work, 'stub-keys')
    for f in glob.glob(os.path.join(site, 'src/content/units-public/*/*.json')):
        pub = load(f)
        stub = {'mc': [{'answer': 0} for _ in pub.get('mc', [])],
                'sa': [{} for _ in pub.get('sa', [])],
                'fill': [{'answer': {lang: '-' for lang in q['prompt']}} for q in pub.get('fill', [])]}
        out = os.path.join(keys, 'units', os.path.basename(os.path.dirname(f)), os.path.basename(f))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'w', encoding='utf8') as fh:
            json.dump(stub, fh)
    fp = os.path.join(site, 'src/lib/french-pages.ts')
    src = open(fp, encoding='utf8').read()
    n = src.count('  if (stale.length) throw new Error(`Unused French')
    if not n:
        sys.exit('offline-zim: french-pages.ts changed; update the subset patch in tools/offline-zim.py')
    open(fp, 'w', encoding='utf8').write(src.replace('  if (stale.length) throw', '  if (false && stale.length) throw'))
    # The exam-review step annotates test pages from the real keys; the
    # package carries no test page, so the subset build leaves it out.
    cfg = os.path.join(site, 'astro.config.mjs')
    text = open(cfg, encoding='utf8').read()
    if 'examReviewIntegration(), ' not in text:
        sys.exit('offline-zim: astro.config.mjs changed; update the exam-review patch in tools/offline-zim.py')
    open(cfg, 'w', encoding='utf8').write(text.replace('examReviewIntegration(), ', ''))
    # The single-page courses' placeholders (tools/private-singles.mjs). Their
    # French packets are stamped with the real data, so that check is relaxed too.
    fs = os.path.join(site, 'tools/french-static-courses.mjs')
    text = open(fs, encoding='utf8').read()
    if 'if (f.tr?.from !== sha(source)) throw' not in text:
        sys.exit('offline-zim: french-static-courses.mjs changed; update the subset patch in tools/offline-zim.py')
    open(fs, 'w', encoding='utf8').write(text.replace('if (f.tr?.from !== sha(source)) throw', 'if (false) throw'))
    env = {'ASSESSMENT_KEYS': keys, 'CTS_GRADING_MODE': 'live', 'ASTRO_TELEMETRY_DISABLED': '1'}
    run(['node', 'tools/private-units.mjs'], site, env)
    run(['node', 'tools/private-singles.mjs', '--stub', keys], site, env)
    run(['node', '--max-old-space-size=5000', 'node_modules/astro/bin/astro.mjs', 'build'], site, env)
    return site


# ---------------------------------------------------------------- 2. course pages
def course_table(src, dist, courses):
    """Per course: title (all languages), first page, and the HTML pages the package carries."""
    table = []
    for code in courses:
        c = load(os.path.join(src, 'src/content/courses', code + '.json'))
        pages, units = [c['entry']], []
        for f in glob.glob(os.path.join(src, 'src/content/units-public', code, '*.json')):
            u = load(f)
            units.append((u['unit'], f"{u['pagePrefix']}Unit{u['unit']}.html"))
        units.sort()
        prefix = load(glob.glob(os.path.join(src, 'src/content/units-public', code, '*.json'))[0])['pagePrefix'] if units else code
        course_page = f'{prefix}Course.html' if os.path.exists(os.path.join(dist, f'{prefix}Course.html')) else None
        extra = {}
        for kind in ('readings', 'textbooks'):
            for f in glob.glob(os.path.join(src, 'src/content', kind, '*.json')):
                d = load(f)
                if d.get('course') == code and not d.get('countsAs'):
                    extra.setdefault(kind, []).append(d['page'] + '.html')
        pages += [p for _, p in units] + ([course_page] if course_page else []) + extra.get('readings', []) + extra.get('textbooks', [])
        table.append(dict(code=code, title=c['title'], start=course_page or c['entry'], units=units,
                          readings=extra.get('readings', []), textbooks=extra.get('textbooks', []),
                          pages=[p for p in dict.fromkeys(pages) if os.path.exists(os.path.join(dist, p))]))
    return table


# ---------------------------------------------------------------- 3. rewrite
URL_ATTR = re.compile(r'''(\s(?:href|src|poster|data-src)\s*=\s*)(["'])(/[^"']*)\2''', re.I)
CSS_URL = re.compile(r'''url\(\s*(["']?)(/[^"')]+)\1\s*\)''')


def split_url(u):
    m = re.match(r'([^?#]*)(\?[^#]*)?(#.*)?$', u)
    return m.group(1), m.group(3) or ''


class Package:
    def __init__(self, dist, lang, table):
        self.dist, self.lang, self.table = dist, lang, table
        self.pre = '' if lang == 'en' else lang + '/'
        self.pages = {self.pre + p for c in table for p in c['pages']}
        self.items = {}      # zim path -> (bytes, mimetype, title)
        self.queue = []

    def target(self, path, here):
        """New URL for an absolute site path found in the page at `here`."""
        p, frag = split_url(path)
        p = p.lstrip('/')
        if p == '' or p.endswith('/'):
            p += 'index.html'
        rel = lambda t: posixpath.relpath(t, posixpath.dirname(here) or '.') + frag
        if p.endswith('.html'):
            if p in self.pages:
                return rel(p)
            if p in (self.pre + 'index.html', 'index.html'):
                return rel(self.pre + 'index.html')
            if TEST_PAGE.search(posixpath.basename(p)):
                return rel(self.pre + 'cts-offline-tests.html')
            return SITE + '/' + p + frag
        if os.path.isfile(os.path.join(self.dist, p)):
            if p not in self.items and p not in self.queue:
                self.queue.append(p)
            return rel(p)
        return SITE + '/' + p + frag

    def css(self, text, here):
        return CSS_URL.sub(lambda m: f'url({m.group(1)}{self.target(m.group(2), here)}{m.group(1)})', text)

    def page(self, path):
        from bs4 import BeautifulSoup
        html = open(os.path.join(self.dist, path), encoding='utf8').read()
        t = T[self.lang]
        soup = BeautifulSoup(html, 'lxml')
        # exams: the unit test card, and the single-page courses' question blocks
        note = lambda: BeautifulSoup(f'<div class="cts-offline-exam" role="note"><p>📝 {t["exam"]}</p></div>', 'lxml').div
        for box in soup.select('#questionsContainer'):
            # the whole exam block: <section class="exam"> in some courses, a .card in others
            card = (box.find_parent('section', class_='exam') or box.find_parent(class_='card')
                    or box.find_parent(class_='exam') or box)
            card.replace_with(note())
        for box in soup.select('[id^="mcq_"], [id^="essay_"]'):
            if re.fullmatch(r'(mcq|essay)_\d+', box.get('id', '')):
                # single-page courses: keep the element (its script looks it up), show the note in it
                box.clear()
                box['class'] = box.get('class', []) + ['cts-offline-exam']
                if box['id'].startswith('mcq_'):
                    box.append(BeautifulSoup(f'<p>📝 {t["exam"]}</p>', 'lxml').p)
                else:
                    box['style'] = 'display:none'
        for el in soup.select('link[rel=alternate], link[rel=canonical], link[rel=manifest]'):
            el.decompose()
        for s in soup.select('script[src]'):
            if split_url(s['src'])[0].endswith('/cts-lang.js'):
                s['src'] = '/cts-lang.js'
        head = soup.head
        style = soup.new_tag('style'); style.string = OFFLINE_CSS; head.append(style)
        body = soup.body
        banner = BeautifulSoup(f'<div class="cts-offline-banner" role="note">📴 {t["banner"]} '
                               f'<a href="/{self.pre}index.html">{t["home"]}</a></div>', 'lxml').div
        main = body.find('main') or body
        main.insert(0, banner)
        out = str(soup)
        out = URL_ATTR.sub(lambda m: m.group(1) + m.group(2) + self.target(m.group(3), path) + m.group(2), out)
        out = CSS_URL.sub(lambda m: f'url({m.group(1)}{self.target(m.group(2), path)}{m.group(1)})', out)
        title = soup.title.get_text(strip=True) if soup.title else path
        return out, title

    def shell(self, path, title, inner):
        """A page of the package's own (home, tests note), in the site's style."""
        html = (f'<!DOCTYPE html><html lang="{self.lang}"><head><meta charset="utf-8">'
                f'<meta name="viewport" content="width=device-width, initial-scale=1"><title>{title}</title>'
                f'<link rel="stylesheet" href="/assets/css/cts.css"><style>{OFFLINE_CSS}'
                'body{font-family:Georgia,serif;background:#faf7f0;color:#222;margin:0}'
                '.wrap{max-width:860px;margin:0 auto;padding:16px}h1{color:#5a1f1f}h2{color:#5a1f1f;margin-top:26px}'
                '.course{background:#fff;border:1px solid #d8cfb8;border-radius:10px;padding:12px 16px;margin:14px 0}'
                '.course a{color:#5a1f1f}.units a{display:inline-block;margin:3px 6px 3px 0;padding:3px 9px;'
                'border:1px solid #b08324;border-radius:14px;text-decoration:none}</style></head>'
                f'<body class="lang-{self.lang}"><main class="wrap">{inner}</main></body></html>')
        html = URL_ATTR.sub(lambda m: m.group(1) + m.group(2) + self.target(m.group(3), path) + m.group(2), html)
        return html

    def home(self):
        t, L = T[self.lang], self.lang
        rows = []
        for c in self.table:
            name = c['title'].get(L) or c['title']['en']
            units = ''.join(f'<a href="/{self.pre}{p}">{n}</a>' for n, p in c['units'])
            more = ''.join(f' · <a href="/{self.pre}{p}">{t["readings"]}</a>' for p in c['readings'])
            more += ''.join(f' · <a href="/{self.pre}{p}">{t["textbook"]}</a>' for p in c['textbooks'])
            rows.append(f'<div class="course"><h2><a href="/{self.pre}{c["start"]}">{name}</a></h2>'
                        + (f'<div class="units">{t["units"]}: {units}</div>' if units else '')
                        + f'<p><a href="/{self.pre}{c["start"]}">{t["course"]}</a>{more}</p></div>')
        inner = (f'<h1>{t["title"]}</h1><p>{t["intro"]}</p><div class="cts-offline-banner">📴 {t["banner"]}</div>'
                 + ''.join(rows) + f'<p>{t["register"]}</p><p><a href="{SITE}/">{t["online"]}</a></p>')
        return self.shell(self.pre + 'index.html', t['title'], inner)

    def tests_note(self):
        t = T[self.lang]
        inner = (f'<h1>{t["testpage_h"]}</h1><p>{t["testpage"]}</p><p><a href="/{self.pre}index.html">← {t["home"]}</a>'
                 f' · <a href="{SITE}/">{t["online"]}</a></p>')
        return self.shell(self.pre + 'cts-offline-tests.html', t['testpage_h'], inner)

    def collect(self):
        t = T[self.lang]
        self.items[self.pre + 'index.html'] = (self.home().encode(), 'text/html', t['title'])
        self.items[self.pre + 'cts-offline-tests.html'] = (self.tests_note().encode(), 'text/html', t['testpage_h'])
        for p in sorted(self.pages):
            html, title = self.page(p)
            self.items[p] = (html.encode(), 'text/html', title)
        self.items['cts-lang.js'] = ((OFFLINE_LANG_JS % self.lang).encode(), 'application/javascript', '')
        while self.queue:
            p = self.queue.pop()
            if p in self.items:
                continue
            data = open(os.path.join(self.dist, p), 'rb').read()
            if p.endswith('.css'):
                data = self.css(data.decode('utf8'), p).encode()
            self.items[p] = (data, mime(p), '')


def mime(p):
    ext = p.rsplit('.', 1)[-1].lower()
    return {'css': 'text/css', 'js': 'application/javascript', 'mjs': 'application/javascript', 'json': 'application/json',
            'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'gif': 'image/gif', 'svg': 'image/svg+xml',
            'webp': 'image/webp', 'ico': 'image/x-icon', 'woff': 'font/woff', 'woff2': 'font/woff2', 'ttf': 'font/ttf',
            'mp3': 'audio/mpeg', 'pdf': 'application/pdf', 'txt': 'text/plain', 'html': 'text/html'}.get(ext, 'application/octet-stream')


# ---------------------------------------------------------------- 4. write
def write_zim(pkg, out_path, dist):
    from libzim.writer import Creator, Item, StringProvider, Hint
    from PIL import Image
    import io

    class It(Item):
        def __init__(s, path, data, mt, title):
            super().__init__(); s.p, s.d, s.m, s.t = path, data, mt, title
        def get_path(s): return s.p
        def get_title(s): return s.t
        def get_mimetype(s): return s.m
        def get_contentprovider(s): return StringProvider(s.d)
        def get_hints(s): return {Hint.FRONT_ARTICLE: s.m == 'text/html'}

    t, L = T[pkg.lang], pkg.lang
    buf = io.BytesIO()
    Image.open(os.path.join(dist, 'icon-192.png')).convert('RGBA').resize((48, 48)).save(buf, 'PNG')
    if os.path.exists(out_path):
        os.remove(out_path)
    with Creator(out_path).config_indexing(True, ISO3[L]) as cr:
        cr.set_mainpath(pkg.pre + 'index.html')
        try:
            cr.add_illustration(buf.getvalue(), 48)  # libzim 3.7+
        except TypeError:
            cr.add_illustration(48, buf.getvalue())
        for k, v in {'Name': f'chapalaseminary.org_{L}_foundation', 'Title': t['short'], 'Description': t['desc'],
                     'Language': ISO3[L], 'Creator': 'Chapala Theological Seminary', 'Publisher': 'Chapala Theological Seminary',
                     'Date': datetime.date.today().isoformat(), 'Tags': 'theology;seminary;bible;_category:other',
                     'Source': SITE}.items():
            cr.add_metadata(k, v)
        for path, (data, mt, title) in sorted(pkg.items.items()):
            cr.add_item(It(path, data, mt, title))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True, help='folder for the .zim files (outside the repository)')
    ap.add_argument('--dist', help='use this finished subset build instead of building')
    ap.add_argument('--langs', default='en,es,fr')
    ap.add_argument('--courses', default=','.join(FOUNDATION))
    ap.add_argument('--keep-build', action='store_true', help='keep the temporary build folder')
    a = ap.parse_args()
    out = os.path.abspath(a.out)
    if out == ROOT or out.startswith(ROOT + os.sep):
        sys.exit('offline-zim: write the .zim files outside the repository')
    os.makedirs(out, exist_ok=True)
    # Only names the site already has, so an argument can never become a path.
    known = sorted(f[:-5] for f in os.listdir(os.path.join(ROOT, 'src/content/courses')) if f.endswith('.json'))
    wanted = set(a.courses.split(','))
    if wanted - set(known):
        sys.exit('offline-zim: unknown course: ' + ', '.join(sorted(wanted - set(known))))
    courses = sorted((c for c in known if c in wanted), key=a.courses.split(',').index)
    langs = [lang for lang in T if lang in a.langs.split(',')]
    if len(langs) != len(set(a.langs.split(','))):
        sys.exit('offline-zim: --langs takes ' + ', '.join(T))
    work = None
    if a.dist:
        dist, src = os.path.abspath(a.dist), ROOT
    else:
        work = tempfile.mkdtemp(prefix='cts-zim-')
        src = build_subset(courses, work)
        dist = os.path.join(src, 'dist')
    try:
        table = course_table(src, dist, courses)
        for lang in langs:
            pkg = Package(dist, lang, table)
            pkg.collect()
            path = os.path.join(out, f'cts-foundation-courses_{lang}_{datetime.date.today():%Y-%m}.zim')
            write_zim(pkg, path, dist)
            pages = sum(1 for v in pkg.items.values() if v[1] == 'text/html')
            print(f'{path}: {os.path.getsize(path) / 1e6:.1f} MB, {pages} pages, {len(pkg.items)} entries')
    finally:
        if work and not a.keep_build:
            shutil.rmtree(work, ignore_errors=True)
        elif work:
            print('build kept in', work)


if __name__ == '__main__':
    main()
