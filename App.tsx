// Flick — A minimalist macOS launcher for apps, files, and quick math, built with NSH.
// Rules:
// - Empty launcher shows ONLY a single search bar (no recent list, no footer clutter).
// - Default global hotkey is unset; first launch / unset hotkey opens Settings automatically.
import {
  Clipboard,
  cleanup,
  computed,
  effect,
  keymap,
  mount,
  Scroll,
  setColorScheme,
  signal,
  Text,
  untracked,
  View,
  type InputRef,
} from "nsh";
import { Application, currentWindow, displays, GlobalShortcut, Menu, Tray } from "nsh/desktop";
import { Button, Input } from "nsh/base";
import {
  hasNativeHost,
  isMacOSDesktop,
  launchApp,
  listApps,
  loadPrefs,
  openNativeFile,
  revealNativeFile,
  savePrefs,
  searchNativeFiles,
  type ThemePreference,
} from "./src/api/host";
import trayIcon from "./src/assets/tray.svg";
import { AppIcon, FileIcon, Glyph } from "./src/components/Icons";
import { MOCK_APPS, MOCK_FILES, type AppItem, type FileItem } from "./src/data/catalog";
import { formatHotkey } from "./src/lib/hotkey";
import { buildSearchOutput, parseQuery, type ResultEntry } from "./src/lib/search";
import { SettingsScreen } from "./src/screens/Settings";

const PANEL_WIDTH = 640;
const BAR_HEIGHT = 58;
const SETTINGS_HEIGHT = 464;
const MAX_LAUNCHER_HEIGHT = 424;

function Keycap(props: { keys: string; label: string }) {
  return (
    <View class="flex-row items-center gap-1.5">
      <View class="rounded border border-border bg-secondary px-1.5 py-0.5">
        <Text class="text-[11px] font-medium text-foreground">{props.keys}</Text>
      </View>
      <Text class="text-xs text-muted-foreground">{props.label}</Text>
    </View>
  );
}

function SectionHeader(props: { title: string }) {
  return (
    <View class="px-3.5 pt-2.5 pb-1">
      <Text class="text-[11px] font-semibold tracking-wider text-muted-foreground">{props.title}</Text>
    </View>
  );
}

