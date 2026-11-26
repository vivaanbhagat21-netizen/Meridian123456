const subjectRules = [
  { subject: "Mathematics", terms: ["mathematics", "maths", "math", "algebra", "quadratic", "equation", "geometry", "calculus", "fraction"] },
  { subject: "Biology", terms: ["biology", "cell", "organism", "photosynthesis", "genetics", "ecosystem", "enzyme", "anatomy"] },
  { subject: "Chemistry", terms: ["chemistry", "chemical", "atom", "molecule", "reaction", "periodic table", "acid", "mole"] },
  { subject: "Physics", terms: ["physics", "force", "motion", "electricity", "wave", "energy", "velocity", "circuit"] },
  { subject: "English", terms: ["english", "essay", "literature", "novel", "poem", "poetry", "shakespeare", "grammar"] },
  { subject: "History", terms: ["history", "historical", "revolution", "empire", "war", "primary source", "civilization"] },
  { subject: "Geography", terms: ["geography", "climate", "population", "tectonic", "river", "urbanisation", "urbanization"] },
  { subject: "Computer Science", terms: ["computer science", "computing", "programming", "algorithm", "coding", "database", "python"] },
  { subject: "Economics", terms: ["economics", "inflation", "supply and demand", "market", "gdp", "opportunity cost"] },
  { subject: "Business", terms: ["business", "marketing", "revenue", "profit", "enterprise", "entrepreneur"] },
  { subject: "French", terms: ["french", "français", "francais"] },
  { subject: "Spanish", terms: ["spanish", "español", "espanol"] },
  { subject: "Art", terms: ["visual art", "artwork", "drawing", "painting", "sketchbook"] },
  { subject: "Design", terms: ["design technology", "prototype", "product design"] },
  { subject: "Music", terms: ["music", "composition", "instrument", "rhythm"] },
  { subject: "Psychology", terms: ["psychology", "cognition", "behaviour", "behavior", "experiment"] }
];

const monthNames = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
};

function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function validDate(year, month, day) {
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
    ? isoDate(date)
    : "";
}

function findDueDate(text, today = new Date()) {
  const dueLine = text.match(/(?:due|deadline|submit(?:\s+by)?|hand\s*in)(?:\s+date)?\s*[:\-]?\s*([^\n]{1,100})/i);
  const source = dueLine?.[1] || text;
  const relative = source.match(/\b(today|tomorrow)\b/i);
  if (relative) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (relative[1].toLowerCase() === "tomorrow") date.setDate(date.getDate() + 1);
    return { dueDateText: relative[1], dueDate: isoDate(date) };
  }
  const weekdayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const weekday = source.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
  if (weekday) {
    const targetDay = weekdayNames.indexOf(weekday[1].toLowerCase());
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let offset = (targetDay - date.getDay() + 7) % 7;
    if (offset === 0) offset = 7;
    date.setDate(date.getDate() + offset);
    return { dueDateText: weekday[1], dueDate: isoDate(date) };
  }
  const iso = source.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const dueDate = validDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return { dueDateText: iso[0], dueDate };
  }
  const numeric = source.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    const month = first > 12 ? second : first <= 12 && second > 12 ? first : second;
    const day = first > 12 ? first : first <= 12 && second > 12 ? second : first;
    const yearValue = numeric[3] ? Number(numeric[3]) : today.getFullYear();
    const year = yearValue < 100 ? (yearValue < 50 ? 2000 + yearValue : 1900 + yearValue) : yearValue;
    return { dueDateText: numeric[0], dueDate: validDate(year, month - 1, day) };
  }
  const named = source.match(/\b([a-z]{3,12})\s+(\d{1,2})(?:,?\s+(\d{4}))?\b|\b(\d{1,2})\s+([a-z]{3,12})(?:\s+(\d{4}))?\b/i);
  if (named) {
    const monthName = (named[1] || named[5]).toLowerCase();
    const month = monthNames[monthName];
    if (month !== undefined) {
      const day = Number(named[2] || named[4]);
      const year = Number(named[3] || named[6] || today.getFullYear());
      return { dueDateText: named[0], dueDate: validDate(year, month, day) };
    }
  }
  const inDays = source.match(/\bin\s+(\d{1,3})\s+days?\b/i);
  if (inDays) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    date.setDate(date.getDate() + Number(inDays[1]));
    return { dueDateText: inDays[0], dueDate: isoDate(date) };
  }
  return { dueDateText: "", dueDate: "" };
}

function inferSubject(text) {
  const explicit = text.match(/(?:subject|class|course)\s*[:\-]\s*([^\n,;]+)/i)?.[1]?.trim();
  if (explicit) {
    const match = subjectRules.find(rule => rule.terms.some(term => explicit.toLowerCase().includes(term)));
    if (match) return match.subject;
    if (explicit.length <= 60) return explicit;
  }
  const normalized = text.toLowerCase();
  const scores = subjectRules.map(rule => ({
    subject: rule.subject,
    score: rule.terms.reduce((score, term) => score + (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(normalized) ? 1 : 0), 0)
  })).sort((left, right) => right.score - left.score);
  return scores[0]?.score ? scores[0].subject : "Unclassified";
}

