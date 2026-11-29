import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RelevanceJudge, RelevanceScores, RelevanceVerdict } from "@/lib/relevance/decision";
import { inScope, outOfScope } from "@/lib/relevance/__tests__/fixtures";
import { storePapers } from "../store";

const MODEL = "jev-1.14.0";

interface Write {
  table: string;
  rows: Record<string, unknown>[];
}

interface FakeDbState {
  existingPmids?: string[];
  storedVerdicts?: Record<string, RelevanceVerdict>;
  relevanceLookupError?: boolean;
}

function fakeSupabase(state: FakeDbState = {}) {
  const tablesTouched: string[] = [];
  const upserts: Write[] = [];

  const client = {
    from(table: string) {
      tablesTouched.push(table);
      return {
        select: () => ({
          in: async (_column: string, pmids: string[]) => {
            if (table === "papers") {
              const existing = new Set(state.existingPmids ?? []);
              return { data: pmids.filter((p) => existing.has(p)).map((pmid) => ({ pmid })), error: null };
            }
            if (table === "paper_topics") {
              return { data: [], error: null };
            }
            if (state.relevanceLookupError) {
              return { data: null, error: { message: "relation does not exist" } };
            }
            const stored = state.storedVerdicts ?? {};
            return {
              data: pmids.filter((p) => p in stored).map((pmid) => ({ pmid, verdict: stored[pmid] })),
              error: null,
            };
          },
        }),
        upsert: (rows: Record<string, unknown>[]) => {
          upserts.push({ table, rows });
          const result = { data: null, error: null };
          return {
            select: async () => ({
              data: rows.map((row) => ({ id: `id-${row.pmid}`, pmid: row.pmid })),
              error: null,
            }),
            then: (resolve: (value: typeof result) => unknown) => resolve(result),
          };
        },
        delete: () => ({ in: async () => ({ error: null }) }),
        insert: async () => ({ error: null }),
      };
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    tablesTouched,
    upsertedRows: (table: string) => upserts.filter((w) => w.table === table).flatMap((w) => w.rows),
  };
}

function fakeJudge(scoresByPmid: Record<string, RelevanceScores>) {
  return vi.fn<RelevanceJudge>(async (paper) => {
    const scores = scoresByPmid[paper.pmid];
    if (!scores) throw new Error(`Jev API error for PMID ${paper.pmid}: 529 overloaded`);
    return { scores, model: MODEL };
  });
}

const hypothyroidScores = { allergy: 0.04, clinicalImmunology: 0.08 };
const basophilScores = { allergy: 0.97, clinicalImmunology: 0.62 };

describe("storePapers relevance gate", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes only in-scope new papers and records every verdict", async () => {
    const db = fakeSupabase();
    const judge = fakeJudge({ [outOfScope.pmid]: hypothyroidScores, [inScope.pmid]: basophilScores });

    const result = await storePapers(db.client, "journal-1", [outOfScope, inScope], judge);

    expect(db.upsertedRows("papers").map((row) => row.pmid)).toEqual([inScope.pmid]);
    const decisions = db.upsertedRows("paper_relevance");
    expect(decisions).toHaveLength(2);
    expect(decisions).toEqual(
      expect.arrayContaining([
        {
          pmid: outOfScope.pmid,
          verdict: "out_of_scope",
          allergy_p: 0.04,
          clinical_immunology_p: 0.08,
          model: MODEL,
        },
        {
          pmid: inScope.pmid,
          verdict: "in_scope",
          allergy_p: 0.97,
          clinical_immunology_p: 0.62,
          model: MODEL,
        },
      ])
    );
    expect(result).toMatchObject({ inserted: 1, rejected: 1, insertedPmids: [inScope.pmid] });
  });

  it("does not re-judge or write a new paper with a stored out_of_scope verdict", async () => {
    const db = fakeSupabase({ storedVerdicts: { [outOfScope.pmid]: "out_of_scope" } });
    const judge = fakeJudge({});

    const result = await storePapers(db.client, "journal-1", [outOfScope], judge);

    expect(judge).not.toHaveBeenCalled();
    expect(db.upsertedRows("papers")).toEqual([]);
    expect(result).toMatchObject({ inserted: 0, rejected: 1, insertedPmids: [] });
  });

  it("writes a new paper an operator marked in_scope without calling the judge", async () => {
    const db = fakeSupabase({ storedVerdicts: { [outOfScope.pmid]: "in_scope" } });
    const judge = fakeJudge({});

    const result = await storePapers(db.client, "journal-1", [outOfScope], judge);

    expect(judge).not.toHaveBeenCalled();
    expect(db.upsertedRows("papers").map((row) => row.pmid)).toEqual([outOfScope.pmid]);
    expect(result).toMatchObject({ inserted: 1, rejected: 0 });
  });

  it("writes every new paper and never touches paper_relevance when the gate is off", async () => {
    const db = fakeSupabase();

    const result = await storePapers(db.client, "journal-1", [outOfScope, inScope], null);

    expect(db.upsertedRows("papers").map((row) => row.pmid)).toEqual([outOfScope.pmid, inScope.pmid]);
    expect(db.tablesTouched).not.toContain("paper_relevance");
    expect(result).toMatchObject({ inserted: 2, rejected: 0 });
  });

  it("admits a paper and records nothing when the judge fails", async () => {
    const db = fakeSupabase();
    const judge = fakeJudge({});

    const result = await storePapers(db.client, "journal-1", [inScope], judge);

    expect(judge).toHaveBeenCalledOnce();
    expect(db.upsertedRows("papers").map((row) => row.pmid)).toEqual([inScope.pmid]);
    expect(db.upsertedRows("paper_relevance")).toEqual([]);
    expect(result).toMatchObject({ inserted: 1, rejected: 0 });
  });

  it("admits new papers without judging when stored verdicts cannot be read", async () => {
    const db = fakeSupabase({ relevanceLookupError: true });
    const judge = fakeJudge({ [outOfScope.pmid]: hypothyroidScores });

    const result = await storePapers(db.client, "journal-1", [outOfScope], judge);

    expect(judge).not.toHaveBeenCalled();
    expect(db.upsertedRows("papers").map((row) => row.pmid)).toEqual([outOfScope.pmid]);
    expect(db.upsertedRows("paper_relevance")).toEqual([]);
    expect(result).toMatchObject({ inserted: 1, rejected: 0 });
  });

  it("does not re-judge an existing paper that already has a verdict", async () => {
    const db = fakeSupabase({
      existingPmids: [inScope.pmid],
      storedVerdicts: { [inScope.pmid]: "in_scope" },
    });
    const judge = fakeJudge({});

    const result = await storePapers(db.client, "journal-1", [inScope], judge);

    expect(judge).not.toHaveBeenCalled();
    expect(db.upsertedRows("paper_relevance")).toEqual([]);
    expect(result).toMatchObject({ inserted: 0, rejected: 0 });
  });

  it("fail on first sync → judgment stored on next sync", async () => {
    // Sync 1: Jev fails → paper admitted with no paper_relevance row.
    const first = fakeSupabase();
    const failingJudge = fakeJudge({});

    const firstResult = await storePapers(first.client, "journal-1", [outOfScope], failingJudge);

    expect(failingJudge).toHaveBeenCalledOnce();
    expect(first.upsertedRows("papers").map((row) => row.pmid)).toEqual([outOfScope.pmid]);
    expect(first.upsertedRows("paper_relevance")).toEqual([]);
    expect(firstResult).toMatchObject({ inserted: 1, rejected: 0 });

    // Sync 2: paper already in papers, still no verdict → retry judge and store it.
    // out_of_scope means no paper rewrite; the verdict alone hides the row via RLS.
    const second = fakeSupabase({ existingPmids: [outOfScope.pmid] });
    const recoveringJudge = fakeJudge({ [outOfScope.pmid]: hypothyroidScores });

    const secondResult = await storePapers(second.client, "journal-1", [outOfScope], recoveringJudge);

    expect(recoveringJudge).toHaveBeenCalledOnce();
    expect(second.upsertedRows("paper_relevance")).toEqual([
      {
        pmid: outOfScope.pmid,
        verdict: "out_of_scope",
        allergy_p: 0.04,
        clinical_immunology_p: 0.08,
        model: MODEL,
      },
    ]);
    expect(second.upsertedRows("papers")).toEqual([]);
    expect(secondResult).toMatchObject({ inserted: 0, rejected: 1 });
  });
});
