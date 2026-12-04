"""
PC Control - the fixed list of things SAKI may do on your Windows PC.

HOW IT WORKS
------------
SAKI's chat model can "call tools": instead of only writing a reply, it can
say "call open_app with name='spotify'". This file defines every tool she
may call. There is NO free-form command: she can only pick an action from
ACTIONS below and fill in its parameters, and every parameter is checked.

SAFETY
------
- Risky actions (closing apps, sleep, restart, shut down) are never run
  straight away. The server shows you a Yes/No card; only YOUR click runs
  them. The model can't approve its own request.
- Closing an app is the same as clicking its X: if there is unsaved work,
  the app still asks "save changes?".
- SAKI never closes herself: windows titled "SAKI", the terminals she runs
  in, Windows Explorer and the Claude app are protected.
- Websites must be http(s) links. Restart / shut down wait 30 s and can be
  cancelled ("cancel the shutdown").
"""

import ctypes
import difflib
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse
import webbrowser
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple


class ActionError(Exception):
    """Something the user should be told ("No app called 'xyz' is open")."""


# ---------------------------------------------------------------------- #
# Windows helpers
# ---------------------------------------------------------------------- #

# Windows, terminals and apps SAKI must never close or press keys into.
PROTECTED_PROCESSES = {
    "explorer.exe", "python.exe", "pythonw.exe", "node.exe", "cmd.exe", "conhost.exe",
    "windowsterminal.exe", "powershell.exe", "pwsh.exe", "claude.exe",
}
SAKI_TITLE = "SAKI"          # the dashboard tab ("SAKI - 3D Avatar") and her terminal windows

BROWSERS = {"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe"}

# Common nicknames -> the name Windows uses in the Start menu.
APP_ALIASES = {
    "chrome": "google chrome", "edge": "microsoft edge", "vs code": "visual studio code",
    "vscode": "visual studio code", "code": "visual studio code", "calc": "calculator",
    "ppt": "powerpoint", "explorer": "file explorer", "files": "file explorer",
}

# Process names for apps whose process isn't named like the app.
APP_PROCESSES = {
    "google chrome": "chrome.exe", "microsoft edge": "msedge.exe",
    "visual studio code": "code.exe", "calculator": "calculatorapp.exe",
    "notepad": "notepad.exe",
}

VK_CONTROL, VK_SHIFT, VK_MENU, VK_TAB, VK_W = 0x11, 0x10, 0x12, 0x09, 0x57
VK_MEDIA = {"play_pause": 0xB3, "next": 0xB0, "previous": 0xB1, "stop": 0xB2}
KEYEVENTF_KEYUP = 0x0002
WM_CLOSE = 0x0010


def _press(*keys: int):
    """Press a key combination (e.g. Ctrl+W) on the window in front."""
    import win32api
    for k in keys:
        win32api.keybd_event(k, 0, 0, 0)
    for k in reversed(keys):
        win32api.keybd_event(k, 0, KEYEVENTF_KEYUP, 0)


@dataclass
class Window:
    hwnd: int
    title: str
    process: str      # e.g. "chrome.exe" (lowercase)


def _windows() -> List[Window]:
    """Visible top-level windows with a title, front-most first."""
    import psutil
    import win32gui
    import win32process
    found: List[Window] = []

    def visit(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd):
            return True
        title = win32gui.GetWindowText(hwnd).strip()
        if not title or title in ("Program Manager", "Windows Input Experience"):
            return True
        try:
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            process = psutil.Process(pid).name().lower()
        except Exception:
            return True
        found.append(Window(hwnd, title, process))
        return True

    win32gui.EnumWindows(visit, None)
    return found


def _is_protected(w: Window) -> bool:
    return w.process in PROTECTED_PROCESSES or SAKI_TITLE in w.title


def _focus(w: Window):
    """Bring a window to the front (restoring it if minimized)."""
    import win32con
    import win32gui
    if win32gui.IsIconic(w.hwnd):
        win32gui.ShowWindow(w.hwnd, win32con.SW_RESTORE)
    # Windows only lets the app the user is using move windows to the
    # front; tapping Alt first is the standard way around that rule.
    _press(VK_MENU)
    try:
        win32gui.SetForegroundWindow(w.hwnd)
    except Exception:
        raise ActionError(f"Windows didn't let me switch to '{w.title}'")
    time.sleep(0.2)


