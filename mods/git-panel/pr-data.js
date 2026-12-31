// Read-only GitHub pull-request data for the Git panel's PR tab. The GraphQL
// queries mirror branch-pr's helper, while `gh` runs on the repository's machine
// like the rest of git-panel's hub reads. Nothing here writes to GitHub.

import { exec } from "herdr";
import { failedLog, remoteOf } from "./hub.js";
import { mergeMethods, mergeReviewers } from "./pr-model.js";

const TIMEOUT = 25000;
const PAGE_INFO = "pageInfo { hasNextPage endCursor }";

// `statusCheckRollup` is deliberately not in the branch list: some gh tokens
// cannot read checks, and that must not hide the branch's PRs. The detail
// view reads checks separately and reports their error on the Checks tab.
const CARD_FIELDS = `id number title url state isDraft updatedAt headRefName reviewDecision mergeable author { login }`;
const COMMENT_FIELDS = `id body url createdAt author { login }`;
const REVIEW_FIELDS = `id body url submittedAt state author { login }`;
const THREAD_FIELDS = `id path line isResolved isOutdated viewerCanResolve viewerCanUnresolve viewerCanReply`;
const THREAD_COMMENT_FIELDS = `id body url createdAt diffHunk author { login }`;

const BRANCH_QUERY = `query($owner:String!,$name:String!,$branch:String!,$cursor:String){repository(owner:$owner,name:$name){pullRequests(headRefName:$branch,states:[OPEN,CLOSED,MERGED],first:100,after:$cursor,orderBy:{field:UPDATED_AT,direction:DESC}){${PAGE_INFO} nodes{${CARD_FIELDS} headRepository{nameWithOwner}}}}}`;

const DETAIL_QUERY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed autoMergeAllowed pullRequest(number:$number){id number title url body state isDraft updatedAt headRefName baseRefName headRefOid changedFiles author{login} reviewDecision mergeable mergeStateStatus autoMergeRequest{enabledAt}
comments(first:100){${PAGE_INFO} nodes{${COMMENT_FIELDS}}}
reviews(first:100){${PAGE_INFO} nodes{${REVIEW_FIELDS}}}
reviewThreads(first:50){${PAGE_INFO} nodes{${THREAD_FIELDS} comments(first:100){${PAGE_INFO} nodes{${THREAD_COMMENT_FIELDS}}}}}}}}`;

const COMMENTS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){repository(owner:$owner,name:$name){pullRequest(number:$number){comments(first:100,after:$cursor){${PAGE_INFO} nodes{${COMMENT_FIELDS}}}}}}`;
const REVIEWS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){repository(owner:$owner,name:$name){pullRequest(number:$number){reviews(first:100,after:$cursor){${PAGE_INFO} nodes{${REVIEW_FIELDS}}}}}}`;
const THREADS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){repository(owner:$owner,name:$name){pullRequest(number:$number){reviewThreads(first:50,after:$cursor){${PAGE_INFO} nodes{${THREAD_FIELDS} comments(first:100){${PAGE_INFO} nodes{${THREAD_COMMENT_FIELDS}}}}}}}}`;
const THREAD_COMMENTS_QUERY = `query($id:ID!,$cursor:String){node(id:$id){... on PullRequestReviewThread{comments(first:100,after:$cursor){${PAGE_INFO} nodes{${THREAD_COMMENT_FIELDS}}}}}}`;

