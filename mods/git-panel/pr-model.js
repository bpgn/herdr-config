// What GitHub's pull-request answers mean, as plain functions. This is the
// read-only subset of branch-pr's github/model.js, shared by the PR tab.

const pad = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const who = (comment) => comment?.author?.login ?? "deleted user";

export const timeAgo = (iso, now = Date.now()) => {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (!(minutes >= 1)) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
};

export function elapsed(start, end) {
  if (!start || !end) return "";
  const seconds = Math.max(0, Math.round((new Date(end) - new Date(start)) / 1000));
  if (!Number.isFinite(seconds)) return "";
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

// ── States ──────────────────────────────────────────────────────────────────

export function prStatus(pr) {
  if (pr.state === "MERGED") return { label: "Merged", icon: "merged", color: "ansi5" };
  if (pr.state === "CLOSED") return { label: "Closed", icon: "closed", color: "ansi1" };
  if (pr.isDraft) return { label: "Draft", icon: "draft", color: "dim" };
  return { label: "Open", icon: "pull-request", color: "ansi2" };
}

export const REVIEW_STATES = {
  APPROVED: { label: "Approved", icon: "check-success", color: "ansi2" },
  CHANGES_REQUESTED: { label: "Changes requested", icon: "check-failure", color: "ansi1" },
  COMMENTED: { label: "Commented", icon: "comment", color: "dim" },
  DISMISSED: { label: "Dismissed", icon: "check-skipped", color: "dim" },
  REQUESTED: { label: "Review requested", icon: "check-pending", color: "ansi3" },
};

export function checkStatus(check) {
  const value = String(check?.conclusion || check?.status || check?.state || "PENDING").toUpperCase();
  if (["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(value)) {
    return { kind: "failure", label: value === "TIMED_OUT" ? "Timed out" : "Failed", color: "ansi1" };
  }
  if (value === "SUCCESS") return { kind: "success", label: "Passed", color: "ansi2" };
  if (["SKIPPED", "NEUTRAL", "CANCELLED", "STALE"].includes(value)) {
    return { kind: "skipped", label: value === "CANCELLED" ? "Cancelled" : "Skipped", color: "dim" };
  }
  if (["IN_PROGRESS", "RUNNING"].includes(value)) return { kind: "running", label: "In progress", color: "ansi3" };
  return { kind: "pending", label: "Queued", color: "ansi3" };
}

const WORST_FIRST = ["failure", "running", "pending", "success", "skipped"];
const CONCLUSION = {
  failure: "FAILURE",
  running: "IN_PROGRESS",
  pending: "PENDING",
  success: "SUCCESS",
  skipped: "SKIPPED",
};

export function checkSummary(checks) {
  const counts = { failure: 0, success: 0, skipped: 0, running: 0, pending: 0 };
  for (const check of checks ?? []) counts[checkStatus(check).kind]++;
  const kind = WORST_FIRST.find((k) => counts[k]) ?? "skipped";
  return { counts, status: checkStatus({ conclusion: CONCLUSION[kind] }) };
}

// A branch card carries only GitHub's rollup of the head commit's checks.
export function cardChecks(card) {
  if (card.checks?.length) return checkSummary(card.checks).status;
  const state = card.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state;
  return state ? checkStatus({ state: state === "EXPECTED" ? "PENDING" : state }) : null;
}

export const runIdOf = (check) =>
  check?.runId ?? /\/actions\/runs\/(\d+)/.exec(check?.detailsUrl ?? "")?.[1] ?? null;
export const jobIdOf = (check) => /\/jobs?\/(\d+)/.exec(check?.detailsUrl ?? "")?.[1] ?? null;

// By workflow run, those needing attention first.
export function checkGroups(checks) {
  const groups = new Map();
  for (const [index, check] of (checks ?? []).entries()) {
    const run = runIdOf(check);
    const name = check.workflowName || (run ? "GitHub Actions" : "Other checks");
    const key = `${name}:${run ?? "external"}`;
    if (!groups.has(key)) groups.set(key, { key, name, run, checks: [] });
    groups.get(key).checks.push({ check, index });
  }
  const rank = (group) => {
    const { counts } = checkSummary(group.checks.map((x) => x.check));
    return counts.failure ? 0 : counts.running || counts.pending ? 1 : 2;
  };
  return [...groups.values()].sort((a, b) => rank(a) - rank(b));
}

export const unresolvedThreads = (pr) => (pr?.threads ?? []).filter((t) => !t.isResolved);

// ── What stands between this PR and a merge ─────────────────────────────────

export function mergeBlockers(pr) {
  if (pr.state !== "OPEN") return [];
  const items = [];
  const add = (label, icon, tone, section, extra = {}) => items.push({ label, icon, tone, section, ...extra });
  const { counts } = checkSummary(pr.checks ?? []);
  if (pr.isDraft) add("Draft", "draft", "waiting");
  if (pr.mergeable === "CONFLICTING") add("Conflicts", "check-failure", "danger");
  if (counts.failure) add(`${pad(counts.failure, "check")} failed`, "check-failure", "danger", "checks");
  if (pr.reviewDecision === "CHANGES_REQUESTED") add("Changes requested", "check-failure", "danger", "overview");
  const unresolved = unresolvedThreads(pr).length;
  if (unresolved) add(`${unresolved} unresolved`, "comment", "danger", "conversation", { unresolved: true });
  const running = counts.running + counts.pending;
  if (running) add(`${pad(running, "check")} running`, "check-running", "waiting", "checks");
  if (pr.reviewDecision === "REVIEW_REQUIRED") add("Review required", "check-pending", "waiting", "overview");
  if (pr.mergeStateStatus === "BEHIND") add(`Behind ${pr.baseRefName}`, "check-pending", "waiting");
  if (!items.length && pr.mergeStateStatus === "BLOCKED") add("Blocked by branch rules", "check-pending", "waiting");
  return items;
}

function mergeStat(pr) {
  const stat = (value, tone, detail) => [{ key: "merge", label: "Merge", value, tone, detail }];
  if (pr.autoMergeRequest) return stat("Auto", "waiting", "Merging when ready");
  if (pr.isDraft) return stat("Draft", "waiting", "Still a draft");
  if (pr.mergeable === "CONFLICTING") return stat("Conflicts", "danger", `Conflicts with ${pr.baseRefName}`);
  if (pr.mergeStateStatus === "BEHIND") return stat("Behind", "waiting", `Behind ${pr.baseRefName}`);
  return mergeBlockers(pr).length ? [] : stat("Ready", "good", "Ready to merge");
}

// The same numbers on every open PR, always in the same order.
export function prStats(pr) {
  if (!pr) return [];
  const { counts } = checkSummary(pr.checks ?? []);
  const counted = counts.failure + counts.success + counts.running + counts.pending;
  const detail = [
    counts.failure && `${counts.failure} failed`,
    counts.running + counts.pending && `${counts.running + counts.pending} running`,
    counts.success && `${counts.success} passed`,
  ].filter(Boolean);
  const reviewers = (pr.reviewers ?? []).filter((r) => r.state !== "COMMENTED");
  const approved = reviewers.filter((r) => r.state === "APPROVED").length;
  const unresolved = unresolvedThreads(pr).length;
  return [
    {
      key: "checks",
      value: counted ? `${counts.success}/${counted}` : "–",
      label: "Checks",
      tone: !counted ? "none" : counts.failure ? "danger" : counts.running + counts.pending ? "waiting" : "good",
      detail: detail.join(", ") || "No checks reported",
      section: "checks",
    },
    {
      key: "reviews",
      value: reviewers.length ? `${approved}/${reviewers.length}` : "–",
      label: "Reviews",
      tone: { CHANGES_REQUESTED: "danger", REVIEW_REQUIRED: "waiting", APPROVED: "good" }[pr.reviewDecision] ?? "none",
      detail: { CHANGES_REQUESTED: "Changes requested", REVIEW_REQUIRED: "Review required", APPROVED: "Approved" }[pr.reviewDecision] ?? "No review needed",
      section: "overview",
    },
    {
      key: "unresolved",
      value: String(unresolved),
      label: "Unresolved",
      tone: unresolved ? "danger" : "none",
      detail: unresolved ? pad(unresolved, "unresolved thread") : "No unresolved threads",
      section: "conversation",
      unresolved: Boolean(unresolved),
    },
    ...mergeStat(pr),
  ];
}

// ── Comments ────────────────────────────────────────────────────────────────

const HIDDEN = "PENDING";

export function allComments(pr) {
  if (!pr) return [];
  return [
    ...(pr.comments ?? []),
    ...(pr.reviews ?? []).filter((r) => r.state !== HIDDEN),
    ...(pr.threads ?? []).flatMap((t) => t.comments ?? []),
  ].filter(Boolean);
}

export const authorsOf = (pr) => [...new Set(allComments(pr).map(who))].sort();

const REVIEW_LABELS = {
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  COMMENTED: "Reviewed",
  DISMISSED: "Dismissed",
};

// Everything said on the PR in order, narrowed by the filters.
export function conversationEntries(pr, { author = "", unresolved = false } = {}) {
  return [
    ...(pr.comments ?? []).map((c) => ({ ...c, kind: "Comment", at: c.createdAt })),
    ...(pr.reviews ?? [])
      .filter((r) => r.state !== HIDDEN && (r.body || r.state !== "COMMENTED"))
      .map((r) => ({ ...r, kind: REVIEW_LABELS[r.state] ?? "Review", at: r.submittedAt ?? "~" })),
    ...(pr.threads ?? []).map((thread) => ({
      id: thread.id,
      thread,
      kind: `${thread.isResolved ? "Resolved" : "Unresolved"}${thread.isOutdated ? " · Outdated" : ""}`,
      at: thread.comments?.[0]?.createdAt,
    })),
  ]
    .filter(
      (e) =>
        (!unresolved || (e.thread && !e.thread.isResolved)) &&
        (!author || (e.thread ? e.thread.comments?.some((c) => who(c) === author) : who(e) === author)),
    )
    .sort((a, b) => String(a.at ?? "").localeCompare(String(b.at ?? "")));
}

// What GitHub adds to a failed job's log.
export function cleanLog(text) {
  return (text ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/^[^\t\n]*\t[^\t\n]*\t\uFEFF?\S+ /gm, "")
    .replace(/(\x1b|\^\[)\[[0-9;]*m/g, "");
}

// ── Reviewers ───────────────────────────────────────────────────────────────

export function mergeReviewers(data, reviews, author) {
  const rows = [], seen = new Map();
  const set = (login, state, team) => {
    if (!login) return;
    if (seen.has(login)) { seen.get(login).state = state; return; }
    const row = { login, state, team };
    seen.set(login, row);
    rows.push(row);
  };
  for (const n of data?.latestOpinionatedReviews?.nodes ?? []) set(n?.author?.login, n?.state, false);
  for (const n of reviews ?? []) {
    const login = n?.author?.login;
    if (n?.state === "COMMENTED" && login !== author && !seen.has(login)) set(login, "COMMENTED", false);
  }
  for (const n of data?.reviewRequests?.nodes ?? []) {
    const reviewer = n?.requestedReviewer;
    if (reviewer?.combinedSlug) set(reviewer.combinedSlug, "REQUESTED", true);
    else set(reviewer?.login, "REQUESTED", false);
  }
  return rows;
}

export function mergeMethods(repository) {
  const methods = [];
  for (const [field, name] of [
    ["mergeCommitAllowed", "merge"],
    ["squashMergeAllowed", "squash"],
    ["rebaseMergeAllowed", "rebase"],
  ]) {
    if (repository?.[field] === true) methods.push(name);
  }
  return methods;
}
