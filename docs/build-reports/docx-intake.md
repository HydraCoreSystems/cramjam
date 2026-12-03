# Word (.docx) syllabus intake

Problem: the picker allowed .docx but `fromFile()` rejected every .doc/.docx with "needs a reader CramJam doesn't have yet".

Change:
* Added `jszip` (pure JS) as a dependency. mammoth was not used.
* `src/core/docx.ts`: `extractDocxText(bytes)` unzips the file, reads `word/document.xml`, turns paragraph ends, line breaks and tabs into whitespace, strips the XML, decodes entities (named and numeric). Throws `DocxError` for a corrupt or non-Word file.
* `src/services/intake.ts`: `.docx` is read via `new File(uri).bytes()` and parsed. Corrupt or empty files return a plain failure message. Legacy `.doc`, `.pptx`, `.key`, `.pages`, `.rtf` keep the existing rejection message.
* No picker, screen or server changes. The server only receives extracted text.

Tests: `src/services/intake.test.ts` (in-memory .docx extraction, corrupt file, syllabus.docx accepted, syllabus.doc and slide formats still rejected).

Verified from a Linux container only: vitest and tsc. Not tried on a device. No TestFlight build, no Apple submission, no merge to main.
