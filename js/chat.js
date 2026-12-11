import sqlite3InitModule from "../vendor/sqlite-wasm/index.mjs";
import { extractiveAnswer, REFUSAL, search } from "./rag.js";

const panel = document.querySelector("#course-chat");
const launcher = document.querySelector("#course-chat-launcher");
const closeButton = document.querySelector("#course-chat-close");
const form = document.querySelector("#course-chat-form");
const input = document.querySelector("#course-chat-input");
const transcript = document.querySelector("#course-chat-messages");
const status = document.querySelector("#course-chat-status");

let dbPromise;
let lastOpener;

function loadDatabase() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const [response, sqlite3] = await Promise.all([
        fetch(new URL("../data/academy.db", import.meta.url)),
        sqlite3InitModule(),
      ]);
      if (!response.ok) throw new Error("The course knowledge base could not be loaded.");

      const bytes = new Uint8Array(await response.arrayBuffer());
      const db = new sqlite3.oo1.DB();
      const pointer = sqlite3.wasm.allocFromTypedArray(bytes);
      db.onclose = {
        after: () => sqlite3.wasm.dealloc(pointer),
      };
      try {
        const resultCode = sqlite3.capi.sqlite3_deserialize(
          db.pointer,
          "main",
          pointer,
          bytes.byteLength,
          bytes.byteLength,
          0,
        );
        db.checkRc(resultCode);
        return db;
      } catch (error) {
        db.close();
        throw error;
      }
    })();
  }
  return dbPromise;
}

function appendMessage(className, text) {
  const message = document.createElement("article");
  message.className = "chat-message " + className;
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  message.append(paragraph);
  transcript.append(message);
  return message;
}

function sourceHref(hit) {
  const code = String(hit.doc_id || "").match(/(?:^|\/)([A-Z]{3}-\d{3})\.md$/i)?.[1];
  if (code) return "#course-" + code.toLowerCase();
  if (/campuses\.md$/i.test(hit.doc_id || "")) return "#campuses";
  return "#faq";
}

function appendSources(hits) {
  if (!hits.length) return;
  const section = document.createElement("section");
  section.className = "chat-sources";
  const heading = document.createElement("h4");
  heading.textContent = "Sources";
  const list = document.createElement("ul");
  for (const hit of hits) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = sourceHref(hit);
    link.textContent = hit.title + " · " + hit.section;
    item.append(link);
    list.append(item);
  }
  section.append(heading, list);
  transcript.append(section);
}

function openPanel(query = "", opener = null) {
  lastOpener = opener || launcher;
  panel.hidden = false;
  launcher.setAttribute("aria-expanded", "true");
  if (query) input.value = query;
  input.focus();
  if (query) form.requestSubmit();
}

function closePanel() {
  panel.hidden = true;
  launcher.setAttribute("aria-expanded", "false");
  lastOpener?.focus();
}

async function answerQuestion(question) {
  const cleanQuestion = question.trim();
  if (!cleanQuestion) {
    status.textContent = "Type a question about a course, fee, campus or policy.";
    input.focus();
    return;
  }

  appendMessage("chat-message-user", cleanQuestion);
  input.value = "";
  form.querySelector("button[type='submit']").disabled = true;
  status.textContent = "Looking through the course information…";

  try {
    const db = await loadDatabase();
    const hits = search(db, cleanQuestion, 3);
    const answer = extractiveAnswer(hits);
    const response = appendMessage(
      hits.length ? "chat-message-assistant" : "chat-message-assistant chat-message-refusal",
      answer || REFUSAL,
    );
    response.querySelector("p").classList.add("chat-answer");
    appendSources(hits);
    status.textContent = hits.length
      ? "Answer based on the course knowledge base."
      : "No matching course information was found.";
    transcript.scrollTop = transcript.scrollHeight;
  } catch (error) {
    appendMessage("chat-message-assistant chat-message-refusal", REFUSAL);
    status.textContent = "The course assistant is unavailable right now.";
    console.error(error);
  } finally {
    form.querySelector("button[type='submit']").disabled = false;
    input.focus();
  }
}

launcher.addEventListener("click", () => openPanel("", launcher));
closeButton.addEventListener("click", closePanel);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  answerQuestion(input.value);
});

document.addEventListener("click", (event) => {
  const openButton = event.target.closest("[data-open-chat]");
  const askCourseButton = event.target.closest("[data-ask-course]");
  if (!openButton && !askCourseButton) return;
  event.preventDefault();
  const opener = openButton || askCourseButton;
  openPanel(askCourseButton?.dataset.askCourse || "", opener);
});

document.addEventListener("course-assistant:ask", (event) => {
  openPanel(String(event.detail || ""), launcher);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !panel.hidden) closePanel();
});
