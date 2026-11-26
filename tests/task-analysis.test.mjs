import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTaskDocument } from "../task-analysis.mjs";

const today = new Date(2026, 10, 19);

test("classifies an assignment and parses its subject, effort, duration, and due date", () => {
  const [task] = analyzeTaskDocument(
    "Subject: Biology\nAssignment: Research and evaluate the impact of climate change on local ecosystems.\nDue: 15/12/2026\nWrite a 1,000 word report.",
    "biology-task.txt",
    today
  );
  assert.equal(task.title, "Research and evaluate the impact of climate change on local ecosystems");
  assert.equal(task.subject, "Biology");
  assert.equal(task.difficulty, "High");
  assert.equal(task.estimatedMinutes, 120);
  assert.equal(task.dueDate, "2026-12-15");
  assert.equal(task.dueDateText, "15/12/2026");
});

test("splits multiple bullet tasks while keeping the document subject", () => {
  const tasks = analyzeTaskDocument(
    "Subject: Mathematics\n- Solve the quadratic equations on worksheet 4.\n- Compare two methods for completing the square.",
    "math-homework.md",
    today
  );
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks.map(task => task.subject), ["Mathematics", "Mathematics"]);
  assert.match(tasks[0].title, /quadratic equations/);
});

test("estimates each task from its own description in a multi-task upload", () => {
  const tasks = analyzeTaskDocument(
    "Subject: Biology\nDue: Friday\n- Review cell vocabulary.\n- Research and evaluate the impact of climate change on local ecosystems.",
    "biology-tasks.txt",
    today
  );
  assert.equal(tasks[0].difficulty, "Low");
  assert.equal(tasks[0].estimatedMinutes, 30);
  assert.equal(tasks[1].difficulty, "High");
  assert.equal(tasks[1].estimatedMinutes, 120);
});

test("keeps an unclear subject explicit instead of inventing one", () => {
  const [task] = analyzeTaskDocument("Read the handout and review your notes.", "class-task.txt", today);
  assert.equal(task.subject, "Unclassified");
  assert.equal(task.difficulty, "Low");
  assert.equal(task.estimatedMinutes, 30);
});

test("separates assignment labels extracted from a single document paragraph", () => {
  const [task] = analyzeTaskDocument("Subject: Biology Assignment: Explain how photosynthesis works.", "biology.docx", today);
  assert.equal(task.title, "Explain how photosynthesis works");
  assert.equal(task.subject, "Biology");
  assert.equal(task.difficulty, "Medium");
});

test("returns no tasks for empty files and chooses a descriptive first line", () => {
  assert.deepEqual(analyzeTaskDocument("", "science-assignment.txt", today), []);
  const [task] = analyzeTaskDocument("A short classroom handout.", "science-assignment.txt", today);
  assert.equal(task.title, "A short classroom handout");
});
