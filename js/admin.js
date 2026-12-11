const SIGNUPS_KEY = "cb_signups";
const formatUrl = "signups-format.csv";
const countNode = document.querySelector("#admin-count");
const headersNode = document.querySelector("#signup-headers");
const rowsNode = document.querySelector("#signup-rows");
const exportButton = document.querySelector("#export-signups");
const messageNode = document.querySelector("#admin-message");

let exportColumns = [];
let signups = [];

function parseCsvHeader(text) {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  const columns = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < firstLine.length; index += 1) {
    const char = firstLine[index];
    if (char === '"' && quoted && firstLine[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      columns.push(value.trim());
      value = "";
    } else {
      value += char;
    }
  }
  columns.push(value.trim());
  if (columns.length === 0 || columns.some((column) => !column)) throw new Error("The sign-up export format has an invalid header.");
  return columns;
}

function loadSavedSignups() {
  try {
    const value = localStorage.getItem(SIGNUPS_KEY);
    const parsed = value ? JSON.parse(value) : [];
    if (!Array.isArray(parsed)) throw new Error("Saved sign-ups are not a list.");
    return parsed;
  } catch (error) {
    messageNode.hidden = false;
    messageNode.textContent = `Could not read sign-ups: ${error.message}`;
    return [];
  }
}

function renderTable() {
  headersNode.replaceChildren(...exportColumns.map((column) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = column;
    return th;
  }));
  rowsNode.replaceChildren(...signups.map((signup) => {
    const row = document.createElement("tr");
    for (const column of exportColumns) {
      const cell = document.createElement("td");
      cell.textContent = String(signup[column] ?? "");
      row.append(cell);
    }
    return row;
  }));
  countNode.textContent = `${signups.length} ${signups.length === 1 ? "sign-up" : "sign-ups"} saved on this device.`;
  exportButton.disabled = false;
  if (signups.length === 0 && !messageNode.textContent) {
    messageNode.hidden = false;
    messageNode.textContent = "No sign-ups have been saved in this browser yet.";
  }
}

function csvValue(value) {
  let text = String(value ?? "");
  if (/^[=\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportCsv() {
  const lines = [
    exportColumns.map(csvValue).join(","),
    ...signups.map((signup) => exportColumns.map((column) => csvValue(signup[column])).join(",")),
  ];
  const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "signups-export.csv";
  link.click();
  URL.revokeObjectURL(url);
}

async function startAdmin() {
  try {
    const response = await fetch(formatUrl, { cache: "no-store" });
    if (!response.ok) throw new Error(`Export format request failed (${response.status}).`);
    exportColumns = parseCsvHeader(await response.text());
    signups = loadSavedSignups();
    renderTable();
  } catch (error) {
    countNode.textContent = "Sign-ups could not be loaded.";
    messageNode.hidden = false;
    messageNode.textContent = error.message;
  }
}

exportButton.addEventListener("click", exportCsv);
startAdmin();

