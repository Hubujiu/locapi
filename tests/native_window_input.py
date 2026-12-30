"""Locate and exercise named controls in the isolated GTK accessibility tree."""
from pathlib import Path
import re
import time

# Only test setup imports the source tree. The shipped app bundles these
# modules into chunks, so it no longer has loose runtime.mjs or core.mjs.
FIXTURE_SRC = Path(__file__).resolve().parents[1] / "src"


def focused():
    from gi.repository import Atspi, GLib
    def visit(node):
        if node.get_state_set().contains(Atspi.StateType.FOCUSED):
            return node.get_name()
        for i in range(node.get_child_count()):
            child = node.get_child_at_index(i)
            if child:
                found = visit(child)
                if found: return found
        return None
    try:
        return visit(Atspi.get_desktop(0))
    except GLib.Error:
        return None


def window_controls(win, keys, paste, until):
    from gi.repository import GLib
    import gi
    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi

    inputs = (Atspi.Role.ENTRY, Atspi.Role.TEXT, Atspi.Role.PASSWORD_TEXT, Atspi.Role.GROUPING)

    def find(node, title, role, within, frame, last):
        if frame is True and node.get_role() == Atspi.Role.FRAME:
            frame = node.get_extents(Atspi.CoordType.WINDOW)
        if within is not None and node.get_name() == within:
            within = None
        if within is None and (title is None or node.get_name() == title) and (role is None or node.get_role() in (role if isinstance(role, tuple) else (role,))):
            rect = node.get_extents(Atspi.CoordType.WINDOW)
            if frame is not None and (frame is True or rect.x < 0 or rect.y < 0 or
                                      rect.x + rect.width > frame.width or
                                      rect.y + rect.height > frame.height):
                return None
            if rect.width > 0 and rect.height > 0:
                # A long URL reports its full text width, including the part
                # scrolled under the adjacent HTTP version picker.
                offset = min(rect.width // 2, 32) if title == "请求 URL" else rect.width // 2
                return rect.x + offset, rect.y + rect.height // 2
        indices = range(node.get_child_count())
        for index in reversed(indices) if last else indices:
            child = node.get_child_at_index(index)
            if child:
                found = find(child, title, role, within, frame, last)
                if found:
                    return found
        return None

    def locate(title, role, within=None, *, in_frame=False, last=False):
        # GTK enforces the app's minimum size even when X11 requests a smaller window.
        try:
            return find(Atspi.get_desktop(0), title, role, within, True if in_frame else None, last)
        except GLib.Error:
            # The accessibility tree can change while the tab or dialog mounts.
            return None

    def click(title, role=None, within=None, *, last=False, hover=None):
        if hover:
            x, y = until(lambda: locate(hover, Atspi.Role.PUSH_BUTTON, in_frame=True),
                         "the hover target " + hover)
            keys("mousemove", "--window", win, str(x), str(y), "sleep", ".25")
        previous = None
        def stable():
            nonlocal previous
            point = locate(title, role, within, last=last)
            ready = point and point == previous
            previous = point
            return point if ready else None
        x, y = until(stable, "the stable native control " + title)
        keys("mousemove", "--window", win, str(x), str(y), "click", "1")
        time.sleep(.15)

    def key(chord):
        keys("key", "--clearmodifiers", chord)
        time.sleep(.15)

    def fill(title, text, role=None):
        click(title, role)
        paste(text)

    return Atspi.Role, inputs, locate, click, key, fill


def select_system_folder(folder, keys, key, paste, command, until):
    def folder_window():
        tree = command(["xwininfo","-root","-tree"],capture_output=True,text=True).stdout
        match = re.search(r'^\s*(0x\w+) "Select Folder"',tree,re.MULTILINE)
        return match.group(1) if match else None
    chooser = until(folder_window,"the GTK folder chooser")
    keys("windowraise",chooser,"windowfocus","--sync",chooser)
    # Browse from Home in the fresh system picker, then select a typed path.
    key("alt+Home")
    key("ctrl+l")
    paste(str(folder))
    key("Return")
    until(lambda: not folder_window(), "the system picker accepting the selected folder")
