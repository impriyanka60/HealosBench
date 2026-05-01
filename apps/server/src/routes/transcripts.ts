// Append to server index — transcript static serving
// This file is a patch — add this route to apps/server/src/index.ts

import { readFileSync } from "fs";
import { join } from "path";

// Add this route in index.ts:
// app.get("/api/v1/transcripts/:id", (c) => {
//   try {
//     const text = readFileSync(join(DATA_DIR, "transcripts", `${c.req.param("id")}.txt`), "utf-8");
//     return c.text(text);
//   } catch {
//     return c.text("", 404);
//   }
// });
