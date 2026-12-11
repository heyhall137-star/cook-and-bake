import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

const root = fileURLToPath(new URL("../", import.meta.url));
const kbDir = path.join(root, "kb");
const coursesPath = path.join(root, "data", "courses.csv");
const outputPath = path.join(root, "data", "academy.db");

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
  if (quoted) throw new Error("The courses CSV has an unterminated quoted field.");
  if (rows.length < 2) throw new Error("The courses CSV has no course rows.");

  const headers = rows[0].map((header, index) =>
    index === 0 ? header.replace(/^\uFEFF/, "") : header,
  );
  return rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(
        "CSV row " + (index + 2) + " has " + values.length +
        " fields; expected " + headers.length + ".",
      );
    }
    return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
  });
}

async function markdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await markdownFiles(absolutePath)));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) files.push(absolutePath);
  }
  return files.sort();
}

function splitMarkdown(source, relativePath) {
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const titleLine = lines.find((line) => /^#\s+\S/.test(line));
  if (!titleLine) throw new Error("Missing document title in kb/" + relativePath);
  const title = titleLine.replace(/^#\s+/, "").trim();
  const chunks = [];
  let section = null;
  let body = [];

  const saveChunk = () => {
    if (section === null) return;
    const text = body.join("\n").trim();
    if (text) {
      const normalizedPath = relativePath.split(path.sep).join("/");
      chunks.push({
        docId: normalizedPath,
        title,
        section,
        body: text,
        url: "kb/" + normalizedPath,
      });
    }
  };

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      saveChunk();
      section = heading[1].trim();
      body = [];
    } else if (section !== null) {
      body.push(line);
    }
  }
  saveChunk();
  return chunks;
}

const coursesCsv = await readFile(coursesPath, "utf8");
const courseRows = parseCsv(coursesCsv);
const documents = await markdownFiles(kbDir);
if (documents.length === 0) throw new Error("No Markdown files found in kb/.");
const chunks = [];
for (const absolutePath of documents) {
  const relativePath = path.relative(kbDir, absolutePath);
  const source = await readFile(absolutePath, "utf8");
  chunks.push(...splitMarkdown(source, relativePath));
}

const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB();
try {
  db.exec([
    "PRAGMA journal_mode = DELETE;",
    "CREATE VIRTUAL TABLE chunks USING fts5(" +
      "doc_id UNINDEXED, title, section, body, url UNINDEXED, " +
      "tokenize='porter unicode61');",
    "CREATE TABLE courses (" +
      "code TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, " +
      "level TEXT, weeks INTEGER, fee INTEGER NOT NULL, campus TEXT, image TEXT, " +
      "schedule TEXT, summary TEXT, learn TEXT, allergens TEXT, bring TEXT, " +
      "intakes TEXT, class_size INTEGER);",
  ]);

  const insertChunk = db.prepare(
    "INSERT INTO chunks (doc_id, title, section, body, url) VALUES (?, ?, ?, ?, ?)",
  );
  try {
    db.transaction(() => {
      for (const chunk of chunks) {
        insertChunk.bind([
          chunk.docId, chunk.title, chunk.section, chunk.body, chunk.url,
        ]).stepReset();
      }
    });
  } finally {
    insertChunk.finalize();
  }

  const insertCourse = db.prepare(
    "INSERT INTO courses (" +
      "code, title, category, level, weeks, fee, campus, image, schedule, " +
      "summary, learn, allergens, bring, intakes, class_size" +
    ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  try {
    db.transaction(() => {
      for (const course of courseRows) {
        insertCourse.bind([
          course.code,
          course.title,
          course.cat,
          course.level,
          Number(course.weeks),
          Number(course.fee),
          course.campus,
          course.img,
          course.when,
          course.summary,
          course.learn,
          course.allergens,
          course.bring,
          course.intakes,
          Number(course.class_size),
        ]).stepReset();
      }
    });
  } finally {
    insertCourse.finalize();
  }

  const queries = ["refunds", "nut allergy macaron", "Bukit Timah parking"];
  for (const query of queries) {
    const hit = db.selectObject(
      "SELECT title, section, url FROM chunks " +
      "WHERE chunks MATCH ? ORDER BY bm25(chunks) LIMIT 1",
      query,
    );
    if (!hit) throw new Error('Search query returned no hit: "' + query + '"');
    console.log(
      'Top hit for "' + query + '": ' + hit.title + " — " + hit.section +
      " (" + hit.url + ")",
    );
  }

  const exported = sqlite3.capi.sqlite3_js_db_export(db);
  await writeFile(outputPath, exported);
} finally {
  db.close();
}

console.log(
  "Built data/academy.db: " + chunks.length + " chunks from " +
  documents.length + " Markdown files and " + courseRows.length + " courses.",
);

