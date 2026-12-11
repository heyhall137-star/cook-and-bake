const CATALOGUE_URL = "data/courses.csv";
const HERO_IMAGE_IDS = {
  tall: "1589367920969-ab8e050bbb04",
  top: "1509440159596-0249088772ff",
  bottom: "1551183053-bf91a1d81141",
};
const REQUIRED_COLUMNS = [
  "code", "title", "cat", "level", "weeks", "fee", "campus", "img", "when",
  "summary", "learn", "allergens", "bring", "intakes", "class_size",
];
const SEARCH_STOP_WORDS = new Set([
  "a", "an", "and", "are", "about", "can", "class", "classes", "do", "does",
  "for", "from", "how", "i", "im", "is", "it", "just", "me", "much", "my",
  "of", "our", "please", "show", "some", "the", "to", "want", "we", "what",
  "when", "where", "which", "with", "you", "your",
]);

const grid = document.querySelector("#course-grid");
const resultsLine = document.querySelector("#course-results");
const catalogueMessage = document.querySelector("#catalogue-message");
const searchInput = document.querySelector("#course-search");
const campusGrid = document.querySelector("#campus-grid");
const filterButtons = [...document.querySelectorAll("[data-filter]")];
const assistantForm = document.querySelector("#assistant-form");
const assistantInput = document.querySelector("#assistant-query");
const assistantStatus = document.querySelector("#assistant-status");
const signupDialog = document.querySelector("#signup-dialog");
const signupForm = document.querySelector("#signup-form");
const signupIntake = document.querySelector("#signup-intake");
const signupConsent = document.querySelector("#signup-consent");
const signupNewsletter = document.querySelector("#signup-newsletter");
const signupAllergies = document.querySelector("#signup-allergies");
const signupAllergyWarning = document.querySelector("#signup-allergy-warning");
const signupCourseSummary = document.querySelector("#signup-course-summary");
const signupErrorSummary = document.querySelector("#signup-error-summary");
const signupSuccess = document.querySelector("#signup-success");

let courses = [];
let activeFilter = "All";
let selectedSignupCourse = null;

function setHeroImages() {
  const photos = [
    [".hero-photo-tall img", HERO_IMAGE_IDS.tall],
    [".hero-photo-top img", HERO_IMAGE_IDS.top],
    [".hero-photo-bottom img", HERO_IMAGE_IDS.bottom],
  ];

  for (const [selector, imageId] of photos) {
    const image = document.querySelector(selector);
    image.src = unsplashUrl(imageId, 900);
  }
}

function unsplashUrl(imageId, width) {
  return `https://images.unsplash.com/photo-${encodeURIComponent(imageId)}?auto=format&fit=crop&w=${width}&q=80`;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];

    if (inQuotes) {
      if (character === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        inQuotes = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }

  if (rows.length < 2) throw new Error("The course catalogue has no course rows.");

  const headers = rows.shift().map((header, index) =>
    index === 0 ? header.replace(/^\uFEFF/, "").trim() : header.trim(),
  );
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !headers.includes(column));
  if (missingColumns.length > 0) {
    throw new Error(`The catalogue is missing required columns: ${missingColumns.join(", ")}.`);
  }

  const parsed = rows.map((values, rowIndex) => {
    if (values.length !== headers.length) {
      throw new Error(`Catalogue row ${rowIndex + 2} has ${values.length} fields; expected ${headers.length}.`);
    }

    return Object.fromEntries(headers.map((header, columnIndex) => [header, values[columnIndex].trim()]));
  });

  const invalid = parsed.find((course) =>
    !course.code || !course.title || !["Bakery", "Cooking"].includes(course.cat) ||
    !Number.isFinite(Number(course.fee)) || Number(course.fee) <= 0 ||
    !Number.isFinite(Number(course.weeks)) || Number(course.weeks) <= 0 ||
    !/^[\w-]+$/.test(course.img),
  );
  if (invalid) throw new Error(`The catalogue contains an invalid course row (${invalid.code || "unknown code"}).`);

  return parsed;
}

function splitList(value) {
  return String(value || "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
}

function todaySingaporeDateKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const dateParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return date;
}

function futureIntakes(course) {
  const today = todaySingaporeDateKey();
  return splitList(course.intakes)
    .map((value) => ({ value, date: parseLocalDate(value) }))
    .filter((intake) => intake.date && intake.value >= today)
    .sort((first, second) => first.value.localeCompare(second.value));
}

