import { expect, open, test } from "nsh/test";

test("opens Settings automatically on first launch when no hotkey is configured", async () => {
  const app = await open("./App.tsx");
  const texts = app.texts();
  expect(texts).toContain("Flick Settings");
  expect(texts).toContain("Not set");
  expect(texts).toContain("Skip for now");
  expect(texts).toContain("Menu Bar Icon");
  expect(texts).toContain("Show Flick in the menu bar (Dock stays hidden)");

  // Toggle Menu Bar Icon switch without error.
  await app.press("id:show-menu-bar-icon");
  expect(app.texts()).toContain("Menu Bar Icon");
});

test("configuring a hotkey updates badge and enters single-bar empty launcher", async () => {
  const app = await open("./App.tsx");
  await app.press("id:preset-alt+space");
  expect(app.texts()).toContain("⌥ Space");
  expect(app.texts()).toContain("Done");

  await app.press("id:settings-done");
  const launcherTexts = app.texts();
  // Empty state must show ONLY the single search bar (no recent apps, no footer).
  expect(launcherTexts).not.toContain("RECENT");
  expect(launcherTexts).not.toContain("APPS");
  expect(launcherTexts).not.toContain("FILES");
  expect(launcherTexts).not.toContain("Ghostty");
  expect(launcherTexts).not.toContain("Flick Settings");
});

test("fuzzy app search expands results and launches on Enter", async () => {
  const app = await open("./App.tsx");
  await app.press("id:settings-done");

  await app.type("id:search-input", "vsc");
  expect(app.texts()).toContain("APPS");
  expect(app.texts()).toContain("Visual Studio Code");

  await app.submit("id:search-input");
  // Launching clears the query back to single bar and displays inline feedback.
  expect(app.texts()).toContain("Opened Visual Studio Code");
  expect(app.texts()).not.toContain("APPS");
});

test("evaluates inline math expressions and copies on Enter", async () => {
  const app = await open("./App.tsx");
  await app.press("id:settings-done");

  await app.type("id:search-input", "(199 + 49) * 0.85");
  expect(app.texts()).toContain("CALCULATOR");
  expect(app.texts()).toContain("210.8");

  await app.submit("id:search-input");
  expect(app.texts()).toContain("Copied 210.8");

  await app.press("id:clear-button");
  await app.type("id:search-input", "200 - 15%");
  expect(app.texts()).toContain("170");
});

test("supports files-only prefix and returning to Settings from Launcher", async () => {
  const app = await open("./App.tsx");
  await app.press("id:settings-done");

  await app.type("id:search-input", "f report");
  const texts = app.texts();
  expect(texts).toContain("Files");
  expect(texts).toContain("FILES");
  expect(texts).toContain("Q4-Revenue-Report.pdf");
  expect(texts).not.toContain("APPS");

  await app.press("id:open-settings-btn");
  expect(app.texts()).toContain("Flick Settings");
});
