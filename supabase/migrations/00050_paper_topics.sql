-- Jev multi-label topic classification (src/lib/topics).
--
-- Stores per-PMID topic probabilities and the derived topic_tags so sync and
-- backfill can skip re-judging. papers.topic_tags remains the read path for
-- the feed, cards, graph, and affinity; this table is the durable Jev memory.
-- There is no FK to papers: rejected relevance PMIDs are never classified, and
-- legacy rows are filled by the topics/jev-backfill.requested Inngest job.
--
-- Keyword classifyPaperTopics() remains the fail-open fallback when
-- TYPESAFE_API_KEY is unset or a judgment fails.

CREATE TABLE IF NOT EXISTS paper_topics (
  pmid       TEXT        PRIMARY KEY,
  tags       TEXT[]      NOT NULL,
  scores     JSONB       NOT NULL,
  model      TEXT        NOT NULL,
  judged_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE paper_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Paper topics are viewable by everyone" ON paper_topics;
CREATE POLICY "Paper topics are viewable by everyone"
  ON paper_topics FOR SELECT
  USING (true);

-- Writes go through the service role, which bypasses RLS.
