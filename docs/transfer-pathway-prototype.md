# Institutional transfer pathway (experimental)
This branch is a generic, inactive prototype. No external partner is represented as approved. No private negotiating documents or student data belong in this public repository.

## Next steps before any integration
1. Obtain institutional approval of course equivalencies, credit values, evidence and admissions conditions; store a versioned plan, initially draft. Resolve official CTS catalog codes using worker/awards.js and catalog.json. Allow several CTS courses to map to one partner requirement. Do not assume a course count equals a credit count.
2. Keep this pathway separate from the existing cert/assoc/thm/mdiv enrollment and award rules. Never change a student's original completion level. Use a separate opt-in record only when approved.
3. Establish a server-authenticated evidence adapter against D1; distinguish prior course completion from the actual assessment and integrity requirements. Require explicit staff verification where appropriate. Never accept browser-supplied verified flags. Define unique student and plan-version scope and immutable evidence audit trail.
4. Build a staff-only beta preview with synthetic students, progress, pending requirements, and a draft CTS transcript; do not issue partner credits or partner degrees. External sharing requires consent and institutional authorization.
5. After approved plan is available: verify multiple-course mappings, electives, duplicate or overlapping courses, prior completions, track changes, authorization, language parity, transcript accuracy and existing degree regression tests. Integrate isolated tests into normal test/run-tests.sh after review.
6. No merge/deploy or public launch until normal owner approval and signed/approved institutional arrangements. Separate any partner-hosted platform, licensing, finances or support arrangements from this transfer pathway.

## Run isolated tests
`node --test test/transfer-pathway.test.mjs`

This prototype deliberately does not implement authentication, persistent records, a website page, credit issuance, or a complete articulation schedule. The review-ready flag is for staff review only.
