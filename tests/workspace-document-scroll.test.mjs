import assert from "node:assert/strict";
import test from "node:test";
import { mirroredScrollTop } from "../src/shared/workspace-scroll-model.js";

class Pane extends EventTarget {
  constructor(height) {
    super();
    this.scrollHeight = height;
  }
  clientHeight = 100;
  value = 0;
  moves = 0;
  get scrollTop() {
    return this.value;
  }
  set scrollTop(top) {
    this.value = Math.round(top);
    this.moves++;
  }
  scrollTo({ top, behavior }) {
    assert.equal(behavior, "instant");
    this.pendingKeyboardScroll = false;
    this.scrollTop = top;
  }
  scroll(top = this.scrollTop) {
    this.value = top;
    this.dispatchEvent(new Event("scroll"));
  }
}

test("mapping clamps oversized positions and handles panes without scrolling", () => {
  assert.equal(mirroredScrollTop(100, 400, 600), 150);
  assert.equal(mirroredScrollTop(2000, 400, 600), 600);
  assert.equal(mirroredScrollTop(-100, 400, 600), 0);
  assert.equal(mirroredScrollTop(100, 0, 600), 0);
  assert.equal(mirroredScrollTop(100, 400, 0), 0);
  assert.equal(mirroredScrollTop(NaN, 400, 600), 0);
});
