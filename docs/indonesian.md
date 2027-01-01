# Indonesian (Bahasa Indonesia) — draft language, Certificate level

Added 31 December 2026 at Dr. Cook's direction, for the churches and
missionaries of an Indonesian mission partner. Code `id`, locale `id-ID`, a
dictionary language like Swahili, Portuguese, Tamil and Creole.

**What is here:** the lessons, tests and answer keys of 41 unit courses (all
six unit-based foundation courses among them) and WiseSpeak Preaching, the
seventh; the interface, main pages, certificates, program messages and emails.
DeepSeek drafts, audited by Codex against the Terjemahan Baru and corrected;
no native speaker has reviewed them, and every page says it is a draft.

**What is not here yet** (the pages show the English with the notice):

- textbooks, readings, digests, master's pages, ministry papers and final
  reviews: Indonesian starts at the Certificate level;
- the 25 denominational electives and Language Appreciation: drafted
  (aiba-tasks #313–#315), being audited;
- Defending the Christian Faith in Conversation with Islam: drafted, held until
  a native reader has checked it;
- Counseling, Narrative Preaching and Ethics (single-page courses).

`STARTING_LANGUAGES` in `src/lib/languages.mjs` keeps Indonesian out of the
checks that require everything in every language; `test/indonesian.test.mjs`
says what it must have. Take `id` off that list when the master's level is added.

**Bible text.** Quotations labelled (TB) are the Alkitab Terjemahan Baru,
© Lembaga Alkitab Indonesia, 1974. The page notice credits it. Dr. Cook wrote to
LAI on 31 December 2026 to ask permission and decided not to wait for the
answer. If LAI asks for changes, the quotations are replaced by plain
translations of the NKJV, labelled "(diterjemahkan dari NKJV)".

**Where the drafts are:** aiba-tasks, branch `ht-jobs`, `jobs/id-*`; scripts in
`tools/indonesian`. The packets name the language `ind`, because a packet block
already has an `id`. Word list: `jobs/id-batch-5/ID-GLOSSARY.md`.

    ASSESSMENT_KEYS=../assessment-keys node tools/import-language.mjs --lang id --from <packets> --write