function App() {
  const macOS = isMacOSDesktop();
  const native = hasNativeHost();

  const booted = signal(false);
  const screen = signal<"launcher" | "settings">("settings");
  const hotkey = signal<string | null>(null);
  const theme = signal<ThemePreference>("system");
  const showMenuBarIcon = signal(false);
  const launchAtLogin = signal(false);
  const hotkeyError = signal<string | null>(null);

  const query = signal("");
  const apps = signal<readonly AppItem[]>(native ? [] : MOCK_APPS);
  const nativeFiles = signal<readonly FileItem[]>([]);
  const selectedIndex = signal(0);
  const feedback = signal<{ text: string; ok?: boolean } | null>(null);

  let inputRef: InputRef | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let fileSearchTimer: ReturnType<typeof setTimeout> | undefined;
  let fileSearchSeq = 0;
  let activeRegisteredShortcut: string | null = null;

  const search = computed(() =>
    buildSearchOutput(query(), apps(), native ? nativeFiles() : MOCK_FILES, native),
  );
  const isExpanded = computed(() => query().trim().length > 0);
  const selectedEntry = computed<ResultEntry | undefined>(() => search().items[selectedIndex()]);
  const appOffset = computed(() => (search().calc ? 1 : 0));
  const fileOffset = computed(() => appOffset() + search().apps.length);

  const desiredHeight = computed(() => {
    if (screen() === "settings") return SETTINGS_HEIGHT;
    if (!isExpanded()) return BAR_HEIGHT;
    const res = search();
    if (res.items.length === 0) return BAR_HEIGHT + 112 + 36;
    let h = BAR_HEIGHT + 36 + 10;
    if (res.calc) h += 76;
    if (res.apps.length > 0) h += 28 + res.apps.length * 44;
    if (res.files.length > 0) h += 28 + res.files.length * 44;
    return Math.min(MAX_LAUNCHER_HEIGHT, Math.max(BAR_HEIGHT + 96, h));
  });

  function flash(text: string, ok = true) {
    if (feedbackTimer !== undefined) clearTimeout(feedbackTimer);
    feedback.set({ text, ok });
    feedbackTimer = setTimeout(() => {
      feedback.set(null);
      feedbackTimer = undefined;
    }, 2200);
  }

  function focusInput() {
    setTimeout(() => inputRef?.focus(), 0);
  }

  function setQueryText(next: string) {
    query.set(next);
    selectedIndex.set(0);
  }

  function positionPanel(height: number) {
    if (!macOS) return;
    const win = currentWindow();
    const list = displays();
    const primary = list.find((d) => d.primary) ?? list[0];
    if (primary) {
      const vb = primary.visibleBounds;
      const x = Math.round(vb.origin.x + (vb.size.width - PANEL_WIDTH) / 2);
      const y = Math.round(vb.origin.y + Math.max(72, vb.size.height * 0.18));
      win.setBounds({ origin: { x, y }, size: { width: PANEL_WIDTH, height } });
    } else {
      win.setBounds({ size: { width: PANEL_WIDTH, height } });
    }
  }

  function showLauncher(resetQuery = false) {
    if (resetQuery) setQueryText("");
    screen.set("launcher");
    if (macOS) {
      const win = currentWindow();
      positionPanel(untracked(desiredHeight));
      win.focus();
    }
    focusInput();
  }

  function showSettings() {
    hotkeyError.set(null);
    screen.set("settings");
    if (macOS) {
      const win = currentWindow();
      positionPanel(SETTINGS_HEIGHT);
      win.focus();
    }
  }

  function toggleWindow() {
    if (!macOS) return;
    const win = currentWindow();
    const visible = win.state()?.visible ?? false;
    const focused = win.state()?.focused ?? false;
    if (visible && focused) {
      win.hide();
      return;
    }
    if (!hotkey()) {
      showSettings();
    } else {
      showLauncher(true);
    }
  }

  async function syncGlobalShortcut(next: string | null): Promise<boolean> {
    hotkeyError.set(null);
    if (!macOS) return true;
    const prev = activeRegisteredShortcut;
    if (prev && prev !== next) {
      GlobalShortcut.unregister(prev);
      activeRegisteredShortcut = null;
    }
    if (!next) return true;
    try {
      const ok = await GlobalShortcut.register(next, toggleWindow);
      if (!ok) {
        hotkeyError.set(
          `${formatHotkey(next)} is already used by another app (e.g. Spotlight). Pick another or disable it in macOS System Settings.`,
        );
        if (prev) {
          const restored = await GlobalShortcut.register(prev, toggleWindow).catch(() => false);
          if (restored) activeRegisteredShortcut = prev;
        }
        return false;
      }
      activeRegisteredShortcut = next;
      return true;
    } catch (err) {
      hotkeyError.set(err instanceof Error ? err.message : "Failed to register global shortcut.");
      return false;
    }
  }

  async function handleSetHotkey(next: string | null): Promise<boolean> {
    const ok = await syncGlobalShortcut(next);
    if (!ok) return false;
    const saved = await savePrefs({ hotkey: next });
    hotkey.set(saved.hotkey);
    return true;
  }

  function handleSetTheme(next: ThemePreference) {
    theme.set(next);
    setColorScheme(next);
    void savePrefs({ theme: next }).catch(() => undefined);
  }

  function handleToggleMenuBarIcon(next: boolean) {
    showMenuBarIcon.set(next);
    void savePrefs({ showMenuBarIcon: next }).catch(() => undefined);
  }

  function handleToggleLaunchAtLogin(next: boolean) {
    if (!macOS) return;
    void Application.setLaunchAtLogin(next)
      .then(() => Application.launchAtLogin())
      .then((actual) => launchAtLogin.set(actual))
      .catch(() => undefined);
  }

  async function refreshApps() {
    try {
      const loaded = await listApps();
      apps.set(loaded);
    } catch {
      // Keep previous list on transient read error.
    }
  }

  function hideIfMacOS() {
    if (macOS) currentWindow().hide();
  }

  function activateEntry(entry: ResultEntry, secondary = false) {
    if (entry.kind === "calc") {
      if (secondary) {
        setQueryText(entry.calc.raw);
        flash(`Chained ${entry.calc.formatted}`);
        focusInput();
        return;
      }
      void Clipboard.writeText(entry.calc.raw).catch(() => undefined);
      flash(`Copied ${entry.calc.formatted}`);
      focusInput();
      return;
    }

    if (entry.kind === "app") {
      const target = entry.app;
      apps.update((list) =>
        list.map((a) =>
          a.id === target.id
            ? { ...a, running: true, launchCount: (a.launchCount ?? 0) + 1, lastUsedMs: Date.now() }
            : a,
        ),
      );
      void launchApp(target).catch(() => undefined);
      flash(`Opened ${target.name}`);
      setQueryText("");
      hideIfMacOS();
      if (!macOS) focusInput();
      return;
    }

    if (entry.kind === "file") {
      const file = entry.file;
      if (secondary) {
        void revealNativeFile(file).catch(() => undefined);
        flash(`Revealed ${file.name} in Finder`);
      } else {
        void openNativeFile(file).catch(() => undefined);
        flash(`Opened ${file.name}`);
      }
      setQueryText("");
      hideIfMacOS();
      if (!macOS) focusInput();
    }
  }

  function activateSelected(secondary = false) {
    if (screen() !== "launcher") return;
    const target = search().items[selectedIndex()];
    if (target) activateEntry(target, secondary);
  }

  function moveSelection(delta: number) {
    if (screen() !== "launcher") return;
    const len = search().items.length;
    if (len === 0) return;
    selectedIndex.update((idx) => (idx + delta + len) % len);
  }

  // Boot sequence: load prefs -> decide Settings vs Launcher -> register hotkey if configured.
  void (async () => {
    const prefs = await loadPrefs();
    theme.set(prefs.theme);
    setColorScheme(prefs.theme);
    hotkey.set(prefs.hotkey);
    showMenuBarIcon.set(prefs.showMenuBarIcon);

    if (prefs.hotkey) {
      const registered = await syncGlobalShortcut(prefs.hotkey);
      screen.set(registered ? "launcher" : "settings");
    } else {
      // First launch or no hotkey configured: automatically open configuration screen.
      screen.set("settings");
    }

    booted.set(true);
    void refreshApps();
    if (macOS) {
      void Application.launchAtLogin()
        .then((enabled) => launchAtLogin.set(enabled))
        .catch(() => undefined);
      positionPanel(untracked(desiredHeight));
      currentWindow().focus();
    }
    if (screen() === "launcher") focusInput();
  })();

  // Keep selected index valid when result list shrinks.
  effect(() => {
    const len = search().items.length;
    untracked(() => {
      if (len === 0 || selectedIndex() >= len) selectedIndex.set(0);
    });
  });

  // Debounced native Spotlight file search on macOS.
  if (native) {
    effect(() => {
      const parsed = parseQuery(query());
      if (fileSearchTimer !== undefined) {
        clearTimeout(fileSearchTimer);
        fileSearchTimer = undefined;
      }
      if (parsed.mode === "empty" || !parsed.effective) {
        untracked(() => nativeFiles.set([]));
        return;
      }
      const seq = ++fileSearchSeq;
      const limit = parsed.mode === "files" ? 10 : 6;
      fileSearchTimer = setTimeout(() => {
        void searchNativeFiles(parsed.effective, limit)
          .then((found) => {
            if (seq === fileSearchSeq) nativeFiles.set(found);
          })
          .catch(() => undefined);
      }, 90);
    });
  }

  // macOS desktop integration: frameless floating NSPanel, dynamic height, blur-to-hide, Tray, Menu.
  if (macOS) {
    const win = currentWindow();
    win.set({
      frame: "none",
      level: "floating",
      workspaces: "all",
      resizable: false,
      minimizable: false,
      maximizable: false,
      shadow: true,
    });

    cleanup(win.on("closePress", () => win.hide()));
    cleanup(
      win.on("focusChange", ({ focused }) => {
        if (!focused && screen() === "launcher") {
          win.hide();
        }
      }),
    );
    cleanup(
      Application.on("reopen", () => {
        if (!hotkey()) showSettings();
        else showLauncher(false);
      }),
    );
    cleanup(() => GlobalShortcut.unregisterAll());

    effect(() => {
      const h = desiredHeight();
      if (!booted()) return;
      untracked(() => positionPanel(h));
    });

    Menu.setApplicationMenu([
      {
        label: "Flick",
        submenu: [
          { role: "about" },
          { type: "separator" },
          { label: "Settings…", shortcut: "mod+,", onSelect: showSettings },
          { type: "separator" },
          { role: "hide" },
          { role: "quit" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
    ]);

    effect(() => {
      if (!booted()) return;
      if (!showMenuBarIcon()) {
        Tray.set(null);
        return;
      }
      const hk = hotkey();
      const login = launchAtLogin();
      Tray.set({
        icon: trayIcon,
        tooltip: hk ? `Flick (${formatHotkey(hk)})` : "Flick · Hotkey not set",
        onClick: toggleWindow,
        menu: [
          {
            label: hk ? `Show Flick (${formatHotkey(hk)})` : "Show Flick",
            onSelect: () => showLauncher(false),
          },
          { label: "Settings…", onSelect: showSettings },
          { type: "separator" },
          {
            label: "Launch at Login",
            checked: login,
            onSelect: () => handleToggleLaunchAtLogin(!login),
          },
          { type: "separator" },
          { label: "Quit Flick", onSelect: () => Application.quit() },
        ],
      });
    });
  }

  // Keyboard navigation & shortcuts.
  keymap.bind("down", () => moveSelection(1), { when: "always", repeat: true });
  keymap.bind("up", () => moveSelection(-1), { when: "always", repeat: true });
  keymap.bind("ctrl+n", () => moveSelection(1), { when: "always", repeat: true });
  keymap.bind("ctrl+p", () => moveSelection(-1), { when: "always", repeat: true });
  keymap.bind("mod+enter", () => activateSelected(true), { when: "always" });
  keymap.bind(
    "mod+,",
    () => {
      if (screen() === "launcher") showSettings();
      else showLauncher(false);
    },
    { when: "always" },
  );
  keymap.bind(
    "escape",
    () => {
      if (screen() === "settings") {
        showLauncher(false);
        return;
      }
      if (query().length > 0) {
        setQueryText("");
        focusInput();
      } else {
        hideIfMacOS();
      }
    },
    { when: "always" },
  );

  for (let n = 1; n <= 5; n++) {
    const slot = n - 1;
    keymap.bind(
      `mod+${n}`,
      () => {
        if (screen() !== "launcher") return;
        const entry = search().items[slot];
        if (entry) activateEntry(entry, false);
      },
      { when: "always" },
    );
  }

  const countText = computed(() => {
    const n = search().items.length;
    if (n === 0) return "No matches";
    return n === 1 ? "1 result" : `${n} results`;
  });

  const panelContent = (
    <View
      testID="flick-panel"
      class="w-full overflow-hidden bg-background"
      classList={{
        "flex-1": macOS,
        "rounded-2xl border border-border": !macOS,
      }}
    >
      <If when={screen() === "settings"}>
        <SettingsScreen
          hotkey={hotkey}
          theme={theme}
          showMenuBarIcon={showMenuBarIcon}
          launchAtLogin={launchAtLogin}
          showLaunchAtLogin={macOS}
          firstRun={() => hotkey() === null}
          errorMessage={hotkeyError}
          onSetHotkey={handleSetHotkey}
          onSetTheme={handleSetTheme}
          onToggleMenuBarIcon={handleToggleMenuBarIcon}
          onToggleLaunchAtLogin={handleToggleLaunchAtLogin}
          onQuit={macOS ? () => Application.quit() : undefined}
          onDone={() => showLauncher(false)}
        />
      </If>

      <If when={screen() === "launcher"}>
        <View testID="launcher-screen" class="bg-background" classList={{ "flex-1": macOS }}>
          {/* Single Search Bar (only element visible when empty) */}
          <View
            testID="search-bar"
            class="h-[58px] flex-row items-center gap-3 px-4"
            classList={{ "border-b border-border": isExpanded() }}
          >
            <If when={search().calc !== null}>
              <Glyph name="calc" size={19} tone="primary" />
            </If>
            <If when={search().calc === null && search().mode === "files"}>
              <Glyph name="folder" size={19} tone="primary" />
            </If>
            <If when={search().calc === null && search().mode !== "files"}>
              <Glyph name="search" size={19} tone="muted-foreground" />
            </If>

            <If when={search().mode === "files"}>
              <View testID="files-mode-badge" class="rounded-md bg-accent px-2 py-0.5">
                <Text class="text-xs font-medium text-accent-foreground">Files</Text>
              </View>
            </If>

            <Input
              ref={(el) => {
                inputRef = el;
              }}
              testID="search-input"
              accessibilityLabel="Search apps, files, or calculate"
              value={query()}
              placeholder="Search apps, files, or calculate…"
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              submitBehavior="submit"
              onChange={(e) => setQueryText(e.value)}
              onSubmit={() => activateSelected(false)}
              class="flex-1 bg-transparent text-lg text-foreground"
            />

            <If when={query().length > 0}>
              <Button
                testID="clear-button"
                accessibilityLabel="Clear search"
                onPress={() => {
                  setQueryText("");
                  focusInput();
                }}
                class="size-6 items-center justify-center rounded-full bg-secondary active:bg-border"
              >
                <Glyph name="close" size={13} tone="muted-foreground" />
              </Button>
            </If>

            <If when={!isExpanded() && feedback() !== null}>
              {() => (
                <View testID="inline-feedback" class="flex-row items-center gap-1 rounded-md bg-secondary px-2 py-0.5">
                  <Glyph name="check" size={12} tone="success" />
                  <Text class="text-xs font-medium text-foreground">{feedback()!.text}</Text>
                </View>
              )}
            </If>

            <Button
              testID="open-settings-btn"
              accessibilityLabel="Open settings"
              onPress={showSettings}
              class="size-7 items-center justify-center rounded-lg active:bg-secondary"
            >
              <Glyph name="settings" size={15} tone="muted-foreground" />
            </Button>
          </View>

          {/* Expanded Results & Minimal Footer (completely hidden when input is empty) */}
          <If when={isExpanded()}>
            <Scroll testID="results-scroll" class="max-h-[330px]" classList={{ "flex-1": macOS }}>
              <View class="pb-2">
                {/* Calculator Hero Answer */}
                <If when={search().calc !== null}>
                  {() => {
                    const calc = () => search().calc!;
                    const isSelected = () => selectedIndex() === 0;
                    return (
                      <View class="px-2 pt-2">
                        <Button
                          testID="calc-card"
                          accessibilityLabel={`Calculator result ${calc().formatted}`}
                          onPress={() => activateEntry({ kind: "calc", id: "calc-result", calc: calc() }, false)}
                          class="flex-row items-center justify-between rounded-xl border px-4 py-3"
                          classList={{
                            "border-primary/30 bg-accent": isSelected(),
                            "border-border bg-card": !isSelected(),
                          }}
                        >
                          <View class="flex-1 gap-0.5 pr-4">
                            <Text class="text-[11px] font-semibold tracking-wider text-accent-foreground">
                              CALCULATOR
                            </Text>
                            <Text class="truncate text-sm text-muted-foreground">{calc().expression}</Text>
                          </View>
                          <View class="items-end gap-0.5">
                            <Text testID="calc-answer" class="text-2xl font-semibold text-foreground">
                              {calc().formatted}
                            </Text>
                            <Text class="text-[11px] text-accent-foreground">Copy ↵</Text>
                          </View>
                        </Button>
                      </View>
                    );
                  }}
                </If>

                {/* Apps Section */}
                <If when={search().apps.length > 0}>
                  <SectionHeader title="APPS" />
                  <View class="gap-0.5 px-2">
                    <Each of={search().apps} key={(item) => item.id}>
                      {(app, idx) => {
                        const flatIndex = () => appOffset() + idx();
                        const isSelected = () => selectedIndex() === flatIndex();
                        return (
                          <Button
                            testID={`row-${app().id}`}
                            accessibilityLabel={app().name}
                            onPress={() => {
                              selectedIndex.set(flatIndex());
                              activateEntry({ kind: "app", id: app().id, app: app(), score: 0 }, false);
                            }}
                            class="h-11 flex-row items-center justify-between rounded-lg px-2.5"
                            classList={{
                              "bg-secondary": isSelected(),
                              "bg-transparent": !isSelected(),
                            }}
                          >
                            <View class="flex-1 flex-row items-center gap-3 pr-2">
                              <AppIcon app={app()} size={26} />
                              <View class="flex-1 flex-row items-center gap-2">
                                <Text class="truncate text-sm font-medium text-foreground">{app().name}</Text>
                                <If when={!!app().running}>
                                  <View class="size-1.5 rounded-full bg-success" />
                                </If>
                                <Text class="truncate text-xs text-muted-foreground">{app().subtitle}</Text>
                              </View>
                            </View>

                            <If when={isSelected()}>
                              <Text class="text-xs font-medium text-primary">Open ↵</Text>
                            </If>
                            <If when={!isSelected() && flatIndex() < 5}>
                              <Text class="text-xs text-muted-foreground">{`⌘${flatIndex() + 1}`}</Text>
                            </If>
                          </Button>
                        );
                      }}
                    </Each>
                  </View>
                </If>

                {/* Files Section */}
                <If when={search().files.length > 0}>
                  <SectionHeader title="FILES" />
                  <View class="gap-0.5 px-2">
                    <Each of={search().files} key={(item) => item.id}>
                      {(file, idx) => {
                        const flatIndex = () => fileOffset() + idx();
                        const isSelected = () => selectedIndex() === flatIndex();
                        return (
                          <Button
                            testID={`row-${file().id}`}
                            accessibilityLabel={file().name}
                            onPress={() => {
                              selectedIndex.set(flatIndex());
                              activateEntry({ kind: "file", id: file().id, file: file(), score: 0 }, false);
                            }}
                            class="h-11 flex-row items-center justify-between rounded-lg px-2.5"
                            classList={{
                              "bg-secondary": isSelected(),
                              "bg-transparent": !isSelected(),
                            }}
                          >
                            <View class="flex-1 flex-row items-center gap-3 pr-3">
                              <FileIcon kind={file().kind} size={26} />
                              <View class="flex-1 flex-row items-center gap-2">
                                <Text class="truncate text-sm font-medium text-foreground">{file().name}</Text>
                                <Text class="truncate text-xs text-muted-foreground">{file().displayDir}</Text>
                              </View>
                            </View>

                            <If when={isSelected()}>
                              <Text class="text-xs font-medium text-primary">Open ↵</Text>
                            </If>
                            <If when={!isSelected()}>
                              <Text class="text-xs text-muted-foreground">{file().modified}</Text>
                            </If>
                          </Button>
                        );
                      }}
                    </Each>
                  </View>
                </If>

                {/* Calm Empty Search State */}
                <If when={search().items.length === 0}>
                  <View testID="empty-state" class="items-center justify-center gap-1.5 px-6 py-8">
                    <Text class="text-sm font-medium text-foreground">{`No results for "${query().trim()}"`}</Text>
                    <Text class="text-xs text-muted-foreground">
                      Try an app name, file name, `f ` for files, or math like `200 - 15%`
                    </Text>
                  </View>
                </If>
              </View>
            </Scroll>

            {/* Minimal Action Footer */}
            <View testID="launcher-footer" class="h-9 flex-row items-center justify-between border-t border-border bg-muted px-4">
              <View class="flex-row items-center gap-2">
                <If when={feedback() !== null}>
                  {() => (
                    <View testID="status-feedback" class="flex-row items-center gap-1.5">
                      <If when={!!feedback()!.ok}>
                        <Glyph name="check" size={13} tone="success" />
                      </If>
                      <Text class="text-xs font-medium text-foreground">{feedback()!.text}</Text>
                    </View>
                  )}
                </If>
                <If when={feedback() === null}>
                  <View class="flex-row items-center gap-1.5">
                    <Glyph name="flick" size={13} tone="primary" />
                    <Text class="text-xs font-medium text-muted-foreground">Flick</Text>
                    <Text class="text-xs text-muted-foreground">·</Text>
                    <Text class="text-xs text-muted-foreground">{countText()}</Text>
                  </View>
                </If>
              </View>

              <View class="flex-row items-center gap-3">
                <If when={selectedEntry()?.kind === "calc"}>
                  <Keycap keys="↵" label="Copy" />
                  <Keycap keys="⌘↵" label="Chain" />
                </If>
                <If when={selectedEntry()?.kind === "app"}>
                  <Keycap keys="↵" label="Open" />
                  <Keycap keys="↑↓" label="Select" />
                </If>
                <If when={selectedEntry()?.kind === "file"}>
                  <Keycap keys="↵" label="Open" />
                  <Keycap keys="⌘↵" label="Finder" />
                </If>
                <If when={selectedEntry() === undefined}>
                  <Keycap keys="Esc" label="Clear" />
                </If>
              </View>
            </View>
          </If>
        </View>
      </If>
    </View>
  );

  if (macOS) {
    return (
      <View testID="flick-root" class="flex-1 bg-background">
        {panelContent}
      </View>
    );
  }

  // On web / non-macOS preview, float the exact-height Flick surface cleanly at the top
  // so single-bar collapse (58px) vs expanded search vs settings is visibly authentic.
  return (
    <View testID="flick-root" class="flex-1 items-center bg-muted px-4 pt-6">
      <View class="w-full max-w-[640px]">{panelContent}</View>
    </View>
  );
}

mount(App);
