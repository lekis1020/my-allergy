-- Relevance verdicts from the Jev relevance gate (src/lib/relevance).
--
-- New papers are judged at ingest and out-of-scope ones are never inserted
-- into papers, so there is no FK to papers. Legacy rows that predate the gate
-- are judged by the backfill-relevance job. An out_of_scope verdict hides the
-- paper from every anon read path (feed, detail, sitemap, and the search /
-- agora RPCs, which are SECURITY INVOKER) without deleting any data. An
-- operator overrides a verdict by editing its row.
--
-- Revert: drop "In-scope papers are viewable by everyone" and restore
-- "Papers are viewable by everyone" ON papers FOR SELECT USING (true).
CREATE TABLE IF NOT EXISTS paper_relevance (
  pmid                   TEXT        PRIMARY KEY,
  verdict                TEXT        NOT NULL CHECK (verdict IN ('in_scope', 'out_of_scope')),
  allergy_p              REAL        NOT NULL CHECK (allergy_p BETWEEN 0 AND 1),
  clinical_immunology_p  REAL        NOT NULL CHECK (clinical_immunology_p BETWEEN 0 AND 1),
  model                  TEXT        NOT NULL,
  judged_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE paper_relevance ENABLE ROW LEVEL SECURITY;

-- Anon must be able to read verdicts: the papers policy below runs its
-- subquery as the caller. Writes go through the service role, which bypasses
-- RLS.
DROP POLICY IF EXISTS "Paper relevance is viewable by everyone" ON paper_relevance;
CREATE POLICY "Paper relevance is viewable by everyone"
  ON paper_relevance FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Papers are viewable by everyone" ON papers;
DROP POLICY IF EXISTS "In-scope papers are viewable by everyone" ON papers;
CREATE POLICY "In-scope papers are viewable by everyone"
  ON papers FOR SELECT
  USING (NOT EXISTS (
    SELECT 1 FROM paper_relevance r
    WHERE r.pmid = papers.pmid AND r.verdict = 'out_of_scope'
  ));
