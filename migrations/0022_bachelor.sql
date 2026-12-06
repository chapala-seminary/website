-- Whether the student holds a bachelor's degree (Dr. Cook, 5 Dec 2026): asked,
-- not required, at registration, so CTS learns how many master's students
-- have one before deciding anything. 'yes' | 'no' | NULL (not answered).
-- No document is collected. Rollback: leave the column (nothing else reads it).
ALTER TABLE students ADD COLUMN bachelor TEXT;