const REVIEWERS_QUERY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){
reviewRequests(first:50){nodes{requestedReviewer{... on User{login} ... on Bot{login} ... on Mannequin{login} ... on Team{combinedSlug}}}}
latestOpinionatedReviews(first:50){nodes{state author{login}}}
}}}`;

async function gh(args, { cwd, on } = {}) {
  const result = await exec("gh", args, { cwd, on, timeout: TIMEOUT });
  if (result.code !== 0) throw new Error((result.stderr || result.stdout || "GitHub request failed").trim());
  try {
    return JSON.parse(result.stdout || "null");
  } catch {
    throw new Error("GitHub returned an invalid response.");
  }
}

// String variables use `-f` so a numeric branch name stays a string; `number`
// uses `-F` so GraphQL receives an Int.
function graphqlArgs(query, vars) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined || value === null || value === "") continue;
    args.push(key === "number" ? "-F" : "-f", `${key}=${value}`);
  }
  return args;
}

async function gql(query, vars, options) {
  const data = await gh(graphqlArgs(query, vars), options);
  if (Array.isArray(data?.errors) && data.errors.length) {
    throw new Error(data.errors.map((e) => e?.message || String(e)).join("; "));
  }
  return data?.data;
}

const ownerName = (repo) => {
  const [owner, name] = String(repo).split("/");
  if (!owner || !name) throw new Error("Repository must be owner/name");
  return { owner, name };
};

const nextCursor = (connection) =>
  connection?.pageInfo?.hasNextPage ? connection.pageInfo.endCursor : null;

async function readPages(initial, fetchPage, limit = 30) {
  const out = [...(initial?.nodes ?? [])];
  let cursor = nextCursor(initial);
  let pages = 0;
  while (cursor && pages++ < limit) {
    const connection = await fetchPage(cursor);
    out.push(...(connection?.nodes ?? []));
    cursor = nextCursor(connection);
  }
  if (cursor) throw new Error("Conversation exceeds the pagination limit; open on GitHub.");
  return out;
}

// GitHub remotes on the repository's machine, upstream first, then origin.
export async function githubRepositories(cwd, on) {
  const names = await exec("git", ["remote"], { cwd, on, timeout: TIMEOUT });
  if (names.code !== 0) return [];
  const remotes = [...new Set(names.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))]
    .sort((a, b) => (a === "upstream" ? 0 : a === "origin" ? 1 : 2) - (b === "upstream" ? 0 : b === "origin" ? 1 : 2) || a.localeCompare(b));
  const found = new Map();
  await Promise.all(remotes.map(async (remote) => {
    const result = await exec("git", ["remote", "get-url", remote], { cwd, on, timeout: TIMEOUT }).catch(() => null);
    if (result?.code !== 0) return;
    const parsed = remoteOf(result.stdout.trim());
    if (parsed?.host === "github.com" && parsed.name && !found.has(parsed.name.toLowerCase())) {
      found.set(parsed.name.toLowerCase(), { name: parsed.name, priority: remotes.indexOf(remote) });
    }
  }));
  return [...found.values()].sort((a, b) => a.priority - b.priority).map((entry) => entry.name);
}

// Every PR whose head branch is `branch`, in the repositories whose remotes match.
export async function branchPRs(repositories, branch, cwd, on) {
  if (!branch) return [];
  const remoteSet = new Set((repositories ?? []).map((r) => String(r).toLowerCase()));
  const results = await Promise.allSettled((repositories ?? []).map(async (repository) => {
    const { owner, name } = ownerName(repository);
    const items = [];
    let cursor = null, pages = 0;
    do {
      const data = await gql(BRANCH_QUERY, { owner, name, branch, cursor }, { cwd, on });
      const repositoryNode = data?.repository;
      if (!repositoryNode) throw new Error("Repository unavailable");
      for (const node of repositoryNode.pullRequests?.nodes ?? []) {
        const head = node?.headRepository?.nameWithOwner;
        if (node?.headRefName === branch && (!head || remoteSet.has(head.toLowerCase()))) {
          items.push({ ...node, repository });
        }
      }
      cursor = nextCursor(repositoryNode.pullRequests);
      if (++pages >= 10 && cursor) throw new Error("Too many pull requests for this branch.");
    } while (cursor);
    return items;
  }));
  const fulfilled = results.filter((r) => r.status === "fulfilled");
  if (!fulfilled.length && results.some((r) => r.status === "rejected")) throw results.find((r) => r.status === "rejected").reason;
  const merged = new Map();
  for (const result of fulfilled) {
    for (const pr of result.value) merged.set(pr.id ?? `${pr.repository}#${pr.number}`, pr);
  }
  return [...merged.values()].sort(
    (a, b) => (b.state === "OPEN") - (a.state === "OPEN") || String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")),
  );
}

// Full PR detail, including comments, reviews, threads, reviewers and checks.
export async function prDetail(repository, number, cwd, on) {
  const { owner, name } = ownerName(repository);
  const data = await gql(DETAIL_QUERY, { owner, name, number }, { cwd, on });
  const repositoryNode = data?.repository;
  const current = repositoryNode?.pullRequest;
  if (!current) throw new Error("Pull request not found or inaccessible.");
  const pr = {
    ...current,
    repository,
    mergeMethods: mergeMethods(repositoryNode),
    autoMergeAllowed: repositoryNode?.autoMergeAllowed,
  };
  const page = async (query, connectionName, initial) =>
    readPages(initial, async (cursor) => {
      const next = await gql(query, { owner, name, number, cursor }, { cwd, on });
      return next?.repository?.pullRequest?.[connectionName];
    });
  pr.comments = await page(COMMENTS_QUERY, "comments", current.comments);
  pr.reviews = await page(REVIEWS_QUERY, "reviews", current.reviews);
  const threads = await readPages(current.reviewThreads, async (cursor) => {
    const next = await gql(THREADS_QUERY, { owner, name, number, cursor }, { cwd, on });
    return next?.repository?.pullRequest?.reviewThreads;
  });
  // `readPages` starts from the first page; threads have nested comments that
  // may need their own pages.
  pr.threads = threads.map((node) => {
    const initial = node.comments ?? { nodes: [], pageInfo: {} };
    return { ...node, comments: initial.nodes ?? [], commentPage: initial.pageInfo };
  });
  for (const thread of pr.threads) {
    let cursor = thread.commentPage?.hasNextPage ? thread.commentPage.endCursor : null;
    let pages = 0;
    while (cursor && pages++ < 30) {
      const next = await gql(THREAD_COMMENTS_QUERY, { id: thread.id, cursor }, { cwd, on });
      const connection = next?.node?.comments;
      thread.comments.push(...(connection?.nodes ?? []));
      cursor = nextCursor(connection);
    }
    delete thread.commentPage;
  }
  delete pr.reviewThreads;
  // A reviewer query can need more access than the PR itself.
  try {
    const reviewersData = await gql(REVIEWERS_QUERY, { owner, name, number }, { cwd, on });
    pr.reviewers = mergeReviewers(reviewersData?.repository?.pullRequest, pr.reviews, pr.author?.login ?? "");
  } catch (e) {
    pr.reviewers = [];
    pr.reviewersError = String(e?.message ?? e);
  }
  try {
    const checks = await gh(["pr", "view", String(number), "--repo", repository, "--json", "statusCheckRollup"], { cwd, on });
    pr.checks = checks?.statusCheckRollup ?? [];
  } catch (e) {
    pr.checks = [];
    pr.checksError = String(e?.message ?? e);
  }
  return pr;
}

export async function jobs(repository, run, cwd, on) {
  const data = await gh(["api", "--paginate", "--slurp", `repos/${repository}/actions/runs/${run}/jobs?per_page=100`], { cwd, on });
  return (Array.isArray(data) ? data : [data]).flatMap((page) => page?.jobs ?? []);
}

export async function log(repository, job, cwd, on) {
  return failedLog(job, cwd, on, repository);
}
