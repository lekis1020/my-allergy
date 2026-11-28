import type { PubMedArticle } from "@/lib/pubmed/types";

type FixtureFields = Pick<PubMedArticle, "pmid" | "title" | "abstract" | "keywords" | "meshTerms">;

function article(fields: FixtureFields): PubMedArticle {
  return {
    ...fields,
    authors: [],
    journalTitle: "Expert Review of Clinical Immunology",
    journalAbbreviation: "Expert Rev Clin Immunol",
    volume: null,
    issue: null,
    pages: null,
    publicationDate: "2026-01-01",
    epubDate: null,
    doi: null,
    publicationTypes: ["Journal Article"],
  };
}

export const outOfScope = article({
  pmid: "43102821",
  title: "Rethinking Levothyroxine-treated hypothyroidism through a phenotype-based framework for patients.",
  abstract:
    "Levothyroxine (LT4) monotherapy is the standard treatment for hypothyroidism, as it effectively normalizes serum thyrotropin (TSH), restoring biochemical euthyroidism. Its clinical success fostered the perception that the major therapeutic challenges of hypothyroidism have been largely solved. However, approximately 15-20% of LT4-treated patients have residual symptoms of hypothyroidism, or develop symptoms of hyperthyroidism, despite biochemical euthyroidism. This discrepancy highlights the paradox of LT4-based therapy and raises concerns regarding the use of TSH as a universal marker of therapy efficacy. After a targeted search of PubMed/MEDLINE for evidence available up to October 2026, we reviewed the physiological basis and clinical evidence underlying the paradox of LT4 monotherapy, including among covered area tissue-specific thyroid hormone homeostasis, limitations of serum TSH, persistent symptoms, and LT4/LT3 combination therapy. This review highlights the need for a broader interpretation of the patients with hypothyroidism, treated with LT4. By integrating biochemical, clinical and individual vulnerabilities, we propose a phenotype-oriented classification framework providing a conceptual blueprint for precision medicine in hypothyroidism. Rather than aiming solely for central TSH compensation, this multi-dimensional approach shifts the focus toward restoring tissue-level euthyroidism, evolving standard care into a personalized therapeutic model tailored to the patients' specific needs.",
  keywords: [
    "LT4",
    "T3",
    "T4",
    "TSH",
    "clinical euthyroidism",
    "hypothyroidism",
    "peripheral responseless",
    "persistent symptoms",
    "phenotypes",
  ],
  meshTerms: [],
});

export const inScope = article({
  pmid: "38591129",
  title: "Basophil activation test in the food allergy clinic: its current use and future applications.",
  abstract:
    "The basophil activation test (BAT) has shown evidence of high sensitivity and high specificity to support the diagnosis of IgE-mediated allergy. It is a functional test that uses live cells analyzed by flow cytometry and thus needs to be performed within 24h of blood collection. BAT has shown to be reproducible and reliable when tested in a clinical diagnostic laboratory with standardized protocols and flow cytometry settings. In this review, we summarize the evidence to support clinical use of BAT and the next steps required for clinical implementation for an improve clinical care for patients with suspected IgE-mediated food allergy. BAT has recently been included in Clinical Guidelines of Food Allergy Diagnosis and its implementation in clinical practice depends largely on availability. Proposed clinical applications of the BAT include: distinction between food allergy and asymptomatic IgE sensitization; determination of food allergic status to peanut, tree nuts and seeds in polysensitized children; evaluation of tolerance to baked egg and baked milk in egg and milk allergic children; identification of patients at high-risk of severe allergic reactions; monitoring for spontaneous resolution of food allergy; confirmation of eligibility for specific treatments of food allergy; prediction and monitoring of response to immunomodulatory treatments.",
  keywords: [
    "Basophil",
    "IgE",
    "anaphylaxis",
    "basophil activation test",
    "biomarker",
    "diagnosis",
    "food allergy",
    "prediction",
  ],
  meshTerms: [
    "Humans",
    "Food Hypersensitivity",
    "Basophils",
    "Immunoglobulin E",
    "Basophil Degranulation Test",
    "Flow Cytometry",
    "Allergens",
    "Animals",
    "Sensitivity and Specificity",
  ],
});

export const borderline = article({
  pmid: "43073214",
  title: "Evaluation of dupilumab for the treatment of bullous pemphigoid.",
  abstract:
    "Bullous pemphigoid (BP) is a major autoimmune blistering disease that predominantly affects elderly individuals. It is associated with significant morbidity and treatment-related toxicity. Traditional therapies rely heavily on systemic corticosteroids and immunosuppressants, which are often poorly tolerated. Dupilumab, an IL-4 Rα antagonist targeting type 2 inflammatory pathways, has emerged as a promising non-immunosuppressive therapy for BP following the recent FDA approval based on evidence from the pivotal LIBERTY-BP ADEPT trial. This review evaluates the pharmacological properties, clinical efficacy, and safety profile of dupilumab in BP, contextualized within the evolving therapeutic landscape. We detail key findings from early case series and real-world studies. A comprehensive literature search was conducted, focusing on studies published that evaluated dupilumab in BP and related type 2-mediated dermatoses informing its pharmacology and safety. Dupilumab represents a paradigm shift in BP management, offering targeted, corticosteroid-sparing therapy with a favorable safety profile. Its rapid onset, antipruritic effect, and tolerability in elderly, comorbid populations position it as a frontline therapeutic option. Long-term data and comparative trials will be essential to define its optimal use within future treatment algorithms.",
  keywords: [
    "Autoimmune Blistering Disease",
    "Bullous",
    "Drug-Related Side Effects and Adverse Reactions8",
    "Dupilumab",
    "Interleukin-13",
    "Interleukin-4",
    "Monoclonal Antibodies",
    "Pemphigoid",
    "Type 2 Inflammation",
  ],
  meshTerms: [],
});
