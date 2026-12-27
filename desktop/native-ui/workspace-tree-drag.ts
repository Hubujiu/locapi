import {
  cleanup,
  computed,
  effect,
  signal,
  type GestureResponderEvent,
  type ScrollRef,
  type ViewRef,
} from "nsh";
import { sidebarRowGap } from "../../src/shared/workbench-geometry.js";
import type {
  WorkspaceTreeDrop,
  WorkspaceTreeEntry,
} from "./workspace-tree-move";
import type { RecordData } from "./workspace";

const holdDelay = 450;
const mouseDragSlop = 4;
const touchHoldSlop = 6;
type Point = { x: number; y: number };
type HeldRow = {
  owner: RecordData;
  source: WorkspaceTreeEntry;
  pointer: number;
  origin: Point;
  mouse: boolean;
  armed: boolean;
  released: boolean;
};

export function workspaceTreeDrag(p: {
  rowHeight: () => number;
  owner: () => RecordData | null;
  tree: () => ViewRef | undefined;
  viewport: () => ScrollRef | undefined;
  scrollY: () => number;
  rows: () => WorkspaceTreeEntry[];
  canStart: () => boolean;
  focus: (key: string) => void;
  drop: (
    owner: RecordData,
    source: WorkspaceTreeEntry,
    target: WorkspaceTreeDrop,
  ) => void;
}) {
  const active = signal<HeldRow | null>(null);
  const pointer = signal<Point>({ x: 0, y: 0 });
  const frame = signal<{
    left: number;
    right: number;
    originY: number;
    top: number;
    bottom: number;
  } | null>(null);
  let hold: HeldRow | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scrollTimer: ReturnType<typeof setInterval> | undefined;
  let suppressPress = "";

  function cancel() {
    clearTimeout(timer);
    clearInterval(scrollTimer);
    hold = null;
    frame.set(null);
    active.set(null);
  }
  cleanup(cancel);
  effect(() => {
    const owner = p.owner();
    const enabled = p.canStart();
    if (hold && (hold.owner !== owner || !enabled)) cancel();
  });

  const pointerInTree = computed(() => {
    const bounds = frame();
    if (!bounds) return null;
    const point = pointer();
    return {
      x: point.x - bounds.left,
      y: point.y - bounds.originY + p.scrollY(),
      width: bounds.right - bounds.left,
      viewportBottom: bounds.bottom - bounds.originY + p.scrollY(),
    };
  });
  const target = computed<WorkspaceTreeDrop | null>(() => {
    const bounds = frame(),
      source = active()?.source,
      point = pointerInTree();
    if (!bounds || !source || !point) return null;
    if (
      point.x < 0 ||
      point.x >= point.width ||
      pointer().y < bounds.top ||
      pointer().y > bounds.bottom
    )
      return null;
    const treeRowHeight = p.rowHeight();
    const rowStride = treeRowHeight + sidebarRowGap;
    const dropEdge = Math.round(treeRowHeight / 4);
    const y = point.y - sidebarRowGap;
    if (y < -sidebarRowGap) return null;
    const index = Math.floor((y + sidebarRowGap / 2) / rowStride);
    const row = p.rows()[index];
    if (!row)
      return source.parent && index >= p.rows().length
        ? { position: "inside", path: "" }
        : null;
    if (row.key === source.key || row.tcpParent) return null;
    if (
      !source.item &&
      (row.path === source.path || row.path.startsWith(source.path + "/"))
    )
      return null;
    const related = row.parent === source.parent;
    const offset = y - index * rowStride;
    if (
      !row.item &&
      (!related || (offset >= dropEdge && offset <= treeRowHeight - dropEdge))
    )
      return row.path === source.parent
        ? null
        : { position: "inside", path: row.path, key: row.key };
    if (!related) return null;
    return {
      position: offset < treeRowHeight / 2 ? "before" : "after",
      target: row,
    };
  });

  function finishDrop(gesture: HeldRow) {
    const drop = target();
    cancel();
    if (drop && gesture.owner === p.owner())
      p.drop(gesture.owner, gesture.source, drop);
  }

  async function lift(gesture: HeldRow) {
    if (hold !== gesture || gesture.armed) return;
    gesture.armed = true;
    suppressPress = gesture.source.key;
    active.set(gesture);
    p.focus(gesture.source.key);
    const [tree, viewport] = await Promise.all([
      p.tree()?.measure(),
      p.viewport()?.measure(),
    ]);
    if (hold !== gesture) return;
    if (!tree || !viewport) {
      cancel();
      return;
    }
    frame.set({
      left: tree.pagePosition.x,
      right: tree.pagePosition.x + tree.bounds.size.width,
      originY: tree.pagePosition.y + p.scrollY(),
      top: viewport.pagePosition.y,
      bottom: viewport.pagePosition.y + viewport.bounds.size.height,
    });
    if (gesture.released) {
      finishDrop(gesture);
      return;
    }
    scrollTimer = setInterval(() => {
      const point = pointer(),
        bounds = frame();
      if (
        !bounds ||
        point.x < bounds.left ||
        point.x > bounds.right ||
        point.y < bounds.top ||
        point.y > bounds.bottom
      )
        return;
      const margin = 26;
      const step =
        point.y < bounds.top + margin
          ? -10
          : point.y > bounds.bottom - margin
            ? 10
            : 0;
      if (step)
        p.viewport()?.scrollTo({
          y: Math.max(0, p.scrollY() + step),
          animated: false,
        });
    }, 32);
  }

  const matches = (e: GestureResponderEvent) => hold?.pointer === e.identifier;
  function move(e: GestureResponderEvent) {
    const gesture = hold;
    if (!gesture || gesture.pointer !== e.identifier || gesture.released)
      return;
    if (!gesture.armed) {
      const distance = Math.hypot(
        e.pageX - gesture.origin.x,
        e.pageY - gesture.origin.y,
      );
      if (gesture.mouse && distance >= mouseDragSlop) void lift(gesture);
      else if (!gesture.mouse && distance > touchHoldSlop) {
        cancel();
        return;
      }
    }
    const point = pointer();
    if (point.x !== e.pageX || point.y !== e.pageY)
      pointer.set({ x: e.pageX, y: e.pageY });
  }
  function release(e: GestureResponderEvent) {
    const gesture = hold;
    if (!gesture || gesture.pointer !== e.identifier || gesture.released)
      return;
    if (gesture.mouse && !gesture.armed) move(e);
    if (!gesture.armed) {
      cancel();
      return;
    }
    pointer.set({ x: e.pageX, y: e.pageY });
    gesture.released = true;
    if (frame()) finishDrop(gesture);
  }

  function handlers(entry: () => WorkspaceTreeEntry) {
    return {
      onTouchStart(e: GestureResponderEvent) {
        if (hold && !hold.released) {
          cancel();
          return;
        }
        if (hold) cancel();
        if (!p.canStart() || entry().tcpParent) return;
        const owner = p.owner();
        if (!owner) return;
        suppressPress = "";
        const origin = { x: e.pageX, y: e.pageY };
        const gesture: HeldRow = {
          owner,
          source: entry(),
          pointer: e.identifier,
          origin,
          mouse: e.pointerType === "mouse",
          armed: false,
          released: false,
        };
        pointer.set(origin);
        hold = gesture;
        if (!gesture.mouse)
          timer = setTimeout(() => void lift(gesture), holdDelay);
      },
      onTouchMove: move,
      onTouchEnd: release,
      onTouchCancel: cancel,
      onMoveShouldSetResponder: (e: GestureResponderEvent) =>
        matches(e) && !!hold?.armed,
      onResponderGrant: () => true,
      onResponderMove: move,
      onResponderRelease: release,
      onResponderTerminate: cancel,
    };
  }
  return {
    active,
    target,
    pointerInTree,
    handlers,
    cancel,
    consumesPress: (key: string, clickCount: number) =>
      clickCount > 0 && suppressPress === key,
  };
}
