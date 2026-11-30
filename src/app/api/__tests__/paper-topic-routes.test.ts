import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { PaperRow } from "@/lib/papers/transform";

const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], selects: [] as string[] }));

vi.mock("@/lib/supabase/server", () => ({
  createAnonClient: () => ({
    from: (table: string) => {
      if (table === "trending_analysis") {
        return { select: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) };
      }
      let selected = "";
      let rows = [...state.rows];
      const query = {
        select: (columns: string) => { selected = columns; state.selects.push(columns); return query; },
        not: (column: string, operator: string, value: unknown) => {
          if (operator === "is" && value === null) rows = rows.filter((row) => row[column] != null);
          return query;
        },
        neq: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] !== value); return query; },
        gte: (column: string, value: string) => { rows = rows.filter((row) => typeof row[column] === "string" && (row[column] as string) >= value); return query; },
        lte: (column: string, value: string) => { rows = rows.filter((row) => typeof row[column] === "string" && (row[column] as string) <= value); return query; },
        gt: () => query,
        order: () => query,
        limit: () => Promise.resolve({
          data: rows.map((row) => {
            // Model PostgREST projection: the regression must select the column.
            if (/\btopic_tags\b/.test(selected)) return row;
            const { topic_tags: _ignored, ...rest } = row;
            return rest;
          }),
          count: rows.length, error: null,
        }),
        then: (resolve: (result: unknown) => unknown) => resolve({ data: rows, error: null }),
      };
      return query;
    },
  }),
  createServiceClient: () => ({}),
  createServerAuthClient: vi.fn(),
}));

vi.mock("@/lib/papers/social-counts", () => ({
  fetchSocialCounts: vi.fn(async () => new Map()),
  fetchUserSocialState: vi.fn(),
}));

vi.mock("@/components/papers/trending-feed", () => ({ TrendingFeed: vi.fn(() => null) }));
vi.mock("@/components/papers/trending-insights-drawer", () => ({ TrendingInsightsDrawer: () => null }));
vi.mock("@/components/insights/top-first-authors", () => ({ TopFirstAuthors: () => null }));
vi.mock("@/components/insights/first-author-geography", () => ({ FirstAuthorGeography: () => null }));

vi.mock("@/lib/trending/weekly", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/trending/weekly")>();
  return {
    ...actual,
    loadLatestWeeklySnapshot: vi.fn(),
    computeWeeklyTrending: vi.fn(actual.computeWeeklyTrending),
  };
});

import { GET as listPapers } from "../papers/route";
import { GET as defaultTrending } from "../trending/route";
import { computeWeeklyTrending, loadLatestWeeklySnapshot } from "@/lib/trending/weekly";
import { createAnonClient, createServiceClient } from "@/lib/supabase/server";
import TrendingPage from "@/app/trending/page";
import { TrendingFeed } from "@/components/papers/trending-feed";
import { renderToStaticMarkup } from "react-dom/server";

const base: PaperRow = {
  id: "id", pmid: "id", doi: null, title: "Food allergy and anaphylaxis",
  abstract: "Food allergy and anaphylaxis", publication_date: "2026-11-01",
  epub_date: "2026-11-30", volume: null, issue: null, pages: null,
  keywords: ["food allergy"], mesh_terms: ["Anaphylaxis"], topic_tags: null,
  ai_summary: null, citation_count: 10, journal_id: "journal-1", publication_types: null,
  journals: { id: "journal-1", name: "Journal", abbreviation: "J", color: "blue", slug: "j" },
  paper_authors: [],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  state.rows = [
    { ...base, id: "stored", pmid: "stored", topic_tags: ["immunology"] },
    { ...base, id: "null", pmid: "null", topic_tags: null },
    { ...base, id: "empty", pmid: "empty", topic_tags: [] },
    { ...base, id: "others", pmid: "others", topic_tags: ["others"] },
    { ...base, id: "stored-relevant", pmid: "stored-relevant", title: "General study", abstract: "General study", keywords: [], mesh_terms: [], topic_tags: ["asthma"] },
  ];
  state.selects = [];
  vi.mocked(loadLatestWeeklySnapshot).mockReset().mockResolvedValue(null);
  vi.mocked(computeWeeklyTrending).mockClear();
});

afterEach(() => vi.useRealTimers());