function formatIntakeDate(date) {
  return new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatFee(value) {
  const amount = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 0 }).format(Number(value));
  return `S$${amount}`;
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createFact(label, value, className = "") {
  const wrapper = document.createElement("div");
  if (className) wrapper.className = className;
  wrapper.append(createElement("dt", "", label), createElement("dd", "", value));
  return wrapper;
}

function createCourseCard(course) {
  const card = createElement("article", "course-card");
  card.id = `course-${course.code.toLowerCase()}`;
  card.dataset.category = course.cat;

  const photo = createElement("div", "course-photo");
  const image = document.createElement("img");
  image.src = unsplashUrl(course.img, 800);
  image.alt = `${course.title} course photo`;
  image.loading = "lazy";
  image.decoding = "async";
  image.width = 800;
  image.height = 520;
  photo.append(image, createElement("span", "course-category", course.cat));

  const body = createElement("div", "course-body");
  const topMeta = createElement("div", "course-meta-top");
  topMeta.append(
    createElement("span", "course-code", course.code),
    createElement("span", "course-level", course.level),
  );

  const title = createElement("h3", "", course.title);
  const summary = createElement("p", "course-summary", course.summary);
  const facts = createElement("dl", "course-facts");
  const weeks = Number(course.weeks);
  facts.append(
    createFact("Duration", `${weeks} ${weeks === 1 ? "week" : "weeks"}`),
    createFact("Campus", course.campus),
    createFact("Class size", course.class_size),
    createFact("Schedule", course.when, "schedule-fact"),
  );

  const priceRow = createElement("div", "course-price-row");
  priceRow.append(
    createElement("span", "course-price-label", "Course fee"),
    createElement("span", "course-price", formatFee(course.fee)),
  );

  const details = document.createElement("details");
  details.className = "course-details";
  const detailsSummary = createElement("summary", "", "What you’ll learn & upcoming dates");
  const detailsContent = createElement("div", "course-details-content");
  detailsContent.append(createElement("h4", "", "You’ll learn"));

  const learnList = createElement("ul", "learn-list");
  for (const outcome of splitList(course.learn)) learnList.append(createElement("li", "", outcome));
  detailsContent.append(learnList);

  detailsContent.append(createElement("h4", "", "Upcoming intakes"));
  const intakes = futureIntakes(course);
  if (intakes.length > 0) {
    const intakeList = createElement("ul", "intake-list");
    for (const intake of intakes) intakeList.append(createElement("li", "", formatIntakeDate(intake.date)));
    detailsContent.append(intakeList);
  } else {
    detailsContent.append(createElement("p", "no-intakes", "No upcoming intakes currently listed."));
  }

  detailsContent.append(
    createElement("h4", "", "Allergens"),
    createElement("p", "detail-line", course.allergens || "Not specified."),
    createElement("h4", "", "What to bring"),
    createElement("p", "detail-line", course.bring || "Nothing specified."),
  );
  details.append(detailsSummary, detailsContent);

  const signupButton = createElement("button", "signup-course-button", "Sign up");
  signupButton.type = "button";
  signupButton.dataset.signupCourse = course.code;

  const askButton = createElement("button", "ask-course", "Ask about this class →");
  askButton.type = "button";
  askButton.dataset.askCourse = course.title;

  body.append(topMeta, title, summary, facts, priceRow, details, signupButton, askButton);
  card.append(photo, body);
  return card;
}

function updateFilterCounts() {
  const counts = {
    All: courses.length,
    Bakery: courses.filter((course) => course.cat === "Bakery").length,
    Cooking: courses.filter((course) => course.cat === "Cooking").length,
  };
  for (const [category, count] of Object.entries(counts)) {
    const countNode = document.querySelector(`[data-filter-count="${category}"]`);
    if (countNode) countNode.textContent = String(count);
  }
}

function visibleCourses() {
  const query = searchInput.value.trim().toLocaleLowerCase("en-SG");
  return courses.filter((course) => {
    const matchesFilter = activeFilter === "All" || course.cat === activeFilter;
    const matchesSearch = !query || courseMatchesQuery(course, query);
    return matchesFilter && matchesSearch;
  });
}

function searchWords(text) {
  return String(text || "").toLocaleLowerCase("en-SG").match(/[a-z0-9]+/g) || [];
}

