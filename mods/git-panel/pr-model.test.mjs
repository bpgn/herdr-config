// node --test mods/git-panel/pr-model.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  authorsOf,
  cardChecks,
  checkGroups,
  checkStatus,
  checkSummary,
  cleanLog,
  conversationEntries,
  jobIdOf,
  mergeBlockers,
  mergeMethods,
  mergeReviewers,
  prStats,
  prStatus,
  runIdOf,
  unresolvedThreads,
} from "./pr-model.js";

const check = (name, conclusion, more = {}) => ({
  name,
  status: conclusion ? "COMPLETED" : "IN_PROGRESS",
  conclusion,
  ...more,
});

test("checks roll up worst-first and stay grouped by workflow run", () => {
  const checks = [
    check("lint", "SUCCESS", { workflowName: "Tests", detailsUrl: "https://github.com/o/r/actions/runs/11/job/21" }),
    check("unit", "FAILURE", { workflowName: "Tests", detailsUrl: "https://github.com/o/r/actions/runs/11/job/22" }),
    check("preview", null, { workflowName: "Site", detailsUrl: "https://github.com/o/r/actions/runs/12/job/31" }),
    check("docs", "SKIPPED", { workflowName: "Docs", detailsUrl: "https://github.com/o/r/actions/runs/13/job/41" }),
  ];
  assert.deepEqual(checkSummary(checks), {
    counts: { failure: 1, success: 1, skipped: 1, running: 1, pending: 0 },
    status: checkStatus({ conclusion: "FAILURE" }),
  });
  const groups = checkGroups(checks);
  assert.deepEqual(groups.map((group) => [group.name, group.run, group.checks.length]), [
    ["Tests", "11", 2],
    ["Site", "12", 1],
    ["Docs", "13", 1],
  ]);
  assert.equal(runIdOf(checks[1]), "11");
  assert.equal(jobIdOf(checks[1]), "22");
  assert.equal(cardChecks({ commits: { nodes: [{ commit: { statusCheckRollup: { state: "EXPECTED" } } }] } }).kind, "pending");
});

test("comments, reviews, and threads are sorted and filterable by author or unresolved state", () => {
  const pr = {
    comments: [
      { id: "c1", body: "First", createdAt: "2026-01-01T10:00:00Z", author: { login: "ada" } },
      { id: "c2", body: "Second", createdAt: "2026-01-01T12:00:00Z", author: { login: "bob" } },
    ],
    reviews: [
      { id: "r1", state: "COMMENTED", body: "", submittedAt: "2026-01-01T10:30:00Z", author: { login: "ada" } },
      { id: "r2", state: "CHANGES_REQUESTED", body: "Please fix", submittedAt: "2026-01-01T11:00:00Z", author: { login: "ada" } },
    ],
    threads: [
      {
        id: "t1",
        path: "src/a.js",
        line: 4,
        isResolved: false,
        comments: [
          { id: "tc1", body: "Why?", createdAt: "2026-01-01T11:30:00Z", author: { login: "bob" } },
          { id: "tc2", body: "Because", createdAt: "2026-01-01T13:00:00Z", author: { login: "ada" } },
        ],
      },
      {
        id: "t2",
        path: "src/b.js",
        line: 9,
        isResolved: true,
        comments: [{ id: "tc3", body: "Done", createdAt: "2026-01-01T09:00:00Z", author: { login: "bob" } }],
      },
    ],
  };
  assert.deepEqual(authorsOf(pr), ["ada", "bob"]);
  assert.equal(unresolvedThreads(pr).length, 1);
  assert.deepEqual(conversationEntries(pr).map((entry) => entry.id), ["t2", "c1", "r2", "t1", "c2"]);
  assert.deepEqual(conversationEntries(pr, { author: "bob" }).map((entry) => entry.id), ["t2", "t1", "c2"]);
  assert.deepEqual(conversationEntries(pr, { unresolved: true }).map((entry) => entry.id), ["t1"]);
});

test("reviewers, merge state, blockers, and stats summarize the PR consistently", () => {
  const reviewers = mergeReviewers(
    {
      latestOpinionatedReviews: { nodes: [{ state: "APPROVED", author: { login: "ada" } }] },
      reviewRequests: { nodes: [{ requestedReviewer: { login: "bob" } }, { requestedReviewer: { combinedSlug: "core" } }] },
    },
    [{ state: "COMMENTED", author: { login: "cy" } }],
    "owner",
  );
  assert.deepEqual(reviewers, [
    { login: "ada", state: "APPROVED", team: false },
    { login: "cy", state: "COMMENTED", team: false },
    { login: "bob", state: "REQUESTED", team: false },
    { login: "core", state: "REQUESTED", team: true },
  ]);
  const pr = {
    id: "PR_1",
    number: 7,
    state: "OPEN",
    isDraft: true,
    mergeable: "CONFLICTING",
    mergeStateStatus: "BEHIND",
    reviewDecision: "CHANGES_REQUESTED",
    baseRefName: "main",
    reviewers,
    checks: [check("unit", "FAILURE"), check("preview", null)],
    threads: [{ isResolved: false }],
  };
  assert.deepEqual(prStatus(pr), { label: "Draft", icon: "draft", color: "dim" });
  assert.deepEqual(mergeBlockers(pr).map((item) => item.label), [
    "Draft",
    "Conflicts",
    "1 check failed",
    "Changes requested",
    "1 unresolved",
    "1 check running",
    "Behind main",
  ]);
  assert.deepEqual(
    prStats(pr).map((stat) => [stat.key, stat.value, stat.tone]),
    [
      ["checks", "0/2", "danger"],
      ["reviews", "1/3", "danger"],
      ["unresolved", "1", "danger"],
      ["merge", "Draft", "waiting"],
    ],
  );
  assert.deepEqual(mergeMethods({ mergeCommitAllowed: true, rebaseMergeAllowed: true }), ["merge", "rebase"]);
});

test("failed logs keep their content and lose only GitHub's prefixes and ANSI", () => {
  const raw = "\uFEFF2026-01-01T00:00:00Z\trun 1\tprefix \x1b[31merror\x1b[0m\nplain\n";
  assert.equal(cleanLog(raw), "error\nplain\n");
  assert.equal(checkStatus({ state: "TIMED_OUT" }).kind, "failure");
});
