# Haitian Creole (Kreyòl) glossary — lesson terms

Made 1 December 2026 after the Kreyòl drafts of 37 courses were finished. The
first 11 Certificate courses were drafted by DeepSeek; the other 26 by separate
Claude translator agents, each choosing its own words. This page records one
rendering for each term that recurs across courses, and what was changed.
(The task brief said "46 courses"; 37 courses have Kreyòl lesson text — see
`docs/creole.md`.)

**Rules for choosing.** Bible words follow Bib La (Haitian Bible Society, 1985)
and ordinary Haitian church usage. Exam and interface labels follow the
interface dictionary, `src/data/interface/ht.json`. Bible quotations were not
changed; English and the other languages were not changed.

**What was changed.** `text.ht` of lesson blocks only, in
`src/content/lessons/<Course>/<n>.json`: 1,183 blocks in 400 lesson files.
Block ids, block count, HTML tags, the template and the `tr` stamps are
unchanged (each edited file was compared with the committed version). The
question files (`src/content/units-public`) and the answer keys were **not**
edited; the question-side variants to align later are listed at the end.

Blocks changed per course: CTS 44 · CTS1Peter 30 · CTSAL 16 · CTSActs 43 ·
CTSApol 22 · CTSBible 13 · CTSBibleCharacters 40 · CTSBibleCharacters2 32 ·
CTSCE 16 · CTSCG 31 · CTSCH 17 · CTSCS 11 · CTSCults 30 ·
CTSDeaconFamilyMinistry 17 · CTSEvanPreach 34 · CTSEvangelism 41 ·
CTSGalatians 28 · CTSGenesis 12 · CTSHS 5 · CTSHermeneutics 83 · CTSJohn 32 ·
CTSJosh 17 · CTSLOC 13 · CTSMatt 42 · CTSMissions 21 · CTSNT 100 · CTSPM 65 ·
CTSParables 42 · CTSPent 31 · CTSPsalms 27 · CTSRE 10 · CTSRadical 34 ·
CTSRev 52 · CTSRomans 25 · CTSST 60 · CTSWR 23 · CTSWorship 24.

## 1. Course titles and page furniture

| Term | Chosen | Variants found (courses) | Reason / action |
| --- | --- | --- | --- |
| "X Intensive" (unit headers) | **Etid Apwofondi sou X** (Jenèz, Matye, Travay, Revelasyon, Galat, 1 Pyè; Joshua keeps *Liv Jozye*) | "Genesis/Matthew/Acts Intensive" left in English (CTSGenesis, CTSMatt, CTSActs); "Travay Entansif" (CTSActs); "Etid Entansif sou" (CTSRev); "Kou Entansif sou Travay" (CTSCG cross-references) | One pattern; already used by 1 Peter, Galatians, Joshua and by the catalog descriptions ("Yon etid apwofondi sou…"). *Liv* kept for Joshua because Jozye is also the man. **Changed.** Note: the catalog/interface names still read "X — kou entansif" (`ht.json`, `MainPages.json`); align them if Dr. Cook prefers one form everywhere. |
| Hermeneutics | **Èmenetik** | Èmènetik, Èmennetik, Emènètik, "Hermeneutics" in English (all CTSHermeneutics) | Interface spelling. **Changed** (headers, footers, prose). |
| Course author line | **Otè kou a: Dr. Wayne Cook \| Direktè Seminè a: Dr. Ted Rogers** | Pwofesè / Otè Kou a / Direktè (CTSNT) | Interface "Course Author". **Changed.** |
| Unit N | **Inite N** | — | Brief and interface; consistent already. |

## 2. Exam and track labels inside lessons