def _clean(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", text.lower()).strip()


# ---------------------------------------------------------------------- #
# Installed apps (from the Start menu)
# ---------------------------------------------------------------------- #

class AppIndex:
    """Every app in your Start menu (name -> launch ID), loaded once in the background."""

    def __init__(self):
        self._apps: Optional[Dict[str, Tuple[str, str]]] = None   # clean name -> (name, AppID)
        self._lock = threading.Lock()

    def load(self) -> Dict[str, Tuple[str, str]]:
        with self._lock:
            if self._apps is None:
                command = ("[Console]::OutputEncoding=[Text.Encoding]::UTF8; "
                           "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress")
                out = subprocess.run(["powershell", "-NoProfile", "-Command", command],
                                     capture_output=True, text=True, encoding="utf-8",
                                     timeout=30, creationflags=subprocess.CREATE_NO_WINDOW)
                items = json.loads(out.stdout or "[]")
                if isinstance(items, dict):
                    items = [items]
                self._apps = {_clean(i["Name"]): (i["Name"], i["AppID"]) for i in items
                              if i.get("Name") and i.get("AppID")}
            return self._apps

    def find(self, name: str) -> Optional[Tuple[str, str]]:
        """Best match for what the user called the app -> (Start menu name, AppID)."""
        apps = self.load()
        wanted = _clean(APP_ALIASES.get(_clean(name), name))
        if not wanted:
            return None
        if wanted in apps:
            return apps[wanted]
        starts = [k for k in apps if k.startswith(wanted)]
        if starts:
            return apps[min(starts, key=len)]
        inside = [k for k in apps if f" {wanted} " in f" {k} "]
        if inside:
            return apps[min(inside, key=len)]
        close = difflib.get_close_matches(wanted, list(apps), n=1, cutoff=0.75)
        return apps[close[0]] if close else None


APPS = AppIndex()


def _matching_windows(name: str) -> List[Window]:
    """Open windows that belong to the app the user named (protected ones left out)."""
    wanted = _clean(APP_ALIASES.get(_clean(name), name))
    if not wanted:
        return []
    found = APPS.find(name)
    start_name = _clean(found[0]) if found else wanted
    process = APP_PROCESSES.get(start_name)
    matches = []
    for w in _windows():
        if _is_protected(w):
            continue
        proc = w.process.removesuffix(".exe")
        title = _clean(w.title)
        if (w.process == process or proc == wanted.replace(" ", "")
                or wanted in title or start_name in title):
            matches.append(w)
    return matches


# ---------------------------------------------------------------------- #
# The actions
# ---------------------------------------------------------------------- #

def open_app(name: str) -> str:
    found = APPS.find(name)
    if not found:
        raise ActionError(f"I couldn't find an app called '{name}' in your Start menu")
    app_name, app_id = found
    if re.match(r"^[a-zA-Z]:\\", app_id) and Path(app_id).exists():
        os.startfile(app_id)               # a plain .exe / shortcut path
    else:                                  # Store apps and Start menu IDs
        subprocess.Popen(["explorer.exe", f"shell:AppsFolder\\{app_id}"])
    return f"Opened {app_name}"


def close_app_preview(name: str) -> str:
    windows = _matching_windows(name)
    if not windows:
        raise ActionError(f"No open window matches '{name}'")
    titles = ", ".join(f"'{w.title[:60]}'" for w in windows[:4])
    more = f" and {len(windows) - 4} more" if len(windows) > 4 else ""
    return f"Close {len(windows)} window{'s' if len(windows) > 1 else ''}: {titles}{more}?"


def close_app(name: str) -> str:
    import win32gui
    windows = _matching_windows(name)
    if not windows:
        raise ActionError(f"No open window matches '{name}'")
    for w in windows:
        win32gui.PostMessage(w.hwnd, WM_CLOSE, 0, 0)   # = clicking its X
    return f"Closed {len(windows)} window{'s' if len(windows) > 1 else ''} of {name} (unsaved work still asks first)"


def switch_to_app(name: str) -> str:
    windows = _matching_windows(name)
    if not windows:
        raise ActionError(f"No open window matches '{name}'")
    _focus(windows[0])
    return f"Switched to '{windows[0].title[:60]}'"


def list_open_windows() -> str:
    windows = [w for w in _windows() if not _is_protected(w)]
    if not windows:
        return "No other windows are open"
    return "Open windows (front first): " + "; ".join(
        f"{w.title[:50]} [{w.process.removesuffix('.exe')}]" for w in windows[:15])


def open_website(url: str) -> str:
    url = url.strip()
    if not re.match(r"^https?://", url, re.IGNORECASE):
        if re.match(r"^[\w.-]+\.[a-z]{2,}(/.*)?$", url, re.IGNORECASE):
            url = "https://" + url
        else:
            raise ActionError("Only web addresses (http/https) can be opened")
    webbrowser.open_new_tab(url)
    return f"Opened {url} in a new tab"


def web_search(query: str, site: str = "google") -> str:
    q = urllib.parse.quote_plus(query.strip())
    if not q:
        raise ActionError("Nothing to search for")
    url = (f"https://www.youtube.com/results?search_query={q}" if site == "youtube"
           else f"https://www.google.com/search?q={q}")
    webbrowser.open_new_tab(url)
    return f"Searched {'YouTube' if site == 'youtube' else 'Google'} for '{query}'"


def _browser_window() -> Window:
    """The front-most browser window that isn't showing SAKI's own tab."""
    windows = [w for w in _windows() if w.process in BROWSERS]
    if not windows:
        raise ActionError("No browser window is open")
    for w in windows:
        if SAKI_TITLE not in w.title:
            return w
    raise ActionError("The only browser tab in front is me (SAKI). Open the tab you mean in front, "
                      "or keep me in my own browser window")


def close_tab() -> str:
    w = _browser_window()
    _focus(w)
    _press(VK_CONTROL, VK_W)
    return f"Closed the tab '{w.title[:60]}'"


def switch_tab(direction: str = "next") -> str:
    w = _browser_window()
    _focus(w)
    if direction == "previous":
        _press(VK_CONTROL, VK_SHIFT, VK_TAB)
    else:
        _press(VK_CONTROL, VK_TAB)
    return f"Switched to the {direction} tab"


def _volume():
    """The speakers' volume control (Windows Core Audio via pycaw)."""
    import comtypes
    try:
        comtypes.CoInitialize()      # needed once per thread for COM
    except OSError:
        pass
    from pycaw.pycaw import AudioUtilities
    speakers = AudioUtilities.GetSpeakers()
    if hasattr(speakers, "EndpointVolume"):           # newer pycaw
        return speakers.EndpointVolume
    from comtypes import CLSCTX_ALL                    # older pycaw
    from pycaw.pycaw import IAudioEndpointVolume
    from ctypes import POINTER, cast
    interface = speakers.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
    return cast(interface, POINTER(IAudioEndpointVolume))


def get_volume() -> int:
    return round(_volume().GetMasterVolumeLevelScalar() * 100)


def set_volume(percent: Optional[int] = None, change: Optional[int] = None,
               mute: Optional[bool] = None) -> str:
    vol = _volume()
    if mute is not None:
        vol.SetMute(1 if mute else 0, None)
        if percent is None and change is None:
            return "Muted" if mute else "Unmuted"
    current = round(vol.GetMasterVolumeLevelScalar() * 100)
    target = percent if percent is not None else current + (change or 0)
    target = max(0, min(100, int(target)))
    vol.SetMasterVolumeLevelScalar(target / 100, None)
    if target > 0 and mute is None:
        vol.SetMute(0, None)
    return f"Volume {current}% -> {target}%"


def media(command: str) -> str:
    key = VK_MEDIA.get(command)
    if key is None:
        raise ActionError(f"Unknown media command '{command}'")
    _press(key)
    return {"play_pause": "Pressed play/pause", "next": "Skipped to the next track",
            "previous": "Went back a track", "stop": "Stopped playback"}[command]


def system_status() -> str:
    import psutil
    parts = []
    battery = psutil.sensors_battery()
    if battery:
        parts.append(f"battery {round(battery.percent)}% ({'charging' if battery.power_plugged else 'on battery'})")
    parts.append(f"CPU {psutil.cpu_percent(interval=0.3):.0f}%")
    mem = psutil.virtual_memory()
    parts.append(f"memory {mem.percent:.0f}% used ({mem.available / 2**30:.1f} GB free)")
    disk = psutil.disk_usage(os.environ.get("SystemDrive", "C:") + "\\")
    parts.append(f"C: drive {disk.free / 2**30:.0f} GB free")
    return "PC status: " + ", ".join(parts)


FOLDERS = {"downloads": "shell:Downloads", "documents": "shell:Personal", "desktop": "shell:Desktop",
           "pictures": "shell:My Pictures", "music": "shell:My Music", "videos": "shell:My Video"}


def open_folder(name: str) -> str:
    target = FOLDERS.get(name.lower())
    if not target:
        raise ActionError(f"I can open these folders: {', '.join(FOLDERS)}")
    subprocess.Popen(["explorer.exe", target])
    return f"Opened your {name.capitalize()} folder"


def lock_pc() -> str:
    ctypes.windll.user32.LockWorkStation()
    return "Locked the PC"


def sleep_pc() -> str:
    # Give the reply a moment to reach the browser before the PC sleeps.
    threading.Timer(3, lambda: ctypes.windll.powrprof.SetSuspendState(False, True, False)).start()
    return "Putting the PC to sleep in 3 seconds"


POWER_DELAY = 30   # seconds: time to say "cancel the shutdown"


def restart_pc() -> str:
    subprocess.run(["shutdown", "/r", "/t", str(POWER_DELAY), "/c", "SAKI: restarting"],
                   check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return f"Restarting in {POWER_DELAY} seconds (say 'cancel the shutdown' to stop it)"


def shutdown_pc() -> str:
    subprocess.run(["shutdown", "/s", "/t", str(POWER_DELAY), "/c", "SAKI: shutting down"],
                   check=True, creationflags=subprocess.CREATE_NO_WINDOW)
    return f"Shutting down in {POWER_DELAY} seconds (say 'cancel the shutdown' to stop it)"


def cancel_shutdown() -> str:
    result = subprocess.run(["shutdown", "/a"], capture_output=True,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode != 0:
        raise ActionError("There was no restart or shutdown to cancel")
    return "Cancelled the restart/shutdown"


# ---------------------------------------------------------------------- #
# The list the model sees
# ---------------------------------------------------------------------- #

@dataclass
class Action:
    run: Callable[..., str]
    description: str
    parameters: dict = field(default_factory=lambda: {"type": "object", "properties": {}})
    risky: bool = False
    # For risky actions: what the Yes/No card says (may raise ActionError if
    # there is nothing to do, e.g. that app isn't open).
    preview: Optional[Callable[..., str]] = None


def _params(props: dict, required: List[str]) -> dict:
    return {"type": "object", "properties": props, "required": required, "additionalProperties": False}


_NAME = {"name": {"type": "string", "description": "App name as the user said it, e.g. 'chrome', 'spotify', 'vs code'"}}

ACTIONS: Dict[str, Action] = {
    "open_app": Action(open_app, "Open an installed app (searches the Start menu).", _params(_NAME, ["name"])),
    "close_app": Action(close_app, "Close all windows of an open app, like clicking X (unsaved work still prompts).",
                        _params(_NAME, ["name"]), risky=True, preview=close_app_preview),
    "switch_to_app": Action(switch_to_app, "Bring an open app's window to the front.", _params(_NAME, ["name"])),
    "list_open_windows": Action(list_open_windows, "List the open windows, to find the right app name."),
    "open_website": Action(open_website, "Open a website in a new browser tab.",
                           _params({"url": {"type": "string", "description": "e.g. 'youtube.com' or a full https link"}}, ["url"])),
    "web_search": Action(web_search, "Search Google or YouTube in a new tab.",
                         _params({"query": {"type": "string"},
                                  "site": {"type": "string", "enum": ["google", "youtube"]}}, ["query"])),
    "close_tab": Action(close_tab, "Close the current tab of the front-most browser window (never SAKI's own tab)."),
    "switch_tab": Action(switch_tab, "Go to the next or previous tab in the front-most browser window.",
                         _params({"direction": {"type": "string", "enum": ["next", "previous"]}}, [])),
    "set_volume": Action(set_volume, "Change the PC's volume: set a percent, change it by an amount, or mute/unmute.",
                         _params({"percent": {"type": "integer", "minimum": 0, "maximum": 100},
                                  "change": {"type": "integer", "minimum": -100, "maximum": 100,
                                             "description": "e.g. 10 = louder, -10 = quieter"},
                                  "mute": {"type": "boolean"}}, [])),
    "media": Action(media, "Control music/video playback (Spotify, YouTube, ...).",
                    _params({"command": {"type": "string", "enum": list(VK_MEDIA)}}, ["command"])),
    "system_status": Action(system_status, "Battery, CPU, memory and disk space."),
    "open_folder": Action(open_folder, "Open one of the user's folders in File Explorer.",
                          _params({"name": {"type": "string", "enum": list(FOLDERS)}}, ["name"])),
    "lock_pc": Action(lock_pc, "Lock the PC (back to the sign-in screen)."),
    "sleep_pc": Action(sleep_pc, "Put the PC to sleep.", risky=True,
                       preview=lambda: "Put the PC to sleep now?"),
    "restart_pc": Action(restart_pc, f"Restart the PC (after {POWER_DELAY} s).", risky=True,
                         preview=lambda: f"Restart the PC? (in {POWER_DELAY} seconds, unsaved work may be lost)"),
    "shutdown_pc": Action(shutdown_pc, f"Shut down the PC (after {POWER_DELAY} s).", risky=True,
                          preview=lambda: f"Shut down the PC? (in {POWER_DELAY} seconds, unsaved work may be lost)"),
    "cancel_shutdown": Action(cancel_shutdown, "Cancel a restart or shutdown that is counting down."),
}


# Words that suggest a PC request (English + Hinglish). The tool list makes a
# message ~10x bigger (Groq's per-minute token limit), so ordinary chat is sent
# without it; only messages matching this (or the turn right after an action) get it.
_PC_WORDS = re.compile(
    r"\b(open|opens|close|closes|launch|start|quit|exit|switch|minimi[sz]e|"
    r"khol\w*|band|chalu|chala\w*|baja\w*|lagao|laga\s*do|hatao|"
    r"play|pause|resume|stop|next|previous|prev|skip|song|songs|gaana|gana|music|track|"
    r"volume|awaaz|aawaz|awaz|loud\w*|quiet\w*|mute|unmute|"
    r"tab|tabs|browser|website|site|url|link|search|google|youtube|"
    r"battery|charg\w*|cpu|ram|disk|storage|space|"
    r"lock|sleep|restart|reboot|shut\s*down|shutdown|cancel|"
    r"folder|downloads|documents|desktop|pictures|videos|"
    r"app|apps|window|windows|pc|laptop|computer)\b",
    re.IGNORECASE)


def wants_pc_action(text: str) -> bool:
    """Might this message ask SAKI to do something on the PC?"""
    return bool(_PC_WORDS.search(text or ""))


def tool_specs() -> List[dict]:
    """The actions in the format the chat model expects ("tools")."""
    return [{"type": "function", "function": {"name": name, "description": a.description,
                                               "parameters": a.parameters}}
            for name, a in ACTIONS.items()]


def _check_args(name: str, args: object) -> dict:
    """Only known actions, only declared parameters, right types. Blocks anything odd."""
    if name not in ACTIONS:
        raise ActionError(f"Unknown action '{name}'")
    if not isinstance(args, dict):
        raise ActionError("Bad parameters")
    props = ACTIONS[name].parameters.get("properties", {})
    clean = {}
    for key, value in args.items():
        spec = props.get(key)
        if spec is None or value is None:
            continue                                  # ignore made-up parameters
        kind = spec.get("type")
        if kind == "string" and not isinstance(value, str):
            raise ActionError(f"'{key}' must be text")
        if kind == "integer" and (not isinstance(value, (int, float)) or isinstance(value, bool)):
            raise ActionError(f"'{key}' must be a number")
        if kind == "boolean" and not isinstance(value, bool):
            raise ActionError(f"'{key}' must be true or false")
        if "enum" in spec and value not in spec["enum"]:
            raise ActionError(f"'{key}' must be one of {spec['enum']}")
        if isinstance(value, str) and len(value) > 300:
            raise ActionError(f"'{key}' is too long")
        clean[key] = int(value) if kind == "integer" else value
    for key in ACTIONS[name].parameters.get("required", []):
        if key not in clean:
            raise ActionError(f"Missing '{key}'")
    return clean


def is_risky(name: str) -> bool:
    return name in ACTIONS and ACTIONS[name].risky


def preview(name: str, args: object) -> str:
    """Text for the Yes/No card of a risky action (raises ActionError if there's nothing to do)."""
    clean = _check_args(name, args)
    action = ACTIONS[name]
    return action.preview(**clean) if action.preview else f"Run {name}?"


def run(name: str, args: object) -> str:
    """Run one action and return a short result sentence. Raises ActionError for user-facing problems."""
    clean = _check_args(name, args)
    try:
        return ACTIONS[name].run(**clean)
    except ActionError:
        raise
    except Exception as e:
        raise ActionError(f"{name} failed: {e}") from e


def warm_up():
    """Load the Start menu app list in the background so the first 'open X' is fast."""
    threading.Thread(target=APPS.load, daemon=True).start()
