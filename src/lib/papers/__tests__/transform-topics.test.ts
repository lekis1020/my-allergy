import { describe, expect, it } from "vitest";
import { PAPER_FEED_SELECT, toPaperDto, type PaperRow } from "../transform";

const paper: PaperRow = {
  id: "paper-1", pmid: "43025764", doi: null,
  title: "Food allergy and anaphylaxis", abstract: "Food allergy and anaphylaxis",
  publication_date: null, epub_date: null, volume: null, issue: null, pages: null,
  keywords: ["food allergy"], mesh_terms: ["Anaphylaxis"], topic_tags: ["immunology"],
  ai_summary: null, citation_count: null, journal_id: "journal-1", publication_types: null,
  journals: { id: "journal-1", name: "Journal", abbreviation: "J", color: "blue", slug: "j" },
  paper_authors: [],
};

describe("feed topic tags", () => {
  it("selects stored tags and returns them instead of the keyword classification", () => {
    expect(PAPER_FEED_SELECT).toMatch(/\btopic_tags\b/);
    expect(toPaperDto(paper).topic_tags).toEqual(["immunology"]);
    expect(toPaperDto({ ...paper, topic_tags: null }).topic_tags).toEqual(["anaphylaxis", "food_allergy"]);
  });

  it("preserves an empty stored array and the others bucket", () => {
    expect(toPaperDto({ ...paper, topic_tags: [] }).topic_tags).toEqual([]);
    expect(toPaperDto({ ...paper, topic_tags: ["others"] }).topic_tags).toEqual(["others"]);
  });
});
