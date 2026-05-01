import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import type { ClinicalExtraction } from "@healosbench/shared";

const DATA_DIR = join(import.meta.dir, "../../../../data");

export interface DataCase {
  id: string;
  transcript: string;
  gold: ClinicalExtraction;
}

let _cases: DataCase[] | null = null;

export function loadDataset(filter?: string[]): DataCase[] {
  if (!_cases) {
    const transcriptDir = join(DATA_DIR, "transcripts");
    const goldDir = join(DATA_DIR, "gold");

    const files = readdirSync(transcriptDir)
      .filter((f) => f.endsWith(".txt"))
      .sort();

    _cases = files.map((f) => {
      const id = f.replace(".txt", "");
      const transcript = readFileSync(join(transcriptDir, f), "utf-8");
      const gold: ClinicalExtraction = JSON.parse(
        readFileSync(join(goldDir, `${id}.json`), "utf-8")
      );
      return { id, transcript, gold };
    });
  }

  if (filter && filter.length > 0) {
    return _cases.filter((c) => filter.includes(c.id));
  }
  return _cases;
}
