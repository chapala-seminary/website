# Tamil term table — draft for a native reader (#474, #631 item 8)

Status: **draft, 24 Dec 2026.** Nothing on this page has been applied. A
native Tamil reader picks one rendering per term; Robert (or the next session
with access to `assessment-keys`) then changes lessons, public question files
and keys together, so a student's answer keeps matching its key.

How to read the counts: raw hits of the Tamil string in
`src/content/lessons/` and `src/content/units-public/` (question text) on
beta `2663d117`. Keys were not counted. A hit is not always wrong — the notes
say where the same Tamil word is correct.

| # | English term (CTS meaning) | Tamil now (hits: lessons / questions) | Problem | Options for the reader | Where most |
|---|---|---|---|---|---|
| 1 | **Apologetics** (reasoned defence of the faith, 1 Pet 3:15) | மன்னிப்பியல் (19 / 7); விசுவாசப் பாதுகாப்பியல் (5 / 2); தற்காப்பு (about 8, lessons) | மன்னிப்பு = "forgiveness, saying sorry": the word reads as "the study of apologising". | **விசுவாசப் பாதுகாப்பியல்** (already in Systematic Theology); or கிறிஸ்தவ நியாயவாதம் | Islam, Apologetics, ST |
| 2 | **Incarnation** (the Word became flesh, John 1:14) | அவதார- (28 / 18); மாம்சமா- (109 / 41) | அவதாரம் is the Hindu word for a god's repeated descents (avatar). Most CTS text already follows John 1:14 (மாம்சமாகி). | **மாம்சமாகுதல்** (from John 1:14, Old Version); or மனுஷ அவதாரம் if Tamil churches the reader knows say that | ST II, Life of Christ, Church History |
| 3 | **canon** (the list of books of Scripture) | நியதி (82 / 58); திருமுறை (10 / 8) | நியதி = "rule". It is **right** for church canons (rules), e.g. Anglican and Reformed church law; wrong for the canon of Scripture. Each hit needs its context read. | **திருமுறை** / வேதாகமத் திருமுறை for the books; keep நியதிகள் for church rules | How We Got the Bible (22 / 29), Apologetics, Anglican 2, Hermeneutics |
| 4 | **evangelicals** (Bible-believing Protestants) | சுவிசேஷகர்(கள்) (172 / 60); சுவிசேஷ கிறிஸ்தவர்கள் (60 / 1) | சுவிசேஷகர் = "evangelist(s)". It is **right** for evangelists and for the four Gospel writers (John, Evangelism); wrong for "evangelicals". | **சுவிசேஷ கிறிஸ்தவர்கள்** (as ST II already has); adjective சுவிசேஷ stays | Evangelism, Anglican 4, Pentecostal 1 and 5, John |
| 5 | **ordination / to ordain** | அபிஷேகம் (about 100 for "ordination"); நியமனம் (99 / 61); குருப்பட்டம் (34 / 4) | அபிஷேகம் = "anointing"; right for anointing with oil or the Spirit, wrong as the name of the rite. குருப்பட்டம் suits Anglican priesthood but not Baptist or Pentecostal ordination. | **ஊழிய நியமனம்** in core courses and free-church electives; **குருப்பட்டம்** in the Anglican electives (a reader may prefer குருத்துவ அபிஷேகம் there) | Wesleyan 4, Anglican 4, Wesleyan 1, Reformed 4, Baptist 3 |
| 6 | **"Scripture interprets Scripture"** | வேதவசனம்(ே) வேதவசனத்தை விளக்குகிறது (16 / 14) | வேதவசனம் = "a verse"; it reads "a verse explains a verse". The principle is the whole Bible explaining itself. | **வேதமே வேதத்தை விளக்குகிறது**; or வேதாகமமே வேதாகமத்தை விளக்குகிறது | Hermeneutics (15 / 13) |
| 7 | **Thirty-Nine Articles** | சரத்துகள் (147 / 45, almost all Anglican 2); சமயக் கட்டுரைகள் (38 / 2); விசுவாசக் கோட்பாடுகள் (16 / 1); கட்டுரைகள், உறுப்புகள், விசுவாச அறிக்கைகள் (a few each) | Five names for one document; a student can think they are different texts. | One name, e.g. **முப்பத்தொன்பது சமயச் சரத்துகள்** (keeps Anglican 2's majority word) or the name Tamil Anglican (CSI) churches use; first use in each course adds "(Thirty-Nine Articles)" | Anglican 1–5, Reformed 1 |
| 8 | **archdeacon** | தலைமை உதவிக்குரு (17 / 3); ஆர்ச்டீக்கன் (4 / 2) | தலைமை உதவிக்குரு reads "chief assistant priest / chief deacon"; an archdeacon is a senior priest with oversight for the bishop. Two names for one office. | The CSI/Anglican usage the reader knows; else **ஆர்ச்டீக்கன்** with a one-time gloss | Anglican 4 (15 / 3), Anglican 1 and 3 |
| 9 | **amillennial** (the thousand years = Christ's present reign) | ஆயிரவருட (அரசாட்சி / ஆட்சி) இல்லை (questions: 2) | Names one millennial view by what it denies; the other views get neutral names. **Core-course neutrality rule.** | **அ-ஆயிரவருடக் கொள்கை** (NT Survey 12's wording). Lessons fixed in #883 (Matthew 11). Left: `units-public/CTSMatt/11.json` (one question) and `units-public/CTSElecPC2/3.json` (one answer option), with their keys. ST II 12 and Revelation 14 follow their English and stay. | Matthew 11, Pentecostal 2 unit 3 |

## Also for the native reader (from the handoff, #875)

- NT Survey Unit 10, block b051: Philippians 1:1 renders "deacons" as
  உபதேசிகள் ("teachers").
- Bible quotations against the Old Version (the flagged lists are in each
  Tamil pull request, #825–#846, #866).
- Tamil exam-question wording (lives with the keys).

## How to apply, once the reader has chosen

1. One pull request per term (or one batch), lessons + `units-public` + keys
   together; keys PR merged immediately before the website PR (builds read
   keys `main`).
2. Read each hit in context: rows 3, 4 and 5 have correct uses of the same
   word that must stay.
3. Bible quotations stay as the Old Version has them, even where they use a
   word changed elsewhere.
4. Terms that touch doctrine (rows 5 and 9) are for Dr. Cook to see before
   they go in.
