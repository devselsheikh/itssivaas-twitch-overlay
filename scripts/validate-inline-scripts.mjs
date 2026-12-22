import { readFile } from "node:fs/promises";
for (const file of process.argv.slice(2)) {
  const html = await readFile(file, "utf8");
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(Boolean);
  for (const source of scripts) new Function(source);
  console.log(`${file}: ${scripts.length} inline script(s) valid`);
}
