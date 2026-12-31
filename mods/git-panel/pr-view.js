// The PR tab: the pull requests on the checked-out branch, and a PR's
// Overview, Comments and Checks. This is the read-only branch section from
// branch-pr, embedded in the Git panel.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import * as C from "./controls.js";
import * as prData from "./pr-data.js";
import {
  REVIEW_STATES,
  authorsOf,
  cardChecks,
  checkGroups,
  checkStatus,
  checkSummary,
  cleanLog,
  conversationEntries,
  elapsed,
  jobIdOf,
  prStats,
  prStatus,
  runIdOf,
  timeAgo,
  unresolvedThreads,
  who,
} from "./pr-model.js";
import {
  Chevron,
  CodeBlock,
  GroupHeader,
  Icon,
  Markdown,
  Message,
  PRRow,
  Row,
  Stat,
  SubTab,
  checkIcon,
  codeFont,
  halfTone,
  stateIcon,
} from "./pr-ui.js";

const PR_EVERY = 60000;
const PR_RUNNING = 15000;
const ICON = (name) => `mods/git-panel/pr-icons/${name}.svg`;
const GIT_ICON = (name) => `mods/git-panel/${name}.svg`;
const HUNK_LINES = 6;
const lastLines = (hunk) => String(hunk).split("\n").slice(-HUNK_LINES).join("\n");
const sectionOf = (value) => (value === "comments" || value === "checks" ? value : "overview");

