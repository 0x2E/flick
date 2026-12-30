// Minimalist Settings & First-Launch Hotkey Configuration screen for Flick.
import { computed, effect, signal, Text, untracked, View, type KeyEvent, type ViewRef } from "nsh";
import { Button, Switch } from "nsh/base";
import { BrandMark, Glyph } from "../components/Icons";
import type { ThemePreference } from "../api/host";
import { captureHotkeyFromEvent, formatHotkey, HOTKEY_PRESETS } from "../lib/hotkey";

export interface SettingsScreenProps {
  hotkey: () => string | null;
  theme: () => ThemePreference;
  showMenuBarIcon: () => boolean;
  launchAtLogin: () => boolean;
  showLaunchAtLogin: boolean;
  firstRun: () => boolean;
  errorMessage: () => string | null;
  onSetHotkey: (shortcut: string | null) => Promise<boolean>;
  onSetTheme: (theme: ThemePreference) => void;
  onToggleMenuBarIcon: (next: boolean) => void;
  onToggleLaunchAtLogin: (next: boolean) => void;
  onQuit?: () => void;
  onDone: () => void;
}

const THEMES: readonly { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsScreen(props: SettingsScreenProps) {
  const recording = signal(false);
  const localError = signal<string | null>(null);
  let captureRef: ViewRef | undefined;

  const activeError = computed(() => localError() ?? props.errorMessage());

  effect(() => {
    if (recording()) {
      untracked(() => captureRef?.focus());
    }
  });

  async function applyShortcut(shortcut: string | null) {
    localError.set(null);
    const ok = await props.onSetHotkey(shortcut);
    if (ok) recording.set(false);
  }

  function handleCaptureKeyDown(e: KeyEvent) {
    if (!recording()) return;
    const res = captureHotkeyFromEvent(e);
    if (res.kind === "ignore") return;
    if (res.kind === "cancel") {
      recording.set(false);
      localError.set(null);
      return;
    }
    if (res.kind === "error") {
      localError.set(res.message);
      return;
    }
    void applyShortcut(res.shortcut);
  }

  return (
    <View testID="settings-screen" class="bg-background">
      {/* Header */}
      <View class="flex-row items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <View class="min-w-0 flex-1 flex-row items-center gap-2.5">
          <BrandMark size={24} />
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">Flick Settings</Text>
            <If when={props.firstRun()}>
              <Text testID="first-run-hint" class="truncate text-xs text-muted-foreground">
                Set a global shortcut to summon Flick
              </Text>
            </If>
          </View>
        </View>

        <Button
          testID="settings-done"
          accessibilityLabel="Open Launcher"
          onPress={props.onDone}
          class="shrink-0 rounded-lg bg-primary px-3 py-1.5 active:opacity-90"
        >
          <Text class="text-xs font-medium text-primary-foreground">
            {props.hotkey() ? "Done" : "Skip for now"}
          </Text>
        </Button>
      </View>

      {/* Body */}
      <View class="gap-4 px-5 py-4">
        {/* Global Hotkey Section */}
        <View class="gap-2.5">
          <View class="flex-row items-center justify-between">
            <View class="flex-row items-center gap-2">
              <Glyph name="keyboard" size={15} tone="muted-foreground" />
              <Text class="text-xs font-semibold tracking-wide text-muted-foreground">GLOBAL HOTKEY</Text>
            </View>
            <If when={props.hotkey() !== null}>
              <Button
                testID="clear-hotkey"
                accessibilityLabel="Clear hotkey"
                onPress={() => void applyShortcut(null)}
                class="rounded px-1.5 py-0.5 active:bg-secondary"
              >
                <Text class="text-xs text-muted-foreground">Clear</Text>
              </Button>
            </If>
          </View>

          {/* Recorder Surface */}
          <View
            ref={(el) => {
              captureRef = el;
            }}
            testID="hotkey-recorder"
            focusable
            onKeyDown={handleCaptureKeyDown}
            class="flex-row items-center justify-between rounded-xl border px-3.5 py-2.5"
            classList={{
              "border-primary bg-accent": recording(),
              "border-border bg-card": !recording(),
            }}
          >
            <View class="gap-0.5">
              <Text class="text-xs text-muted-foreground">
                {recording() ? "Press your shortcut now (Esc to cancel)" : "Summon Flick"}
              </Text>
              <Text
                testID="current-hotkey-label"
                class="text-base font-semibold"
                classList={{
                  "text-primary": recording() || props.hotkey() !== null,
                  "text-muted-foreground": !recording() && props.hotkey() === null,
                }}
              >
                {recording() ? "Listening…" : formatHotkey(props.hotkey())}
              </Text>
            </View>

            <Button
              testID="record-hotkey-btn"
              accessibilityLabel={recording() ? "Cancel recording" : "Record hotkey"}
              onPress={() => {
                localError.set(null);
                recording.update((r) => !r);
              }}
              class="rounded-lg border px-3 py-1.5"
              classList={{
                "border-primary bg-primary": recording(),
                "border-input bg-secondary active:bg-border": !recording(),
              }}
            >
              <Text
                class="text-xs font-medium"
                classList={{
                  "text-primary-foreground": recording(),
                  "text-foreground": !recording(),
                }}
              >
                {recording() ? "Cancel" : "Record"}
              </Text>
            </Button>
          </View>

          {/* Quick Presets */}
          <View class="flex-row flex-wrap items-center gap-2">
            <Each of={HOTKEY_PRESETS} key={(p) => p.shortcut}>
              {(preset) => {
                const selected = () => props.hotkey() === preset().shortcut;
                return (
                  <Button
                    testID={`preset-${preset().shortcut}`}
                    accessibilityLabel={`Set shortcut ${preset().label}`}
                    onPress={() => void applyShortcut(preset().shortcut)}
                    class="rounded-lg border px-2.5 py-1"
                    classList={{
                      "border-primary bg-accent": selected(),
                      "border-border bg-card active:bg-secondary": !selected(),
                    }}
                  >
                    <Text
                      class="text-xs font-medium"
                      classList={{
                        "text-accent-foreground": selected(),
                        "text-foreground": !selected(),
                      }}
                    >
                      {preset().label}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>

          <If when={activeError() !== null}>
            <Text testID="hotkey-error" class="text-xs text-destructive">
              {activeError()!}
            </Text>
          </If>
        </View>

        {/* Appearance */}
        <View class="flex-row items-center justify-between border-t border-border pt-3.5">
          <Text class="text-sm font-medium text-foreground">Appearance</Text>
          <View class="flex-row overflow-hidden rounded-lg border border-border bg-muted p-0.5">
            <Each of={THEMES} key={(t) => t.value}>
              {(item) => {
                const active = () => props.theme() === item().value;
                return (
                  <Button
                    testID={`theme-${item().value}`}
                    accessibilityLabel={`Theme ${item().label}`}
                    onPress={() => props.onSetTheme(item().value)}
                    class="rounded-md px-2.5 py-1"
                    classList={{
                      "bg-card": active(),
                      "bg-transparent": !active(),
                    }}
                  >
                    <Text
                      class="text-xs font-medium"
                      classList={{
                        "text-foreground": active(),
                        "text-muted-foreground": !active(),
                      }}
                    >
                      {item().label}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </View>

        {/* Menu Bar Icon (Dock is always hidden via LSUIElement) */}
        <View class="flex-row items-center justify-between border-t border-border pt-3.5">
          <View class="gap-0.5">
            <Text class="text-sm font-medium text-foreground">Menu Bar Icon</Text>
            <Text class="text-xs text-muted-foreground">Show Flick in the menu bar (Dock stays hidden)</Text>
          </View>
          <Switch
            testID="show-menu-bar-icon"
            checked={props.showMenuBarIcon()}
            onChange={(e) => props.onToggleMenuBarIcon(e.checked)}
            class="h-6 w-10 rounded-full bg-input p-0.5 checked:bg-primary"
            thumbClass="size-5 rounded-full bg-card"
          />
        </View>

        {/* Launch at Login (macOS desktop) */}
        <If when={props.showLaunchAtLogin}>
          <View class="flex-row items-center justify-between border-t border-border pt-3.5">
            <View class="gap-0.5">
              <Text class="text-sm font-medium text-foreground">Launch at Login</Text>
              <Text class="text-xs text-muted-foreground">Start Flick silently in the background</Text>
            </View>
            <Switch
              testID="launch-at-login"
              checked={props.launchAtLogin()}
              onChange={(e) => props.onToggleLaunchAtLogin(e.checked)}
              class="h-6 w-10 rounded-full bg-input p-0.5 checked:bg-primary"
              thumbClass="size-5 rounded-full bg-card"
            />
          </View>
        </If>
      </View>

      {/* Footer */}
      <View class="flex-row items-center justify-between border-t border-border bg-muted px-5 py-2.5">
        <Text class="text-xs text-muted-foreground">Reopen Flick.app or press ⌘, for Settings</Text>
        <View class="flex-row items-center gap-3">
          <If when={props.onQuit !== undefined}>
            <Button
              testID="quit-flick-btn"
              accessibilityLabel="Quit Flick"
              onPress={() => props.onQuit?.()}
              class="rounded px-1.5 py-0.5 active:bg-secondary"
            >
              <Text class="text-xs font-medium text-muted-foreground">Quit Flick</Text>
            </Button>
          </If>
          <Text class="text-xs text-muted-foreground">Esc to close</Text>
        </View>
      </View>
    </View>
  );
}
