import { readFileSync, writeFileSync } from "node:fs";

// Orval currently JSON-serializes this Blob request. Keep normal JSON requests
// unchanged and make regeneration preserve the existing raw-image contract.
const file = new URL("../api-client-react/src/generated/api.ts", import.meta.url);
const source = readFileSync(file, "utf8");
let fixed = source;
for (const name of ["uploadCommunityPostPhotoBody", "uploadLegacyPhotoBytesBody"]) {
  const wrong = new RegExp(`body\\s*:\\s*JSON\\.stringify\\(\\s*${name}\\s*\\)`);
  const correct = `body: ${name}`;
  if (wrong.test(fixed)) fixed = fixed.replace(wrong, correct);
  else if (!new RegExp(`body\\s*:\\s*${name}`).test(fixed))
    throw new Error("Generated private image transport changed; inspect raw binary handling.");
}
if (fixed !== source) writeFileSync(file, fixed);
