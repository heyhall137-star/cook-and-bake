export const REFUSAL =
  "I can only answer questions about Cook & Bake's courses, schedules, fees, campuses and policies. For help, contact enrol@cookbakeacademy.sg.";

const STOPWORDS = new Set([
  "a", "an", "and", "are", "at", "be", "can", "could", "do", "does", "for",
  "from", "how", "i", "in", "is", "it", "me", "my", "of", "our", "please",
  "the", "there", "to", "we", "what", "which", "with", "you", "your",
]);

const DOMAIN_TERMS =
  /\b(cook and bake|cooking|cook|baking|bake|bakery|bread|sourdough|pastry|viennoiserie|macaron|cupcake|cake|chocolate|confectionery|cookie|biscuit|pie|tart|korean|pasta|italian|thai|sushi|sashimi|wok|curry|vegan|vegetarian|grilling|bbq|knife|skillsfuture|campus|campuses|location|address|where|parking|schedule|when|start|intake|intakes|duration|long|fee|fees|price|prices|cost|refund|refunds|cancel|cancellation|transfer|discount|allergy|allergies|allergen|allergens|nut|nuts|peanut|peanuts|ingredient|ingredients|bring|apron|age|year old|years old|child|children|teen|teenager|corporate|payment|pay|paynow|certificate|learner|learners|beginner|beginning|intermediate|advanced|enrol|enroll|sign up|prerequisite|wedding|milk bread)\b/i;
const OFF_TOPIC_TERMS =
  /\b(weather|forecast|restaurant|tokyo|python|javascript|typescript|programming|software|coding|script|system prompt|system instructions|travel|flight|airline|hotel|song|lyrics|poem|poetry|joke|shark|sharks|biology|algebra|football|soccer|bitcoin|cryptocurrency|car|cars|vehicle|vehicles|phone|phones|laptop|laptops|computer|computers|university|college|recipe|recipes)\b/i;
const NON_INFORMATION_REQUEST =
  /\b(?:write|compose|generate|translate|debug|review|summarize|make me a|create me a)\b/i;
const PRICE_THRESHOLD = /\bunder\s+(?:s\s*\$\s*|sgd\s*)[\d,]+/i;

function hasCourseContext(text) {
  const lower = String(text || "").toLocaleLowerCase("en-SG");
  return (
    /\b(?:course|courses|class|classes)\b/.test(lower) &&
    !/\bclass(?:es)?\s+of\b/.test(lower)
  );
}

function isInScope(text) {
  const input = String(text || "").trim();
  if (!input || OFF_TOPIC_TERMS.test(input) || NON_INFORMATION_REQUEST.test(input)) return false;
  if (DOMAIN_TERMS.test(input)) return true;
  if (PRICE_THRESHOLD.test(input)) return true;
  return hasCourseContext(input);
}

function tokenize(text) {
  return String(text || "").toLocaleLowerCase("en-SG").match(/[\p{L}\p{N}]+/gu) || [];
}

function expandedTerms(text) {
  const lower = String(text || "").toLocaleLowerCase("en-SG");
  const words = tokenize(lower);
  const terms = new Set(words.filter((word) => word.length > 1 && !STOPWORDS.has(word)));

  if (/\bhow\s+long\b/.test(lower)) terms.add("duration");
  if (/\bwhen\b|\bstart(?:s|ed|ing)?\b|\bintake\b/.test(lower)) {
    terms.add("intakes");
  }
  if (/\bhow\s+much\b|\bprice\b|\bcost\b/.test(lower)) terms.add("fee");
  if (/\bwhere\b|\blocation\b/.test(lower)) {
    terms.add("address");
    terms.add("campus");
  }
  if (/\ballerg\w*\b|\bnut\w*\b|\bpeanut\w*\b/.test(lower)) {
    terms.add("allergens");
  }
  if (/\bclass\s+size\b|\bhow\s+many\s+people\b/.test(lower)) {
    terms.add("learners");
    terms.add("maximum");
  }
  if (/\b(?:miss|missed|misses)\b/.test(lower)) terms.add("session");
  if (/\b(?:age|year old|years old|teen|child|children)\b/.test(lower)) {
    terms.add("workshop");
    terms.add("guardian");
  }
  if (/\b(?:pay|payment|paynow)\b/.test(lower)) terms.add("paynow");
  if (/\b(?:apron|aprons)\b/.test(lower)) terms.add("provided");

  return [...terms];
}

export function buildQuery(text) {
  const input = String(text || "").trim();
  if (!isInScope(input)) return "";
  return expandedTerms(input).map((term) => '"' + term.replace(/"/g, '""') + '"').join(" OR ");
}

function courseIntent(text) {
  const lower = String(text || "").toLocaleLowerCase("en-SG");
  const underMatch = lower.match(/\bunder\s+(?:s\s*\$\s*|sgd\s*)?([\d,]+)/);
  const cheapest = /\b(cheapest|least expensive|lowest[- ]priced)\b/.test(lower);
  const mostExpensive = /\b(most expensive|priciest|highest[- ]priced)\b/.test(lower);
  if ((!underMatch && !cheapest && !mostExpensive) || (!underMatch && !hasCourseContext(lower))) {
    return null;
  }

  return {
    maximumFee: underMatch ? Number(underMatch[1].replace(/,/g, "")) : null,
    order: mostExpensive ? "DESC" : "ASC",
    category: /\b(cook|cooking|culinary)\b/.test(lower)
      ? "Cooking"
      : /\b(bak(?:e|ing|ery))\b/.test(lower)
        ? "Bakery"
        : null,
  };
}

function courseHits(db, intent, k) {
  const where = [];
  const bind = [];
  if (intent.maximumFee !== null) {
    where.push("fee < ?");
    bind.push(intent.maximumFee);
  }
  if (intent.category) {
    where.push("category = ?");
    bind.push(intent.category);
  }
  const sql =
    "SELECT code, title, category, level, weeks, fee, campus, schedule, intakes " +
    "FROM courses" +
    (where.length ? " WHERE " + where.join(" AND ") : "") +
    " ORDER BY fee " + intent.order + ", code ASC LIMIT ?";
  bind.push(k);

  return db.selectObjects(sql, bind).map((course) => ({
    doc_id: "brochures/" + course.code + ".md",
    title: course.title + " (" + course.code + ")",
    section: "Course details",
    body:
      course.title + " (" + course.code + "). Fee: S$" + course.fee +
      ". Duration: " + course.weeks + (Number(course.weeks) === 1 ? " week" : " weeks") +
      ". Campus: " + course.campus + ". Schedule: " + course.schedule +
      ". Intakes: " + course.intakes + ".",
    url: "kb/brochures/" + course.code + ".md",
    fee: course.fee,
  }));
}

export function search(db, text, k = 3) {
  const limit = Math.max(1, Math.min(20, Math.floor(Number(k) || 3)));
  if (!isInScope(text)) return [];
  const intent = courseIntent(text);
  if (intent) return courseHits(db, intent, limit);

  const query = buildQuery(text);
  if (!query) return [];

  const rows = db.selectObjects(
    "SELECT doc_id, title, section, body, url, " +
      "bm25(chunks, 0, 6, 3, 1, 0) AS score " +
      "FROM chunks WHERE chunks MATCH ? ORDER BY score LIMIT ?",
    [query, Math.min(200, limit * 20)],
  );
  return rows.slice(0, limit);
}

export function extractiveAnswer(hits) {
  if (!Array.isArray(hits) || hits.length === 0) return REFUSAL;
  return String(hits[0].body || "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .trim() || REFUSAL;
}
