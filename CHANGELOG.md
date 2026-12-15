# Changelog

All notable changes to Dub, newest first. Each version's section becomes its release notes on GitHub and in Dub's _What's new_.

## [0.3.0] - 2026-12-15

Dub can now file videos into folders as it renames them. 🗂️

### ✨ Added

- 🗂️ **Move into folders:** switch on _Folders_ in the sidebar and choose a destination. Each file moves into folders made from a template for its kind, such as `Show/Season 01` for TV episodes. Subtitles go with their video, `Subs` folder included. Moves stay on the same drive.
- 🧹 **Tidying up:** a folder left with nothing but `.DS_Store`, `Thumbs.db` or `desktop.ini` is removed after its files move.
- ↩️ **Undo** puts moved files back, recreates the folders that were removed and removes the ones Dub made.
- 📋 **Presets** now include folder templates. Presets saved by earlier versions still open.

### 📦 Installing

Dub isn't notarised by Apple or signed for Windows yet.

- **macOS 13.3 or later:** open Dub once, then allow it in _System Settings → Privacy & Security → Open Anyway_.
- **Windows 10 or 11:** if SmartScreen warns you, choose _More info → Run anyway_.

## [0.2.0] - 2026-12-15

Subtitles in a `Subs` folder now rename with their video. 💬

### ✨ Added

- 💬 **Subtitles in a `Subs` folder** take their video's new name and stay in the folder, when they're named after the video or it's the only video beside the folder.

### 🐛 Fixed

- 📺 **Declining a show** now lasts after Dub restarts.

### 📦 Installing

Dub isn't notarised by Apple or signed for Windows yet.

- **macOS 13.3 or later:** open Dub once, then allow it in _System Settings → Privacy & Security → Open Anyway_.
- **Windows 10 or 11:** if SmartScreen warns you, choose _More info → Run anyway_.

## [0.1.0] - 2026-12-15

The first release of Dub, a batch renamer for TV episodes and other files. 🎬

### ✨ Added

- 👀 **Preview first:** see every new name before anything changes, built from templates and text steps.
- 📺 **Episode names from TVmaze:** subtitles and other companion files are renamed with their videos.
- ↩️ **Undo or resume** any batch from the history, even after a drive is remounted elsewhere.
- 💾 **Presets** save your settings, and import and export them as files.
- 🔄 **Updates** are checked at launch, and installed when you choose.

### 📦 Installing

Dub isn't notarised by Apple or signed for Windows yet.

- **macOS 13.3 or later:** open Dub once, then allow it in _System Settings → Privacy & Security → Open Anyway_.
- **Windows 10 or 11:** if SmartScreen warns you, choose _More info → Run anyway_.
