# Courses accepted from another school

Dr. Cook asked for this on 31 December 2026. Staff record it at
`/staff/students` → **transfers** beside the student's name.

1. Choose the CTS course the work counts as, name the school, and list the
   courses or certificates accepted. Two outside courses may stand for one CTS
   course: list both.
2. Tick the approval box and press **Accept course**.

What it does:

- The course counts toward the student's program, at the program's level, right
  away. The Th.M. and M.Div. pages say how many of the total were accepted from
  another school.
- At most half of a program's courses may be transfers, rounded down (Dr. Cook,
  31 December 2026): 6 of 12 for the Certificate, 12 of 25 for the Associate,
  7 of 15 for the Th.M., 15 of 30 for the M.Div. The page refuses more. (The
  Certificate has only five places outside the foundation, so five is the most
  that can help there.)
- The seven foundation courses are not offered: every student completes them at
  CTS. Nor is the JTS Transfer Associate, whose courses are fixed.
- No CTS course certificate is issued, no email is sent, and the course is not
  counted in the numbers of courses finished at CTS.
- A student who later completes the course at CTS, at the same level or higher,
  has it as an ordinary CTS course from then on.
- **Withdraw** removes the course from the program total and keeps the dated
  approval. A course since finished at CTS is not touched. The student's own
  browser may go on showing the old total; the server decides a degree.
- A student who moves to a higher program keeps the transfer at the old level.
  Withdraw it and accept it again.

Records: `transfer_credits` (migration 0026) holds the school, the coursework,
who approved it and when; `course_completions` holds the course with source
`transfer`. Both are private student records: never export them to Git.
Code: `worker/transfers.js`. Test: `test/transfers.api.mjs`.
