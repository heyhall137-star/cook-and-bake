import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { buildQuery, extractiveAnswer, REFUSAL, search } from "../js/rag.js";

const root = fileURLToPath(new URL("../", import.meta.url));

function parseCsv(source) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
      if (char === "\r" && source[i + 1] === "\n") i += 1;
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value.length > 0)) rows.push(row);
  if (quoted) throw new Error("Golden question CSV contains an unterminated field.");
  const headers = rows.shift().map((header, index) =>
    index === 0 ? header.replace(/^\uFEFF/, "") : header,
  );
  return rows.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] || ""])),
  );
}

function matchesSource(hit, expected) {
  const source = String(hit.doc_id || "").toLowerCase();
  const title = String(hit.title || "").toLowerCase();
  if (expected === "*") return true;
  if (expected.toLowerCase() === "faq") return source.endsWith("faq.md");
  if (expected.toLowerCase() === "policies") return source.endsWith("policies.md");
  if (expected.toLowerCase() === "campuses") return source.endsWith("campuses.md");
  return source.includes(expected.toLowerCase()) || title.includes(expected.toLowerCase());
}

const questions = parseCsv(await readFile(path.join(root, "eval", "golden-questions.csv"), "utf8"));
const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB();
const bytes = new Uint8Array(await readFile(path.join(root, "data", "academy.db")));
const pointer = sqlite3.wasm.allocFromTypedArray(bytes);
db.onclose = { after: () => sqlite3.wasm.dealloc(pointer) };

let passed = 0;
try {
  const rc = sqlite3.capi.sqlite3_deserialize(
    db.pointer, "main", pointer, bytes.byteLength, bytes.byteLength, 0,
  );
  db.checkRc(rc);

  for (const item of questions) {
    const query = buildQuery(item.question);
    const safelyQuoted = !query || /^"[^"]+"(?: OR "[^"]+")*$/.test(query);
    const hits = search(db, item.question, 3);
    const expectedSource = item.expected_source.trim();
    const expectedText = item.must_contain.trim().toLocaleLowerCase("en-SG");
    let matched;

    if (expectedSource === "REFUSE") {
      matched = hits.length === 0 && extractiveAnswer(hits) === REFUSAL;
    } else {
      matched = hits.slice(0, 3).some((hit) => {
        const text = [hit.title, hit.section, hit.body].join(" ").toLocaleLowerCase("en-SG");
        const sourceMatches = expectedSource.split("|").some((source) => matchesSource(hit, source));
        return sourceMatches && (!expectedText || text.includes(expectedText));
      });
    }

    if (safelyQuoted && matched) {
      passed += 1;
    } else {
      const top = hits.slice(0, 3).map((hit) => hit.doc_id + " / " + hit.section).join("; ");
      console.error(
        item.id + " FAIL — " + item.question + " — " +
        (!safelyQuoted ? "unsafe MATCH query" : "top results: " + (top || "(none)")),
      );
    }
  }
} finally {
  db.close();
}

console.log("Score: " + passed + "/" + questions.length);
if (passed !== questions.length) process.exitCode = 1;