function searchVariants(word) {
  const variants = new Set([word]);
  if (word.endsWith("ing") && word.length > 5) {
    const base = word.slice(0, -3);
    variants.add(base);
    variants.add(`${base}e`);
  }
  if (word.endsWith("ed") && word.length > 4) {
    const base = word.slice(0, -2);
    variants.add(base);
    variants.add(`${base}e`);
  }
  if (word.endsWith("s") && word.length > 4) variants.add(word.slice(0, -1));
  if (word.endsWith("e") && word.length > 4) variants.add(word.slice(0, -1));
  return [...variants];
}

function courseMatchesQuery(course, query) {
  const terms = searchWords(query).filter((word) => word.length > 1 && !SEARCH_STOP_WORDS.has(word));
  if (terms.length === 0) return true;

  const courseText = [course.title, course.summary, course.cat, course.level, ...splitList(course.learn)].join(" ");
  const words = searchWords(courseText);
  return terms.every((term) => {
    const variants = searchVariants(term);
    return words.some((word) => variants.some((variant) =>
      word.startsWith(variant) || (variant.length >= 5 && variant.startsWith(word)),
    ));
  });
}

function renderCourses() {
  const visible = visibleCourses();
  grid.replaceChildren(...visible.map(createCourseCard));
  grid.setAttribute("aria-busy", "false");
  resultsLine.textContent = `Showing ${visible.length} of ${courses.length} ${courses.length === 1 ? "class" : "classes"}${activeFilter === "All" ? "" : ` · ${activeFilter}`}.`;
  if (visible.length === 0) {
    grid.append(createElement("p", "no-results", "No classes match that search. Try a different dish, skill or category."));
  }
}

function renderCampuses() {
  const campusNames = [...new Set(courses.map((course) => course.campus).filter(Boolean))];
  const cards = campusNames.map((campus, index) => {
    const classCount = courses.filter((course) => course.campus === campus).length;
    const card = createElement("article", "campus-card");
    card.append(
      createElement("span", "campus-number", `KITCHEN 0${index + 1}`),
      createElement("h3", "", campus),
      createElement("p", "", `${classCount} classes listed here`),
    );
    return card;
  });
  campusGrid.replaceChildren(...cards);
}

function setCatalogueError(message) {
  grid.replaceChildren();
  grid.setAttribute("aria-busy", "false");
  resultsLine.textContent = "Classes are unavailable right now.";
  catalogueMessage.hidden = false;
  catalogueMessage.textContent = message;
  campusGrid.replaceChildren(createElement("p", "campus-loading", "Campus information is unavailable with the course catalogue."));
}

async function loadCatalogue() {
  try {
    const response = await fetch(CATALOGUE_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`Course catalogue request failed (${response.status}).`);
    courses = parseCsv(await response.text());
    if (courses.length === 0) throw new Error("No course rows were found in the catalogue.");
    catalogueMessage.hidden = true;
    updateFilterCounts();
    renderCourses();
    renderCampuses();
  } catch (error) {
    setCatalogueError(`We couldn’t load the course list. ${error.message} Please try again later.`);
  }
}

function setActiveFilter(filter) {
  activeFilter = filter;
  for (const button of filterButtons) {
    const isActive = button.dataset.filter === filter;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }
  if (courses.length > 0) renderCourses();
}

