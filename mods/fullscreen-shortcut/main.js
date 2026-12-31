import { View, div } from "gpui-kit";
import { checking, nextCommand } from "herdr";

export default class FullscreenShortcut extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (command === "toggle") window.toggle_fullscreen();
      }
    });
  }

  render() {
    return div();
  }
}
