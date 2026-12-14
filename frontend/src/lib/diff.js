/**
 * Turn a unified diff into { original, modified } text for Monaco's side-by-side DiffEditor.
 * Only hunk content is shown (context + removed on the left, context + added on the right).
 */
export function parseUnifiedDiff(patch = "") {
  const original = [];
  const modified = [];
  for (const line of patch.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ")) continue;
    if (line.startsWith("@@")) {
      if (original.length) {
        original.push("");
        modified.push("");
      }
      continue;
    }
    if (line.startsWith("+")) modified.push(line.slice(1));
    else if (line.startsWith("-")) original.push(line.slice(1));
    else if (line.startsWith("\\")) continue;
    else {
      const text = line.startsWith(" ") ? line.slice(1) : line;
      original.push(text);
      modified.push(text);
    }
  }
  return { original: original.join("\n"), modified: modified.join("\n") };
}

export function languageFor(path = "") {
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx") || path.endsWith(".mjs")) return "javascript";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".md")) return "markdown";
  return "plaintext";
}