describe("paper list and default trending topic contracts", () => {
  it("returns stored arrays and computes only NULL in the list HTTP response", async () => {
    const response = await listPapers(new NextRequest("http://localhost/api/papers?limit=10"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.papers.map((p: { pmid: string; topic_tags: string[] }) => [p.pmid, p.topic_tags])).toEqual([
      ["stored", ["immunology"]], ["null", ["anaphylaxis", "food_allergy"]],
      ["empty", []], ["others", ["others"]], ["stored-relevant", ["asthma"]],
    ]);
    expect(state.selects[0]).toMatch(/\btopic_tags\b/);
  });

  it("filters by keyword signals while returning stored or fallback tags in default trending", async () => {
    const response = await defaultTrending(new NextRequest("http://localhost/api/trending"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.window).toBe("default");
    expect(body.papers.map((p: { pmid: string; topic_tags: string[] }) => [p.pmid, p.topic_tags])).toEqual([
      ["stored", ["immunology"]], ["null", ["anaphylaxis", "food_allergy"]],
      ["empty", []], ["others", ["others"]],
    ]);
    expect(state.selects[0]).toMatch(/\btopic_tags\b/);
  });

  it("uses the same candidate rule and display tags in the server-rendered page", async () => {
    vi.mocked(TrendingFeed).mockClear();
    renderToStaticMarkup(await TrendingPage());
    const papers = vi.mocked(TrendingFeed).mock.calls[0][0].initialPapers;
    expect(papers?.map((p) => [p.pmid, p.topic_tags])).toEqual([
      ["stored", ["immunology"]], ["null", ["anaphylaxis", "food_allergy"]],
      ["empty", []], ["others", ["others"]],
    ]);
  });

  it("currently uses keyword signals for weekly recomputation, irrespective of stored tags", async () => {
    state.rows.push(
      { ...base, pmid: "before", epub_date: "2026-11-29" },
      { ...base, pmid: "last-day", epub_date: "2026-12-06" },
      { ...base, pmid: "after", epub_date: "2026-12-07" },
    );
    const ranked = await computeWeeklyTrending(createAnonClient(), createServiceClient(), new Date("2026-11-30T12:00:00Z"));
    expect(ranked.map((p) => p.pmid).sort()).toEqual(["empty", "last-day", "null", "others", "stored"]);
    expect(state.selects[0]).not.toMatch(/\btopic_tags\b/);
  });

  it("prefers a nonempty weekly snapshot without recomputing, preserving rank deltas", async () => {
    vi.mocked(loadLatestWeeklySnapshot).mockResolvedValue({
      weekStartsOn: "2026-11-23", previousWeekStartsOn: "2026-11-16",
      papers: [{ pmid: "snapshot", rank: 2 }] as never,
      previousRankByPmid: new Map([["snapshot", 5]]),
    });
    const response = await defaultTrending(new NextRequest("http://localhost/api/trending?window=week"));
    const body = await response.json();
    expect(body).toMatchObject({ window: "week", weekStartsOn: "2026-11-23", hasPreviousWeek: true,
      papers: [{ pmid: "snapshot", rank: 2, prev_rank: 5, rank_delta: 3, is_new: false }] });
    expect(computeWeeklyTrending).not.toHaveBeenCalled();
  });

  it.each(["missing", "empty"]) ("recomputes live for a %s snapshot within the ISO week", async (snapshot) => {
    if (snapshot === "empty") vi.mocked(loadLatestWeeklySnapshot).mockResolvedValue({
      weekStartsOn: "2026-11-23", previousWeekStartsOn: null, papers: [], previousRankByPmid: new Map(),
    });
    state.rows.push(
      { ...base, pmid: "before", epub_date: "2026-11-29" },
      { ...base, pmid: "last-day", epub_date: "2026-12-06" },
      { ...base, pmid: "after", epub_date: "2026-12-07" },
    );
    const response = await defaultTrending(new NextRequest("http://localhost/api/trending?window=week"));
    const body = await response.json();
    expect(body.weekStartsOn).toBe("2026-11-30");
    expect(body.hasPreviousWeek).toBe(false);
    expect(body.papers.map((p: { pmid: string }) => p.pmid).sort()).toEqual(["empty", "last-day", "null", "others", "stored"]);
    expect(body.papers.every((p: { prev_rank: number | null; rank_delta: number | null; is_new: boolean }) =>
      p.prev_rank === null && p.rank_delta === null && p.is_new === false)).toBe(true);
    expect(computeWeeklyTrending).toHaveBeenCalledOnce();
  });
});
