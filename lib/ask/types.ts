// What an answer is made of, the same for fixed and free questions.

import type { Change, SectionId } from "@/lib/dashboard/model";

export type EvidenceCell = { text: string; /** A smaller second line. */ note?: string; change?: Change; /** The figure the row is about. */ strong?: boolean };
/** `text` columns are words and wrap; the others are figures, set to the right. The first column is always words. */
export type EvidenceColumn = { label: string; text?: boolean };
/** The table under an answer. Code fills it from stored rows; nothing a model wrote goes in. */
export type Evidence = {
  title: string;
  /** Unit and period. */
  sub: string | null;
  columns: EvidenceColumn[];
  rows: { cells: EvidenceCell[]; hit?: boolean }[];
  source: string;
  go?: { section: Exclude<SectionId, "top">; label: string };
};

/** Who put the sentences together, which the reader is told. */
export type WrittenBy =
  | "code" // worked out from stored rows
  | "ai"
  | "declined" // a question this service does not answer
  | "none"; // the rows were found, the sentences were not

export type Answer = {
  /** The first sentence is the answer. At most four sentences with `rest`. */
  first: string;
  rest: string;
  evidence: Evidence | null;
  next: string[];
  by: WrittenBy;
};

export type Feedback = "good" | "bad";