| English | Chosen | Variants found | Action |
| --- | --- | --- | --- |
| Submit Exam & Check Pass | **Soumèt Egzamen an & Tcheke si Ou Reyisi** | 15 forms: *Voye…*, *…Tcheke Pase*, *…Verifye si m Pase*, *…Tcheke Siksè*, *…Wè si w Pase* (nearly every course) | Interface wording ("Soumèt egzamen an & tcheke si ou reyisi"), title case as the lessons use. Changed. |
| Submit Exam / Submit Unit N | **Soumèt Egzamen an / Soumèt Inite N** | *Voye Egzamen an* (CTS, CTSCE, CTSHermeneutics, CTSPent), *Voye Inite N* (CTSRE) | Interface "Submit" = Soumèt. Changed. |
| Reset Unit / Reset / Reset Exam | **Rekòmanse Inite a / Rekòmanse / Rekòmanse Egzamen an** | Reyajiste, Reyinisyalize (CTSBibleCharacters, CTSCH, CTSHermeneutics, CTSST, CTS, CTSNT) | Changed to Rekòmanse. **Mismatch to note:** the interface dictionary has "Reset" = *Efase* but "Reset Unit" = *Rekòmanse inite a*. The lesson button resets the exam, so Rekòmanse was kept (11 courses already used it). "Reset Answers" = *Efase Repons yo*. |
| Exam Locked | **Egzamen an Fèmen** | Egzamen an Bloke, Egzamen Bloke (CTSHermeneutics) | Like interface "Certificate Locked" = Sètifika a fèmen. Changed. |
| Unit N Final Exam | **Egzamen Final Inite N** | "…Inite 2 la" (CTS) | Changed. |
| Multiple Choice / Short Answer / Fill in the Blank | **Chwa Miltip / Repons Kout / Ranpli espas vid** | "Kesyon Chwa Miltip — 20 Kesyon" (CTSCH) | Interface. Changed the one outlier. Part I/II labels: *Pati I · Chwa Miltip*, *Pati II · Repons Kout* (consistent). |
| track (Certificate track, Your Track, Choose your track) | **pwogram** — *Pwogram Sètifika*, *Pwogram Ou:*, *Chwazi pwogram ou a* | pakou, filyè, filiyè, chemen (most courses' track paragraphs; CTSNT, CTSHermeneutics, CTSEvanPreach) | Interface "Certificate Track" = Pwogram Sètifika. Changed (330 occurrences). |
| Master of Divinity / Master of Theology | **Metriz an Divinite / Metriz an Teyoloji** | Mèt nan Divinite, Metriz nan…, Mèt nan Teoloji (CTSCE, CTSHermeneutics, CTSNT) | Interface. Changed. "Certificate (MC only)" = *Sètifika (chwa miltip sèlman)*; "Master of Divinity (MC + SA)" = *Metriz an Divinite (chwa miltip + repons kout)*. |
| Bible-version labels "(NKJV)" | **keep as the English shows them** | Kept in 29 courses; dropped in CTSDeaconFamilyMinistry and part of CTSEvangelism | Not changed. The label says which English text the author used. Open question for Dr. Cook: whether Kreyòl quotations that follow Bib La should say "(NKJV)" or "(Bib La)". |

## 3. Bible and church terms

| Term | Chosen | Variants found (courses) | Reason / action |
| --- | --- | --- | --- |
| Holy Spirit | **Sentespri a** | "Lespri Bondye" only where the English says "Spirit of God" (CTSHS etc.) | Brief; consistent. No change. |
| grace | **gras** | favè, bonte where the English means favour/kindness | Consistent. No change. |
| gospel | **bon nouvèl** (the message); **Levanjil** (the four books; set phrases such as *levanjil pwosperite*) | Levanjil for the message in CTSEvangelism, CTS, CTSST | Brief allows both. No change. |
| sermon / preach / preacher | **prèch / preche / predikatè** | *Sèmon* (CTSParables, CTSPent, CTSBibleCharacters); *predikasyon* for "preaching" (CTSWorship, CTSMatt…) | *Sèmon* changed to *prèch* ("Prèch sou Mòn nan" = Sermon on the Mount). *Predikasyon* left as an acceptable variant. |
| shepherd | **gadò** (Bon Gadò a; *Seyè a se gadò m*) | *bèje* (CTS, CTS1Peter, CTSBibleCharacters, CTSPM, CTSCS, CTSDeaconFamilyMinistry, CTSLOC, CTSParables, CTSHermeneutics…) | Bib La (Sòm 23, Jan 10). Noun changed (211). Verb uses "pou l bèje…", "pou nou bèje legliz Bondye" were left. |
| Son of Man | **Pitit Lòm nan** | *Pitit moun lan* (CTSJohn, CTSParables, CTSPsalms); Bib La's *Moun Bondye voye nan lachè a* in quotations (CTSDeaconFamilyMinistry, CTSBibleCharacters2) | Common church title. "Pitit moun" changed; Bib La quotations left. |
| kingdom of God / heaven | **wayòm Bondye / wayòm syèl la** | *Peyi Wa Bondye / Peyi Wa ki nan syèl la* (CTSMatt, CTSParables, CTSHS) | Majority usage. Matthew and Parables follow Bib La and are consistent inside themselves; not changed. |
| scribes | **dirèktè lalwa** | sekretè (= amanuensis, correct for Tertius etc.), ekriven (CTS) | Brief. No change. |
| Great Commission | **Gran Komisyon an** | *Gran Misyon an* (CTSNT) | Changed. |
| discipleship / make disciples | **fè disip** | — | Consistent. |
| apostle | **apòt** | *apot* (no accent: CTSAL, CTSBible, CTSRomans, CTSNT, CTSRev, CTSRadical…) | Spelling. Changed (104). |
| high priest | **granprèt** | *gran prèt* (CTS, CTSActs, CTSLOC, CTSJohn, CTSNT, CTSPM, CTSCE, CTSHermeneutics) | Bib La form. Changed. "Lapriyè Granprèt la" = High-Priestly Prayer. |
| tabernacle / tent of meeting | **tabènak la** / **Tant Randevou a** | both used, matching the English | No change. |
| Ark of the Covenant | **Bwat Kontra a** | — (CTSBibleCharacters2 "Lach" means *coward*, not ark) | Consistent. Noah's ark: *batiman an*. |
| mercy seat | **Twòn Mizèrikòd la** (the lid of Bwat Kontra a) | *pwopisyatwa* (French, CTS); *twòn gras* where the English means the mercy seat (CTSParables) | Changed. *twòn gras la* for "throne of grace" (Heb 4:16; CTSRE, CTSST) is correct and kept. |
| Day of Atonement | **Gran Jou Padon an** (Yom Kippur) | Jou Ekspyasyon (CTS), Jou Padon (CTS), Jou Gran Padon (CTSWR), (Gran) Jou Ekspiyasyon (CTSPsalms, CTSRE) | Plain for lay readers; already in CTSPent and CTSRomans. Changed. |
| Holy Place / Holy of Holies | prose: **Kote ki apa pou Bondye a / Kote ki apa nèt pou Bondye a**; diagram labels: *Kote ki Sen an / Kote ki Pi Sen an* | Lye Sen / Lye Trè Sen (CTSLOC), Kote Sen an, Kote ki Sen anpil la (CTS), Kote ki pi sen an (CTSNT, CTSPent, CTSGalatians, CTSST, CTS1Peter, CTSLOC) | Bib La wording in prose; diagrams keep the short form for space (CTSWorship's diagram already uses the Bib La form). Changed. |
| Hades | **Hadès** | Hades, Adès, Ades (CTSMatt, CTSWR, CTSMissions, CTSCG) | Spelling. Changed. Bib La quotations say *lanmò / peyi mò yo* — kept. |
| millennium / -ism | **milenyòm; premilenyalis, amilenyalis, postmilenyalis** | milyenèm, milyenyalis (CTSST); milenè (CTSNT) | Changed. *milenè* = "a thousand years" (span of time) in CTSActs, CTSCH, CTSWR is a different word and kept. |
| Pentecost / Pentecostal | **Pannkòt** (also *Lapannkòt*); **pannkotis** | Pantkòt (CTS), Pentkòt (CTSEvangelism), pentkotis (CTSCH, CTSST) | Outliers changed. Pannkòt and Lapannkòt are both normal; left. |
| Last Supper / Lord's Supper | **Dènye Soupe a / Sentsèn** | Dènye Repa (CTSMatt) | Changed. |
| Persons of the Trinity | **Pèsòn** (*twa Pèsòn*, *Sentespri a se yon Pèsòn*) | *Pèsonn* (CTSCults, CTSGalatians, CTSMatt, CTSWR, CTSWorship, CTSApol, CTSST) | *Pèsonn* also means "nobody". Changed in theological sense only. |
| I AM | **MWEN SE** (the name / John's sayings) | Mwen se, MWEN LA, MWEN YE, Mwen se sa mwen ye a | Many are inside quotations (Egz 3:14, Jan 8:58), so not changed. Bib La Jan 8:58 reads "…mwen la"; review later. |
| apologetics | **apolojetik** | — | Interface. Consistent. |
| cult(s) | **sèkt** | *sèk* (CTSGalatians, CTSHermeneutics, CTSCH — also means "dry"), *kil/kilt* for ancient emperor worship | Not changed (needs a reading in context). Interface names the course "Sèk & relijyon mondyal"; suggest "Sèkt". |
| unity / unit | **inite** for both | headings like "Babèl — Inite san Soumisyon" (CTSGenesis), "Aplikasyon: Lespwa, Veye, Inite" (CTSST), "Inite nan Mesaj" (CTSEvangelism) | Standard Kreyòl; context is clear. Not changed. |
| covenant | **alyans** (concept); **kontra** in *Bwat Kontra a* and in Bib La quotations | both | Not changed. |
| Sabbath | **jou repo** (Bib La); **Saba** when discussing Sabbath-keeping doctrine | both | Not changed. |
| Gentiles | **moun lòt nasyon yo** | payen (= pagans) | Consistent. |
| salvation | **delivrans**; **sali** for the doctrine | — | Brief. |
| atonement | **ekspiyasyon** (preferred spelling) | ekspyasyon | Not changed. |

## 4. Question-side variants (aligned 1 Dec 2026)

**Aligned on 1 Dec 2026.** The Kreyòl (`ht`) text of the exam questions now
uses the glossary terms, in `src/content/units-public/` (stem, options,
prompt) and in the answer keys in assessment-keys (why, model, answer, accept,
keywords). Only `ht` changed; the English and the other languages did not.
Old spellings were **kept** in fill `accept` lists and short-answer keyword
groups (the new form was added beside them), so earlier answers still pass. A
fill whose answer changed keeps the old answer in `accept`.

The list below was the starting point. A full re-scan of every Kreyòl question
(including short-answer models, which the first scan missed) found more
questions with the same variants; those were aligned with the same rules.
Questions changed, by term (listed + found by the re-scan): apòt 144 (74 + 70);
gadò 142 (73 + 69, plus *soubèje → sou-gadò* in 3); granprèt 39 (22 + 17,
including *granprètriz* for "high priesthood"); milenyòm/-alis 20 (12 CTSST +
8 *milenè* in CTSNT u12, CTSLOC u10 mc 18, CTSRomans u8 mc 18; *milenè a →
milenyòm nan*); Èmenetik 21 (17 + 4); Gran Jou Padon an 16 (12 + 4); prèch 10
(7 + 3); Hadès 10 (4 + 6); Pannkòt/Pannkotis 4; Pitit Lòm nan 12 (3 + 9, only
where the English says "Son of Man"); Gran Komisyon 3; Dènye Soupe 3 (2 + 1);
Twòn Mizèrikòd 3 (1 + 2); Kote ki apa (nèt) pou Bondye a 13 (only where the
English says Holy Place / Holy of Holies); Pèsòn 50 (only capitalised
*Pèsonn* where the English says "Person"; *Pèsonn pa…* = "nobody" kept).

Not changed: CTSDeaconFamilyMinistry u3 mc 14 (*siveye … e bèje* is the verb
"to shepherd") and other verb uses (*pou bèje twoupo a*, *Pyè fè ansyen yo
bèje*); *milenè* = "a thousand years / millennia" in CTSBible u5 mc 19 and
CTSWR u6 sa 7; CTSPM u12 mc 10, 15, fill 3 *pakou* (career path / race
course, not the degree track) — but there *pisin* ("pool") for "track" was
corrected to *pis*. The original list follows for the record.

- **apot → apòt** (74): CTSAL u1 mc 15, 16, fill 8; u2 fill 1; u6 mc 7, fill 6 · CTSBible u1 mc 7, fill 4; u2 mc 5; u3 mc 3, 4, 10, 18, fill 2, 8; u10 mc 12 · CTSBibleCharacters2 u2 mc 1; u6 mc 1; u8 mc 13, 17; u9 mc 1; u10 mc 2, 16; u11 mc 16, 20 · CTSCG u2 mc 4 · CTSCH u3 mc 8; u10 mc 20 · CTSEvanPreach u1 mc 5; u2 mc 18, fill 4 · CTSEvangelism u5 mc 1 · CTSHS u3 mc 3; u6 mc 11, 17; u8 mc 18; u10 mc 5 · CTSParables u12 mc 17 · CTSRadical u1 mc 11, sa 5, fill 7, 8, 9; u2 mc 17; u5 mc 12; u8 mc 12, fill 8; u10 mc 9, 14; u12 mc 3; u13 fill 9 · CTSRev u1 mc 18; u2 mc 1; u3 mc 2, 4; u4 mc 11; u10 mc 17; u15 mc 9, 10 · CTSRomans u1 mc 1, 12, 19; u5 mc 3; u9 fill 7; u10 mc 3, 6, 10, 11, 12, sa 2, 4, fill 5 · CTSWR u1 mc 18; u8 fill 2.
- **gran prèt → granprèt** (22): CTS u2 mc 16, 20; u4 mc 16 · CTSActs u2 mc 13; u4 mc 4, fill 1; u9 mc 11, 14, 15, sa 6; u10 fill 1 · CTSBibleCharacters u5 mc 12 · CTSJohn u11 mc 14, sa 10 · CTSLOC u1 mc 15, 20; u8 mc 1, 2, fill 1 · CTSNT u1 mc 17; u5 mc 20 · CTSPM u3 mc 5.
- **bèje → gadò** (74): CTS u6 fill 1; u7 mc 17, sa 7, fill 7; u10 mc 14, 18; u13 mc 19 · CTS1Peter u6 mc 19, 20, sa 9, fill 10; u12 mc 4, fill 2 · CTSActs u9 mc 15 · CTSBibleCharacters u11 mc 7, 10, 12–17, sa 5–8, fill 4–7 · CTSCG u2 mc 19, fill 9; u7 mc 11, 19, sa 7 · CTSCS u12 mc 5 · CTSDeaconFamilyMinistry u3 mc 14, fill 10; u4 sa 7 · CTSEvangelism u1 mc 18 · CTSHermeneutics u1 mc 17 · CTSLOC u1 mc 14, sa 7; u6 mc 10, fill 5; u10 mc 8, 13 · CTSPM u1 mc 2, 4, 5, 6, 8, 11, 13, 18, sa 1, 3, 4, 7, fill 1, 2, 4, 6; u2 mc 20; u3 sa 10; u9 mc 1, 20, sa 1, 10; u12 mc 19 · CTSParables u9 fill 2; u11 mc 20; u15 mc 18 · CTSWR u1 mc 19. (Leave verb uses "bèje" = to shepherd.)
- **millennium** (20): CTSST u10 mc 5, 6, 7, 11, 18, sa 5, 6, 7, 10, fill 5, 6, 7 (milyen-) · CTSNT u12 mc 16, 20, sa 1, 8, 10, fill 4 (milenè) · check CTSLOC u10 mc 18 and CTSRomans u8 mc 18 (milenè — may mean "a thousand years").
- **Èmenetik spelling** (17): CTSHermeneutics u1 sa 10; u2 mc 4, sa 10; u3 sa 10; u5 sa 1; u10 mc 1, 4, 8, 17, 18, 19, sa 3, 6, 7, 10, fill 1, 8.
- **Day of Atonement → Gran Jou Padon an** (12): CTS u2 mc 7, sa 6, fill 8, 10; u13 mc 8 · CTSActs u1 mc 7 · CTSJosh u3 mc 9 · CTSPsalms u3 mc 19 · CTSRE u5 mc 12; u8 mc 10; u9 mc 11 · CTSRev u2 mc 5.
- **sèmon → prèch** (7): CTSDeaconFamilyMinistry u5 mc 11 · CTSMissions u3 mc 2 · CTSParables u1 mc 4; u14 mc 1, 2 · CTSRadical u4 mc 11, 20.
- **Hadès** (4): CTSCG u2 mc 10 · CTSMatt u9 mc 8, sa 5 · CTSMissions u6 mc 2.
- **Pannkòt / pannkotis** (4): CTS u12 mc 6, fill 6 · CTSST u9 mc 10, sa 9.
- **Pitit Lòm** (3): CTSJohn u2 mc 16; u9 mc 3 · CTSParables u6 mc 20.
- **Gran Komisyon** (3): CTSNT u2 mc 19, sa 9, fill 10.
- **pwogram (track)** (3): CTSPM u12 mc 10, 15, fill 3 — check the context first; the English may mean "course/path" rather than the degree track.
- **Dènye Soupe** (2): CTSMatt u12 mc 3, sa 2.
- **Twòn Mizèrikòd** (1): CTS u2 sa 5.
- **Pèsòn (Trinity)** and **Kote ki apa (nèt) pou Bondye a**: not scanned automatically (the words also have ordinary senses); check while aligning the courses above.

## How this was done

Scripts are not kept in the repository. The pass dumped every Kreyòl lesson
block with its English, counted the renderings for each English term, then
applied exact, rule-based replacements only where the English block contained
the term in question (for example, *Pèsonn → Pèsòn* only in blocks whose
English says "Person"). Each edited file was checked against `git show HEAD:`
for unchanged ids, block count, HTML tags and non-Kreyòl fields, and
`tools/prose-baseline.mjs record` was re-run.

## 5. Answer-key follow-ups from the second-reader review (1 Dec 2026)

The second-reader review fixed the public question text and lessons (commit
9a183d5). The matching answer keys live in the private `assessment-keys` repo
(branch `creole-ht-keys-review`), changed with `tools/fix-questions.mjs`. Only
Kreyòl (`ht`) values of `why`, `model`, `answer`, `accept` and `keywords`
changed; English and the other languages are untouched, so no translation
status moved. When a term changed, the old form stays in fill `accept` and
short-answer `keywords` beside the new one (the grader ignores accents, so
unaccented copies were not added).

156 questions changed, by group:

- **A — Bib La names** (75): Noye → Noe, Sirus → Siris, Joèl → Jowèl,
  Abakouk → Abakik, Kantik Salomon → Chante Salomon, Ipop → Ipòn,
  Obadya → Abdias, Nawoum → Nawoun, Lamentasyon → Plenn (the book, CTS u10
  only; *lamantasyon* as a kind of psalm stays), Sil la → Sila a, prins →
  prens, prech → prèch, luil → lwil. The six names were scanned in every
  course, so CTSGenesis, CTSPent, CTSPT, CTSIslam, CTSLA, CTSRomans, CTSApol and
  CTSBibleCharacters keys changed too. Fill answers now Siris (CTS u6), Jowèl
  (CTSCH u1), Abakik (CTSApol u4, CTSLA u9, CTSRomans u1), Noe (CTSPT u2).
- **B** (19): CTSActs u5 fill 1 → Ene; CTSBibleCharacters u7 fill 1 → pèz
  rezen (kivèt kept); CTSActs Korey → Kònèy, Joppe → Jope, Agrikas → Agripas,
  Felis → Feliks, Damak → Damas; CTSHermeneutics u3–u5 sèk → sèkt (cult;
  *sèk* = dry in u9 left alone); CTSActs u7 sa 6 Mòn Mas, «Dye Moun pa Konnen
  an»; CTSLOC u4 rezo → rekòt (harvest).
- **C** (20): CTSRomans u3 fill 5 → Twòn Mizèrikòd la (also mc 5 why and sa 3
  model/keywords); CTSBible u2 mc 6 lach → Bwat Kontra a; CTSMissions pesonn →
  pèsonn, ordinè → òdinè, estrawòdinè → ekstraòdinè; CTSApol vòlò → vòlè in
  u4 sa 3 and u7 mc 9, sa 4, sa 9 (mc 19 was already right).
- **D** (3): CTSHS u4 Samsonn → Samson (fill 5 answer; samsonn kept).
- **E** (9): CTSRev u1 -milenyèl → -milenyalis in why/models, added to sa 5
  keywords and fill 8 accept; CTSGalatians u4 fill 7 → 430 ane; CTSParables
  u14 fill 4 accepts Jezi Kri.
- **F** (5): CTSRE u2 MWEN SE, u5 Neyemi; CTSRadical u13 kapstòn → Inite Final;
  CTSEvanPreach u10 fill 3 accepts atansyon / fè atansyon.
- **G** (25): CTSCS eksilye → sekilye; pesonn → pèsonn in CTSCS and CTSLA;
  CTSWR u7 fill 10 accepts travay, sa.

Checked and already right, so skipped: CTS u6 mc 4–5 (dirèktè lalwa), mc 9
(Edon); CTS u12 fill 6, fill 8, mc 9; CTS u8 mc 9, mc 15, fill 10; CTS u1
mc 19, fill 5; CTSNT u2 mc 3; CTSCH u3 mc 5, fill 7; CTSCH u9 mc 8, mc 11;
CTSPM u3 fills; CTSJohn u2 mc 15, u10 mc 10; CTSRomans u6 mc 13; CTSMatt u7
fill 10 (obeyisans fits); CTSGenesis u6 mc 17; CTSParables u10 fill 1;
CTSGalatians u10 mc 12; CTSCults u4 mc 12; CTSAL u4 mc 2, fill 2, u6 mc 6;
CTSRadical u4 mc 13. Nothing to change (old wording not in the keys):
CTSPent u4 «Li janm anreta», CTSRE u1 ridó and u6 «pa gen menas ankò»,
CTSActs u10 sèk, CTSHermeneutics u1, CTSLOC u8 Eròd and fill 9 (fills have
no explanation), CTSActs u7 mc 14 and CTSMissions u3 mc 3 (no explanation
stored), Josephus/Jozefis in CTSActs and CTSLOC.