function submitCourseFinder(query) {
  const trimmed = query.trim();
  if (!trimmed) {
    assistantStatus.textContent = "Enter a dish, cuisine or skill and we’ll find matching classes.";
    assistantInput.focus();
    return;
  }
  if (courses.length === 0) {
    assistantStatus.textContent = "The course catalogue is unavailable, so we can’t search classes yet.";
    return;
  }

  searchInput.value = trimmed;
  setActiveFilter("All");
  const matches = visibleCourses().length;
  assistantStatus.textContent = matches > 0
    ? `We found ${matches} ${matches === 1 ? "class" : "classes"} to explore below.`
    : "We didn’t find a close match. Try a broader dish, cuisine or skill.";
  document.querySelector("#courses").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetSignupForm() {
  signupForm.reset();
  signupCourseSummary.replaceChildren();
  signupIntake.replaceChildren();
  signupIntake.disabled = false;
  signupErrorSummary.hidden = true;
  signupErrorSummary.textContent = "";
  signupSuccess.hidden = true;
  signupSuccess.replaceChildren();
  signupAllergyWarning.hidden = true;
  signupForm.querySelectorAll("[aria-invalid='true']").forEach((field) => field.removeAttribute("aria-invalid"));
  signupForm.querySelectorAll("[data-error-for]").forEach((message) => { message.textContent = ""; });
  signupForm.querySelectorAll("input, select, textarea, button[type='submit']").forEach((control) => { control.disabled = false; });
}

function addSignupCourseFact(label, value) {
  signupCourseSummary.append(createElement("dt", "", label), createElement("dd", "", value));
}

function openSignup(courseCode, opener) {
  const course = courses.find((item) => item.code === courseCode);
  if (!course || typeof signupDialog.showModal !== "function") return;
  selectedSignupCourse = course;
  signupDialog.returnValue = "";
  resetSignupForm();
  addSignupCourseFact("Course", `${course.code} · ${course.title}`);
  addSignupCourseFact("Fee", formatFee(course.fee));
  const weeks = Number(course.weeks);
  addSignupCourseFact("Duration", `${weeks} ${weeks === 1 ? "week" : "weeks"}`);
  addSignupCourseFact("Schedule", course.when);
  addSignupCourseFact("Campus", course.campus);
  for (const intake of splitList(course.intakes)) {
    const date = parseLocalDate(intake);
    if (!date) continue;
    const option = document.createElement("option");
    option.value = intake;
    option.textContent = formatIntakeDate(date);
    signupIntake.append(option);
  }
  if (signupIntake.options.length === 0) {
    signupIntake.add(new Option("No intakes listed", ""));
    signupIntake.disabled = true;
  }
  signupDialog.dataset.openerId = opener.id || "";
  signupDialog.showModal();
  if (signupIntake.options.length > 0) signupIntake.focus();
}

function showSignupError(field, message) {
  const error = document.querySelector(`[data-error-for="${field.id}"]`);
  field.setAttribute("aria-invalid", "true");
  if (error) error.textContent = message;
  field.focus();
}

function validateSignup() {
  signupForm.querySelectorAll("[aria-invalid='true']").forEach((field) => field.removeAttribute("aria-invalid"));
  signupForm.querySelectorAll("[data-error-for]").forEach((message) => { message.textContent = ""; });
  if (signupIntake.disabled || !signupIntake.value) {
    showSignupError(signupIntake, "Choose an available intake.");
    return false;
  }
  if (signupForm.elements.full_name.value.trim().length < 2) {
    showSignupError(signupForm.elements.full_name, "Enter your name (at least 2 characters).");
    return false;
  }
  const email = signupForm.elements.email.value.trim();
  if (!email) {
    showSignupError(signupForm.elements.email, "Enter your email address.");
    return false;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showSignupError(signupForm.elements.email, "Enter a valid email address.");
    return false;
  }
  const mobile = signupForm.elements.mobile.value.trim();
  const normalizedMobile = mobile.replace(/[\s()-]/g, "");
  if (!mobile) {
    showSignupError(signupForm.elements.mobile, "Enter your Singapore mobile number.");
    return false;
  }
  if (!/^(?:\+65)?[689]\d{7}$/.test(normalizedMobile)) {
    showSignupError(signupForm.elements.mobile, "Use a Singapore number starting 6, 8 or 9, such as +65 9123 4567.");
    return false;
  }
  if (!signupConsent.checked) {
    showSignupError(signupConsent, "Consent is required to continue.");
    return false;
  }
  return true;
}

function readSignups() {
  const saved = localStorage.getItem("cb_signups");
  if (!saved) return [];
  const parsed = JSON.parse(saved);
  if (!Array.isArray(parsed)) throw new Error("Saved sign-ups are not in a readable format.");
  return parsed;
}

function nextSignupReference(signups, submitted) {
  const prefix = `CB-${submitted.replaceAll("-", "")}-`;
  const used = signups.map((signup) => signup.ref).filter((ref) => ref?.startsWith(prefix));
  let sequence = used.reduce((highest, ref) => Math.max(highest, Number(ref.slice(prefix.length)) || 0), 1000) + 1;
  while (used.includes(`${prefix}${String(sequence).padStart(4, "0")}`) && sequence < 10000) sequence += 1;
  if (sequence > 9999) throw new Error("No more sign-up references are available today.");
  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

function signupMailto(signup) {
  const subject = `Course sign-up ${signup.ref} — ${signup.course_title}`;
  const lines = [
    `Reference: ${signup.ref}`,
    `Course: ${signup.course_code} — ${signup.course_title}`,
    `Fee: ${formatFee(selectedSignupCourse.fee)}`,
    `Intake: ${signup.intake}`,
    `Schedule: ${selectedSignupCourse.when}`,
    `Campus: ${selectedSignupCourse.campus}`,
    `Name: ${signup.full_name}`,
    `Email: ${signup.email}`,
    `Mobile: ${signup.mobile}`,
    `Experience: ${signup.experience}`,
    `Allergies: ${signup.allergies || "None stated"}`,
    `Newsletter opt-in: ${signup.marketing_opt_in}`,
    "Consent to contact about this sign-up: yes",
  ];
  return `mailto:enrol@cookbakeacademy.sg?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
}

function showSignupConfirmation(signup) {
  const reference = createElement("strong", "", `Your reference: ${signup.ref}`);
  const note = createElement("p", "", "Your sign-up has been saved on this device. To send the details to the academy, email:");
  const emailLink = createElement("a", "", "enrol@cookbakeacademy.sg");
  emailLink.href = signupMailto(signup);
  const close = createElement("button", "button button-outline", "Done");
  close.type = "button";
  close.dataset.closeSignup = "";
  signupSuccess.append(reference, note, emailLink, close);
  signupSuccess.hidden = false;
  signupForm.querySelectorAll("input, select, textarea, button[type='submit']").forEach((control) => { control.disabled = true; });
  close.focus();
}

signupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!selectedSignupCourse || !validateSignup()) return;
  const submitted = todaySingaporeDateKey();
  try {
    const signups = readSignups();
    const signup = {
      ref: nextSignupReference(signups, submitted),
      submitted,
      course_code: selectedSignupCourse.code,
      course_title: selectedSignupCourse.title,
      intake: signupIntake.value,
      full_name: signupForm.elements.full_name.value.trim(),
      email: signupForm.elements.email.value.trim(),
      mobile: signupForm.elements.mobile.value.trim(),
      experience: signupForm.elements.experience.value,
      allergies: signupAllergies.value.trim(),
      marketing_opt_in: signupNewsletter.checked ? "yes" : "no",
      consent: true,
      paid: "no",
    };
    localStorage.setItem("cb_signups", JSON.stringify([...signups, signup]));
    if (window.SIGNUP_ENDPOINT) {
      fetch(window.SIGNUP_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signup),
      }).catch(() => {});
    }
    showSignupConfirmation(signup);
  } catch (error) {
    signupErrorSummary.hidden = false;
    signupErrorSummary.textContent = `We couldn’t save your sign-up on this device. ${error.message}`;
  }
});

signupAllergies.addEventListener("input", () => {
  signupAllergyWarning.hidden = !(
    /nuts?/i.test(signupAllergies.value) && selectedSignupCourse && /nuts?/i.test(selectedSignupCourse.allergens)
  );
});

signupDialog.addEventListener("click", (event) => {
  if (event.target.matches("[data-close-signup]")) signupDialog.close();
  if (event.target === signupDialog) signupDialog.close();
});

signupDialog.addEventListener("close", () => {
  const openerId = signupDialog.dataset.openerId;
  if (openerId) document.getElementById(openerId)?.focus();
});

setHeroImages();
loadCatalogue();

for (const button of filterButtons) {
  button.addEventListener("click", () => setActiveFilter(button.dataset.filter));
}

searchInput.addEventListener("input", renderCourses);
searchInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const query = searchInput.value.trim();
  if (!/^(?:how|what|where|when|can|do|does|is|are|which|who|why)\b/i.test(query)) return;
  event.preventDefault();
  document.dispatchEvent(new CustomEvent("course-assistant:ask", { detail: query }));
});

assistantForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitCourseFinder(assistantInput.value);
});

document.querySelectorAll("[data-query]").forEach((button) => {
  button.addEventListener("click", () => {
    assistantInput.value = button.dataset.query;
    submitCourseFinder(assistantInput.value);
  });
});

grid.addEventListener("click", (event) => {
  const signupButton = event.target.closest("[data-signup-course]");
  if (signupButton) {
    openSignup(signupButton.dataset.signupCourse, signupButton);
    return;
  }
  const button = event.target.closest("[data-ask-course]");
  if (!button) return;
  assistantInput.value = button.dataset.askCourse;
  submitCourseFinder(assistantInput.value);
});
