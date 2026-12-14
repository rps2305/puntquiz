-- Last change to the content of a quiz; null = never changed since this column exists.
ALTER TABLE "Quiz" ADD COLUMN "editedAt" TIMESTAMP(3);