export const prMethods = {
  // Called by reset() when the repository or branch changes.
  prReset() {
    this.prCtx = null;
    this.prRepos = [];
    this.prHasGithub = false;
    this.prBranch = null;
    this.prList = [];
    this.prListAt = 0;
    this.prListLoading = false;
    this.prListError = null;
    this.prListToken = (this.prListToken ?? 0) + 1;
    this.prNumber = null;
    this.prRepository = null;
    this.prDetail = null;
    this.prDetailKey = null;
    this.prDetailAt = 0;
    this.prDetailLoading = false;
    this.prDetailError = null;
    this.prDetailToken = (this.prDetailToken ?? 0) + 1;
    this.prJobs = {};
    this.prLogs = {};
    this.prWorkflowOpen = {};
    this.prCheckOpen = {};
    this.prThreadOpen = {};
    this.prAuthor = "";
    this.prUnresolved = false;
    this.prListIndex = 0;
  },

  prContext() {
    return JSON.stringify([this.draftId(this.on, this.root, this.repo), this.remoteKey ?? "", this.status?.branch ?? null]);
  },

  prSelected() {
    if (this.prNumber == null) return null;
    return this.prList.find((p) => p.number === this.prNumber
      && (!this.prRepository || (p.repository || this.prRepos[0] || "") === this.prRepository)) ?? null;
  },

  prDetailKeyNow() {
    const p = this.prSelected();
    return p ? `${p.repository || this.prRepos[0] || ""}#${p.number}` : null;
  },

  prRunning() {
    const { counts } = checkSummary(this.prDetail?.checks ?? []);
    return Boolean(counts.running + counts.pending);
  },

  prRefresh(cx) {
    this.prListAt = 0;
    this.prDetailAt = 0;
    this.loadPrIfNeeded(cx, true);
  },

  // Called by draw() and tick(), never by render() itself.
  loadPrIfNeeded(cx, force = false) {
    if (this.view !== "pr" || !this.root || !this.shows()) return;
    if (!this.status?.branch) {
      if (!this.prListAt) this.prListAt = Date.now();
      return;
    }
    const ctx = this.prContext();
    if (ctx !== this.prCtx) {
      this.prReset();
      this.prCtx = ctx;
      force = true;
    }
    if (this.prListLoading || this.prDetailLoading) return;
    const now = Date.now();
    const every = this.prRunning() ? PR_RUNNING : PR_EVERY;
    const listDue = force || !this.prListAt || now - this.prListAt >= every;
    if (listDue) {
      this.prLoadList(cx);
      return;
    }
    if (this.prNumber) {
      const key = this.prDetailKeyNow();
      const detailDue = force || !this.prDetail || this.prDetailKey !== key || now - this.prDetailAt >= every;
      if (detailDue) this.prLoadDetail(cx, force);
    }
  },

  prLoadList(cx) {
    if (this.prListLoading) return;
    const ctx = this.prCtx, cwd = this.root, on = this.on, branch = this.status?.branch;
    if (!cwd || !branch) return;
    const token = this.prListToken = (this.prListToken ?? 0) + 1;
    this.prListLoading = true;
    this.prListError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const repos = await prData.githubRepositories(cwd, on);
        if (token !== this.prListToken || ctx !== this.prContext()) return;
        this.prRepos = repos;
        this.prHasGithub = repos.length > 0;
        if (!repos.length) {
          this.prList = [];
          this.prBranch = branch;
          this.prListAt = Date.now();
          this.prListLoading = false;
          return;
        }
        const items = await prData.branchPRs(repos, branch, cwd, on);
        if (token !== this.prListToken || ctx !== this.prContext()) return;
        this.prList = items;
        this.prBranch = branch;
        this.prListAt = Date.now();
        if (this.prNumber != null && !this.prSelected()) this.prNumber = this.prRepository = null;
        if (this.prNumber == null && items.length === 1) {
          this.prNumber = items[0].number;
          this.prRepository = items[0].repository || this.prRepos[0] || null;
        }
        this.prListIndex = Math.max(0, Math.min(this.prListIndex ?? 0, Math.max(0, items.length - 1)));
        this.prListLoading = false;
        if (this.prNumber) this.prLoadDetail(cx);
      } catch (e) {
        if (token === this.prListToken) {
          this.prListError = String(e?.message ?? e);
          this.prListAt = Date.now();
          this.prListLoading = false;
        }
      }
      cx.notify();
    });
  },

  prLoadDetail(cx, force = false) {
    const card = this.prSelected();
    if (!card) return;
    const repository = card.repository || this.prRepos[0];
    if (!repository) return;
    const key = `${repository}#${card.number}`;
    if (!force && this.prDetailLoading) return;
    if (!force && this.prDetail && this.prDetailKey === key && Date.now() - this.prDetailAt < PR_EVERY) return;
    const ctx = this.prCtx, cwd = this.root, on = this.on;
    const token = this.prDetailToken = (this.prDetailToken ?? 0) + 1;
    this.prDetailLoading = true;
    this.prDetailError = null;
    if (this.prDetailKey !== key) {
      this.prDetail = null;
      this.prDetailKey = null;
    }
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const detail = await prData.prDetail(repository, card.number, cwd, on);
        if (token !== this.prDetailToken || ctx !== this.prContext()) return;
        this.prDetail = detail;
        this.prDetailKey = key;
        this.prDetailAt = Date.now();
      } catch (e) {
        if (token === this.prDetailToken && ctx === this.prContext()) {
          this.prDetailError = String(e?.message ?? e);
          // Keep a failed detail read on the normal retry cadence instead of
          // retrying it from every render.
          this.prDetailAt = Date.now();
        }
      }
      if (token === this.prDetailToken) {
        this.prDetailLoading = false;
        cx.notify();
      }
    });
  },

  prSelect(item, cx) {
    const card = typeof item === "object" && item !== null ? item : null;
    const number = card?.number ?? item;
    const repository = card?.repository || this.prRepos[0] || null;
    const at = this.prList.findIndex((p) => p.number === number
      && (!repository || (p.repository || this.prRepos[0] || "") === repository));
    if (at >= 0) this.prListIndex = at;
    this.prNumber = number;
    this.prRepository = repository;
    this.prDetail = null;
    this.prDetailKey = null;
    this.prDetailAt = 0;
    this.prDetailError = null;
    this.prDetailToken = (this.prDetailToken ?? 0) + 1;
    this.prDetailLoading = false;
    this.prThreadOpen = {};
    this.prWorkflowOpen = {};
    this.prCheckOpen = {};
    this.prJobs = {};
    this.prLogs = {};
    this.prAuthor = "";
    this.prUnresolved = false;
    this.prLoadDetail(cx, true);
    cx.notify();
  },

  prBack(cx) {
    if (this.prList.length <= 1) return;
    this.prNumber = this.prRepository = null;
    this.prDetail = null;
    this.prDetailKey = null;
    this.prDetailAt = 0;
    this.prDetailError = null;
    this.prDetailLoading = false;
    this.prDetailToken = (this.prDetailToken ?? 0) + 1;
    cx.notify();
  },

  prChooseSection(section, cx) {
    this.prSection = sectionOf(section);
    this.remember("prSection", this.prSection);
    cx.notify();
  },

  prGoSection(stat, cx) {
    if (stat.unresolved) {
      this.prUnresolved = true;
      this.prAuthor = "";
    }
    this.prChooseSection(stat.section === "conversation" ? "comments" : stat.section, cx);
  },

  prLoadJobs(check, cx) {
    const run = runIdOf(check);
    const repository = this.prDetail?.repository;
    if (!run || !repository) return;
    const loaded = this.prJobs[run];
    if (loaded?.jobs || loaded?.loading) return;
    const ctx = this.prCtx, cwd = this.root, on = this.on;
    this.prJobs[run] = { loading: true };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const jobs = await prData.jobs(repository, run, cwd, on);
        if (ctx === this.prContext()) this.prJobs[run] = { jobs };
      } catch (e) {
        if (ctx === this.prContext()) this.prJobs[run] = { error: String(e?.message ?? e) };
      }
      cx.notify();
    });
  },

  prLoadLog(job, cx) {
    const id = job?.id ?? job?.databaseId;
    const repository = this.prDetail?.repository;
    if (!id || !repository) return;
    const current = this.prLogs[id];
    if (current?.text !== undefined) {
      delete this.prLogs[id];
      cx.notify();
      return;
    }
    if (current?.loading) return;
    const ctx = this.prCtx, cwd = this.root, on = this.on;
    this.prLogs[id] = { loading: true };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await prData.log(repository, id, cwd, on);
        if (ctx === this.prContext()) this.prLogs[id] = { text };
      } catch (e) {
        if (ctx === this.prContext()) this.prLogs[id] = { error: String(e?.message ?? e) };
      }
      cx.notify();
    });
  },

  // Keyboard in the branch PR list. The detail's controls use Tab through tabbed().
  prKey(e, cx) {
    if (!this.root || !this.handle.is_focused() || this.prNumber || !this.prList.length) return false;
    if (e.key === "down" || e.key === "up") {
      const by = e.key === "down" ? 1 : -1;
      this.prListIndex = Math.max(0, Math.min(this.prList.length - 1, (this.prListIndex ?? 0) + by));
      cx.notify();
      return true;
    }
    if (e.key === "enter" && !e.is_held) {
      const pr = this.prList[this.prListIndex ?? 0];
      if (pr) {
        this.prSelect(pr, cx);
        return true;
      }
    }
    return false;
  },

  // ── drawing ──────────────────────────────────────────────────────────────

  prView(t, cx) {
    if (!this.status?.branch) {
      return v_flex().id("pr-view").flex_1().min_h(0).p(6)
        .child(Message("Check out a branch to see its pull requests."));
    }
    if (this.prNumber) {
      const card = this.prSelected();
      const key = this.prDetailKeyNow();
      const full = key && this.prDetailKey === key ? this.prDetail : null;
      return this.prDetailView(t, cx, full ?? card ?? { number: this.prNumber, title: `Pull request #${this.prNumber}`, url: "" });
    }
    return this.prBranchList(t, cx);
  },

  prBranchList(t, cx) {
    const branch = this.status?.branch ?? "";
    const rows = this.prList.map((p, i) => {
      const checks = cardChecks(p);
      const meta = `${who(p)} · ${timeAgo(p.updatedAt)}${this.prRepos.length > 1 && p.repository ? ` · ${p.repository}` : ""}`;
      return PRRow({
        id: `pr-${i}`,
        icon: stateIcon(prStatus(p), t),
        title: p.title,
        number: `#${p.number}`,
        meta,
        checks: checks ? checkIcon(checks, t, 14) : null,
        selected: this.handle.is_focused() && this.prListIndex === i,
        onClick: (cx) => this.prSelect(p, cx),
      });
    });
    const head = h_flex().id("pr-list-head").flex_none().px(12).py(8).gap(6).items_center().border_b(1).border_color(t.border)
      .child(Icon("pull-request", 14).text_color(t.accent))
      .child(div().flex_1().min_w(0).truncate().font_medium().child(branch))
      .when(rows.length > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`${rows.length} PR${rows.length === 1 ? "" : "s"}`)))
      .child(C.icon(t, "pr-refresh", ICON("refresh"), "Refresh pull requests", (cx) => this.prRefresh(cx),
        { spin: Boolean(this.prListLoading || this.prDetailLoading), place: "panel" }));
    let body;
    if (this.prListError) {
      body = v_flex().p(6).gap(6).child(Message(this.prListError, true))
        .child(h_flex().child(C.tool(t, "pr-retry", "Retry", (cx) => this.prRefresh(cx), { tip: "Ask GitHub again" })));
    } else if (this.prListLoading || !this.prListAt) {
      body = div().p(6).child(Message("Loading pull requests…"));
    } else if (!this.prHasGithub) {
      body = div().p(6).child(Message("This repository has no GitHub remote."));
    } else if (!rows.length) {
      body = div().p(6).child(Message(`No pull requests from ${branch}.`));
    } else {
      body = v_flex().id("pr-branch-list").flex_1().min_h(0).overflow_y_scrollbar().gap(2).children(rows);
    }
    return v_flex().id("pr-view").flex_1().min_h(0)
      .child(head)
      .child(v_flex().flex_1().min_h(0).p(6).child(body));
  },

  prDetailView(t, cx, pr) {
    const key = this.prDetailKeyNow();
    const full = key && this.prDetailKey === key ? this.prDetail : null;
    const p = full ?? pr;
    const showBack = this.prList.length > 1;
    const header = v_flex().id("pr-about").flex_none().px(12).pt(8).pb(6).gap(5)
      .child(h_flex().gap(6).items_center().min_w(0)
        .when(showBack, (el) => el.child(C.icon(t, "pr-back", ICON("chevron-left"), "Back to pull requests",
          (cx) => this.prBack(cx), { place: "panel" })))
        .child(stateIcon(prStatus(p), t, 16))
        .child(div().flex_1().min_w(0).font_medium().whitespace_normal().child(p.title || `Pull request #${p.number}`))
        .child(div().flex_none().text_size(11).text_color(t.dim).font_family(codeFont()).child(`#${p.number}`))
        .when(Boolean(p.url), (el) => el.child(C.icon(t, "pr-github", ICON("github"), "Open on GitHub",
          (cx) => cx.open_url(p.url), { place: "panel" })))
        .child(C.icon(t, "pr-refresh-detail", ICON("refresh"), "Refresh pull request", (cx) => this.prRefresh(cx),
          { spin: Boolean(this.prDetailLoading), place: "panel" })))
      .child(h_flex().gap(6).items_center().text_size(11).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().tooltip(`${p.headRefName ?? ""} → ${p.baseRefName ?? ""}`)
          .child(`${who(p)}${p.baseRefName ? ` · ${p.headRefName} → ${p.baseRefName}` : p.headRefName ? ` · ${p.headRefName}` : ""}`))
        .when(Boolean(p.updatedAt), (el) => el.child(div().flex_none().child(timeAgo(p.updatedAt)))))
      .when(Boolean(full && full.state === "OPEN"), (el) => el.child(this.prStatsRow(t, full)));
    const checks = full?.checks ?? [];
    const summary = checks.length ? checkSummary(checks).status : null;
    const tabs = h_flex().id("pr-detail-tabs").flex_none().px(12).pt(6).gap(14).items_center().border_b(1).border_color(t.border).role("tab_list")
      .child(SubTab({ id: "pr-tab-overview", label: "Overview", active: this.prSection === "overview",
        onClick: (cx) => this.prChooseSection("overview", cx) }))
      .child(SubTab({ id: "pr-tab-comments", label: "Comments", count: full ? conversationEntries(full).length : undefined,
        active: this.prSection === "comments", onClick: (cx) => this.prChooseSection("comments", cx) }))
      .child(SubTab({ id: "pr-tab-checks", label: "Checks", count: checks.length ? undefined : 0,
        icon: summary ? checkIcon(summary, t) : null, active: this.prSection === "checks",
        onClick: (cx) => this.prChooseSection("checks", cx) }));
    let body;
    if (!full) {
      if (this.prDetailError) {
        body = v_flex().gap(6).child(Message(this.prDetailError, true))
          .child(h_flex().child(C.tool(t, "pr-detail-retry", "Retry", (cx) => this.prLoadDetail(cx, true), { tip: "Ask GitHub again" })));
      } else {
        body = Message(`Loading pull request #${p.number}…`);
      }
    } else {
      if (this.prDetailError) body = v_flex().gap(4).child(Message(this.prDetailError, true));
      else body = null;
      const content = this.prSection === "comments" ? this.prComments(t, full)
        : this.prSection === "checks" ? this.prChecks(t, full)
        : this.prOverview(t, full);
      body = body ? v_flex().gap(4).child(body).child(content) : content;
    }
    return v_flex().id("pr-view").flex_1().min_h(0)
      .child(header)
      .child(tabs)
      .child(v_flex().id(`pr-body-${this.prSection}`).flex_1().min_h(0).overflow_y_scrollbar().p(6).child(body));
  },

  prStatsRow(t, pr) {
    if (!pr) return div();
    const colors = { danger: t.ansi1, waiting: t.ansi3, good: t.ansi2, none: t.muted };
    const stats = prStats(pr);
    return h_flex().id("pr-stats").px(8).py(6).gap(6).flex_wrap().items_center().rounded(6).bg(halfTone(t.raised))
      .children(stats.map((stat, i) => h_flex().flex_none().gap(6).items_center()
        .child(Stat({
          id: `pr-stat-${stat.key}`,
          value: stat.value,
          label: stat.label,
          color: colors[stat.tone] ?? t.muted,
          detail: stat.detail,
          onClick: stat.section ? (cx) => this.prGoSection(stat, cx) : null,
        }))
        .when(i < stats.length - 1, (el) => el.child(div().text_color(t.dim).child("·")))));
  },

  prOverview(t, pr) {
    if (!pr) return div();
    const out = [];
    const reviewers = pr.reviewers ?? [];
    out.push(C.heading(t, "pr-reviewers-head", "Reviewers", reviewers.length || undefined));
    if (pr.reviewersError) out.push(Message(pr.reviewersError, true));
    else if (!reviewers.length) out.push(Message("No reviewers."));
    else reviewers.forEach((reviewer, i) => {
      const status = REVIEW_STATES[reviewer.state] ?? { label: reviewer.state || "Reviewer", icon: "comment", color: "dim" };
      out.push(h_flex().id(`pr-reviewer-${i}`).flex_none().h(26).px(8).gap(6).items_center()
        .child(stateIcon(status, t, 14))
        .child(div().flex_1().min_w(0).truncate().child(reviewer.login))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(status.label)));
    });
    out.push(C.heading(t, "pr-description-head", "Description"));
    out.push(div().id("pr-description").px(8).pt(2).pb(10).min_w(0)
      .child(Markdown(`pr-description-${pr.id ?? pr.number}`, pr.body || "No description provided.")));
    return v_flex().id("pr-overview").gap(2).children(out);
  },

  prComments(t, pr) {
    const authors = authorsOf(pr);
    const unresolved = unresolvedThreads(pr).length;
    const entries = conversationEntries(pr, { author: this.prAuthor, unresolved: this.prUnresolved });
    const filters = h_flex().id("pr-comment-filters").flex_none().flex_wrap().gap(4).items_center().px(6).pb(6)
      .child(C.tool(t, "pr-author-all", "All authors", () => { this.prAuthor = ""; },
        { on: !this.prAuthor, tip: "Show comments from everyone" }))
      .children(authors.map((author, i) => C.tool(t, `pr-author-${i}`, author, () => { this.prAuthor = author; },
        { on: this.prAuthor === author, tip: `Only comments by ${author}` })))
      .child(C.tool(t, "pr-unresolved", unresolved ? `Unresolved ${unresolved}` : "Unresolved",
        () => { this.prUnresolved = !this.prUnresolved; },
        { on: this.prUnresolved, tip: "Show only unresolved review threads" }));
    const out = [filters];
    if (!entries.length) {
      out.push(Message(this.prAuthor || this.prUnresolved ? "No comments match these filters." : "No comments yet."));
    }
    entries.forEach((entry, i) => {
      const thread = entry.thread;
      const comments = thread ? thread.comments ?? [] : [entry];
      const key = String(entry.id ?? `pr-entry-${i}`);
      const open = this.prThreadOpen[key] ?? !thread?.isResolved;
      const header = h_flex().id(`pr-entry-${key}`).flex_none().h(32).px(8).gap(6).min_w(0).items_center().cursor_pointer()
        .text_size(11).text_color(thread && !thread.isResolved ? t.working : t.dim)
        .on_click((_e, cx) => { this.prThreadOpen[key] = !open; cx.notify(); })
        .child(Chevron(open))
        .child(div().flex_none().child(entry.kind))
        .when(Boolean(thread), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.accent).font_family(codeFont())
          .tooltip(`${thread.path}:${thread.line ?? ""}`).child(`${thread.path}:${thread.line ?? ""}`)))
        .when(!thread, (el) => el.child(div().flex_1()))
        .when(!open, (el) => el.child(div().flex_none().text_color(t.dim).child(who(comments[0]))));
      const block = v_flex().id(`pr-conversation-${key}`).flex_none().min_w(0)
        .when(i > 0, (el) => el.mt(4).border_t(1).border_color(t.border))
        .child(header);
      if (open) {
        const content = v_flex().px(8).pb(10).gap(8).min_w(0);
        if (thread?.comments?.[0]?.diffHunk) content.child(CodeBlock(lastLines(thread.comments[0].diffHunk)));
        comments.forEach((comment, ci) => content.child(this.prComment(t, comment, `${i}-${ci}`)));
        const url = thread?.comments?.[comments.length - 1]?.url || thread?.comments?.[0]?.url;
        if (thread && url) {
          content.child(h_flex().justify_end().child(C.tool(t, `pr-thread-open-${i}`, "Open thread on GitHub",
            (cx) => cx.open_url(url), { icon: ICON("github"), tip: "Open this review thread on GitHub" })));
        }
        block.child(content);
      }
      out.push(block);
    });
    return v_flex().id("pr-comments").min_w(0).gap(2).children(out);
  },

  prComment(t, comment, key) {
    const body = v_flex().gap(4).min_w(0)
      .child(h_flex().gap(6).items_center()
        .child(div().flex_none().font_medium().text_size(11)
          .text_color(this.prAuthor === who(comment) ? t.accent : t.foreground).child(who(comment)))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim)
          .child(timeAgo(comment.createdAt ?? comment.submittedAt)))
        .when(Boolean(comment.url), (el) => el.child(C.icon(t, `pr-copy-${key}`, GIT_ICON("copy"), "Copy link",
          (cx) => cx.write_to_clipboard(comment.url), { place: "row" }))))
      .child(Markdown(`pr-comment-${key}`, comment.body || "No comment text."));
    return body;
  },

  prChecks(t, pr) {
    if (pr.checksError) return Message(pr.checksError, true);
    const checks = pr.checks ?? [];
    if (!checks.length) return Message("No checks reported.");
    const root = v_flex().id("pr-checks-workflows").min_w(0).gap(1);
    checkGroups(checks).forEach((group, gi) => {
      const summary = checkSummary(group.checks.map((x) => x.check));
      const open = this.prWorkflowOpen[group.key] ?? Boolean(summary.counts.failure);
      root.child(GroupHeader({
        id: `pr-workflow-${gi}`,
        label: group.name,
        count: group.checks.length,
        icon: checkIcon(summary.status, t),
        collapsed: !open,
        divided: gi > 0,
        onClick: (cx) => { this.prWorkflowOpen[group.key] = !open; cx.notify(); },
      }));
      if (open) for (const item of group.checks) this.prCheckRow(root, pr, group, item, t);
    });
    return root;
  },

  prCheckRow(root, pr, group, { check, index }, t) {
    const key = `${pr.id ?? pr.number}:${index}`;
    const state = checkStatus(check);
    const expanded = Boolean(this.prCheckOpen[key]);
    const name = check.name || check.context || "Check";
    root.child(Row({
      id: `pr-check-${index}`,
      onClick: (cx) => {
        this.prCheckOpen[key] = !expanded;
        if (!expanded && group.run && !this.prJobs[group.run]?.jobs && !this.prJobs[group.run]?.loading) {
          this.prLoadJobs(check, cx);
        }
        cx.notify();
      },
    })
      .child(Chevron(expanded))
      .child(checkIcon(state, t))
      .child(div().flex_1().min_w(0).truncate().tooltip(name).child(name))
      .child(div().flex_none().text_size(10.5).text_color(t.dim)
        .child(elapsed(check.startedAt, check.completedAt) || state.label)));
    if (expanded) root.child(this.prCheckDetail(group, check, index, t));
  },

  prCheckDetail(group, check, index, t) {
    const content = v_flex().flex_none().pl(28).pr(8).py(4).gap(3).min_w(0);
    const url = check.detailsUrl || check.targetUrl;
    if (/^https:\/\//.test(url ?? "")) {
      content.child(C.tool(t, `pr-check-open-${index}`, "View on GitHub", (cx) => cx.open_url(url),
        { icon: ICON("github"), tip: "Open this check on GitHub" }));
    }
    const loaded = group.run ? this.prJobs[group.run] : null;
    if (loaded?.loading) content.child(Message("Loading job steps…"));
    if (loaded?.error) content.child(Message(loaded.error, true));
    const jobId = jobIdOf(check);
    const jobs = (loaded?.jobs ?? []).filter((job) => jobId
      ? String(job.id ?? job.databaseId) === String(jobId)
      : job.name === check.name || job.name === check.context);
    if (group.run && loaded?.jobs && !jobs.length) {
      content.child(Message("Step details are unavailable. View the workflow on GitHub."));
    }
    for (const job of jobs) this.prJobBlock(content, job, t);
    return content;
  },

  prJobBlock(content, job, t) {
    for (const step of job.steps ?? []) {
      content.child(h_flex().h(24).flex_none().gap(6).items_center().text_size(11)
        .child(checkIcon(checkStatus(step), t, 12))
        .child(div().flex_1().min_w(0).truncate().child(step.name))
        .child(div().flex_none().text_size(10.5).text_color(t.dim).child(elapsed(step.started_at, step.completed_at))));
    }
    if (job.conclusion === "failure") {
      const id = job.id ?? job.databaseId;
      const loaded = this.prLogs[id];
      content.child(C.tool(t, `pr-log-${id}`, loaded?.text !== undefined ? "Hide failed output"
        : loaded?.loading ? "Loading output…" : "Failed step output",
        (cx) => this.prLoadLog(job, cx), { tip: "Read this job's failed steps" }));
      if (loaded?.error) content.child(Message(loaded.error, true));
      if (loaded?.text !== undefined) content.child(CodeBlock(cleanLog(loaded.text) || "No failed-step output available."));
    }
  },
};