function estimateWorkload(text) {
  const explicit = text.match(/\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b/i);
  if (explicit) {
    const minutes = Number(explicit[1]) * (/^h/i.test(explicit[2]) ? 60 : 1);
    return Math.max(5, Math.min(600, Math.round(minutes / 5) * 5));
  }
  const normalized = text.toLowerCase();
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const questionCount = (text.match(/\?|\b(?:question|q)\s*\d+/gi) || []).length;
  const itemCount = Number(text.match(/\b(\d+)\s+(?:questions?|problems?|exercises?|items?)\b/i)?.[1] || 0);
  if (itemCount > 0) return Math.max(20, Math.min(180, 15 + itemCount * 8));
  if (/\b(essay|research|investigation|lab report|extended response|portfolio|project)\b/.test(normalized)) return 120;
  if (/\b(presentation|create|design|build|prototype)\b/.test(normalized)) return 90;
  if (questionCount > 0) return Math.max(20, Math.min(180, 15 + questionCount * 8));
  if (wordCount > 900) return 120;
  if (wordCount > 400) return 90;
  if (/\b(read|revise|review|flashcards|memorize|memorise)\b/.test(normalized)) return 30;
  if (/\b(complete|answer|solve|worksheet|practice|practise|explain|describe)\b/.test(normalized)) return 45;
  return 60;
}

function inferDifficulty(text, estimatedMinutes) {
  const normalized = text.toLowerCase();
  const highSignals = (normalized.match(/\b(research|evaluate|analyse|analyze|compare|justify|essay|project|investigation|extended|design|create|prove)\b/g) || []).length;
  const lowSignals = (normalized.match(/\b(review|revise|define|list|flashcards|memorize|memorise|check)\b/g) || []).length;
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const score = highSignals * 2 + (estimatedMinutes >= 90 ? 2 : estimatedMinutes >= 60 ? 1 : 0) +
    (wordCount > 700 ? 1 : 0) - lowSignals;
  return score >= 3 ? "High" : lowSignals > 0 && highSignals === 0 && estimatedMinutes <= 45 ? "Low" : "Medium";
}

function cleanTitle(value) {
  return value
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
    .replace(/^\s*(?:assignment|homework|assessment|task|title)\s*(?:\d+\s*)?[:\-—]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;,:]+$/, "")
    .slice(0, 120);
}

function taskTitles(text, filename) {
  const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const explicit = [];
  const actions = [];
  for (const line of lines) {
    const label = line.match(/^(?:assignment|homework|assessment|task|title)\s*(?:\d+\s*)?[:\-—]\s*(.{4,160})$/i);
    if (label) explicit.push(cleanTitle(label[1]));
    const action = line.match(/^(?:[-*•]|\d+[.)])\s+(.+)|^(?:complete|write|read|revise|review|prepare|research|solve|answer|create|design|submit|finish|study|practice|practise|analyse|analyze|explain|describe|compare|evaluate|investigate|make|build|plan|draft|reflect|discuss)\b.{3,160}/i);
    if (action) actions.push(cleanTitle(action[0]));
  }
  const unique = values => [...new Map(values.filter(value => value.length >= 5).map(value => [value.toLowerCase(), value])).values()];
  const found = unique(explicit.length ? explicit : actions);
  if (found.length > 1) return found.slice(0, 20);
  if (found.length === 1) return found;
  const filenameTitle = String(filename || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  const firstLine = lines.find(line => line.length >= 5 && line.length <= 120 && !/^(?:page\s+\d+|contents|instructions?)\b/i.test(line));
  return [cleanTitle(firstLine || filenameTitle || "Imported assignment") || "Imported assignment"];
}

export function inferTaskMetadata(title, sourceText = "", today = new Date()) {
  const context = `${title}\n${sourceText}`;
  const estimatedMinutes = estimateWorkload(context);
  const due = findDueDate(context, today);
  return {
    subject: inferSubject(context),
    difficulty: inferDifficulty(context, estimatedMinutes),
    estimatedMinutes,
    dueDate: due.dueDate,
    dueDateText: due.dueDateText
  };
}

export function analyzeTaskDocument(text, filename = "", today = new Date()) {
  const normalized = String(text || "")
    .replace(/\u0000/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/\s+(?=(?:subject|class|course|due|deadline|submit(?:\s+by)?|hand\s*in|assignment|homework|assessment|task|title)\s*[:\-—])/gi, "\n")
    .slice(0, 30_000);
  if (!normalized.trim()) return [];
  const titles = taskTitles(normalized, filename);
  const sharedLines = normalized.split("\n").filter(line => /^(?:subject|class|course|due|deadline|submit(?:\s+by)?|hand\s*in)(?:\s+date)?\s*[:\-]/i.test(line));
  return titles.map((title, index) => {
    const metadataText = titles.length === 1 ? normalized : sharedLines.join("\n");
    return {
      id: `${filename || "task"}-${index}`,
      title,
      ...inferTaskMetadata(title, metadataText, today)
    };
  });
}
