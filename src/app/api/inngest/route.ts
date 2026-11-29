import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import {
  syncJournalFn,
  syncAllFn,
  backfillJournalFn,
  backfillAllFn,
  onDemandEnrichFn,
  generateTrendingAnalysisFn,
  generateGeographyInsightsFn,
  backfillCitationsFn,
  embedPapersFn,
  backfillTopicsFn,
  backfillJevTopicsFn,
  buildWeeklyTrendingFn,
  backfillRelevanceFn,
} from "@/lib/inngest/functions";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    syncJournalFn,
    syncAllFn,
    backfillJournalFn,
    backfillAllFn,
    onDemandEnrichFn,
    generateTrendingAnalysisFn,
    generateGeographyInsightsFn,
    backfillCitationsFn,
    embedPapersFn,
    backfillTopicsFn,
    backfillJevTopicsFn,
    buildWeeklyTrendingFn,
    backfillRelevanceFn,
  ],
});
