// The small pieces of branch-pr's UI kit that the Git panel's PR tab uses.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { settings, theme } from "herdr";

export const TEXT = { badge: 10, caption: 11, small: 12, body: 13 };
export const SPIN_MS = 1400;

export const codeFont = () => settings().font_family ?? "JetBrains Mono";

export const Icon = (name, size = 14) =>
  svg(`mods/git-panel/pr-icons/${name}.svg`).size(size).flex_none();

export const Message = (text, error = false) => {
  const t = theme();
  return div()
    .flex_none()
    .p(8)
    .text_size(TEXT.small)
    .whitespace_normal()
    .text_color(error ? t.ansi1 : t.dim)
    .child(String(text ?? ""));
};

export const Markdown = (id, text) =>
  TextView.markdown(id, text)
    .text_size(TEXT.body)
    .w_full()
    .min_w(0)
    .scrollable(false)
    .selectable(true);

export function CodeBlock(text) {
  const t = theme();
  return div()
    .flex_none()
    .p(8)
    .rounded(6)
    .bg(t.canvas)
    .text_size(TEXT.small)
    .font_family(codeFont())
    .text_color(t.muted)
    .child(String(text ?? ""));
}

export function Chevron(open) {
  const t = theme();
  return div().w(14).flex_none().flex().items_center().justify_center()
    .child(Icon(open ? "chevron-down" : "chevron-right", 12).text_color(t.dim));
}

export const stateIcon = (status, t, size = 15) =>
  Icon(status.icon, size).text_color(t[status.color]).accessibility_label(status.label);

export const checkIcon = (status, t, size = 14) =>
  Icon(`check-${status.kind}`, size)
    .text_color(t[status.color])
    .accessibility_label(status.label)
    .when(status.kind === "running", (el) => el.spin(SPIN_MS));

export function GroupHeader({ id, label, count, icon, collapsed = false, divided = false, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(30)
    .flex_none()
    .px(8)
    .gap(6)
    .items_center()
    .text_size(TEXT.caption)
    .text_color(t.muted)
    .when(divided, (el) => el.mt(6).pt(2).h(34).border_t(1).border_color(t.border))
    .when(Boolean(onClick), (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => onClick(cx))
        .child(Chevron(!collapsed)),
    )
    .when(Boolean(icon), (el) => el.child(icon))
    .child(div().flex_none().font_medium().child(label))
    .when(count !== undefined && count !== null, (el) =>
      el.child(div().flex_none().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(TEXT.badge).text_color(t.muted).child(String(count))),
    )
    .child(div().flex_1());
}

export function SubTab({ id, label, count, icon, active, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(32)
    .flex_none()
    .mb(-1)
    .gap(6)
    .items_center()
    .border_b(2)
    .border_color(active ? t.foreground : t.background)
    .text_size(TEXT.small)
    .text_color(active ? t.foreground : t.muted)
    .cursor_pointer()
    .hover((s) => s.text_color(t.foreground))
    .role("tab")
    .aria_selected(Boolean(active))
    .on_click((_e, cx) => onClick(cx))
    .when(Boolean(icon), (el) => el.child(icon))
    .child(label)
    .when(count !== undefined && count !== null, (el) =>
      el.child(div().flex_none().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(TEXT.badge).text_color(t.muted).child(String(count))),
    );
}

export function Stat({ id, value, label, color, detail, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .flex_none()
    .gap(4)
    .items_center()
    .text_size(TEXT.small)
    .tooltip(detail)
    .when(Boolean(onClick), (el) =>
      el.cursor_pointer().hover((s) => s.underline()).on_click((_e, cx) => onClick(cx)),
    )
    .child(div().text_color(t.dim).child(label))
    .child(div().font_medium().text_color(color).child(value));
}

export function Row({ id, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(28)
    .flex_none()
    .px(8)
    .gap(6)
    .items_center()
    .rounded(7)
    .when(Boolean(onClick), (el) =>
      el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)),
    );
}

export function PRRow({ id, icon, title, meta, number, checks, selected = false, onClick }) {
  const t = theme();
  return v_flex()
    .id(id)
    .flex_none()
    .px(8)
    .py(7)
    .gap(3)
    .rounded(7)
    .cursor_pointer()
    .when(selected, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(icon)
        .child(div().flex_1().min_w(0).truncate().child(title))
        .when(Boolean(checks), (el) => el.child(checks)),
    )
    .child(
      h_flex()
        .pl(23)
        .gap(8)
        .items_center()
        .text_size(TEXT.caption)
        .text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(meta))
        .child(div().flex_none().font_family(codeFont()).child(number)),
    );
}

export const halfTone = (color) => `${String(color).slice(0, 7)}80`;
