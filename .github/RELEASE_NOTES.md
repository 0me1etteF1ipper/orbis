**Orbis** is a free geography trainer: map, flag, capital and border quizzes, spaced repetition and an atlas of all
197 countries. Nothing to install, no account, and it works offline. Rather play in the browser?
**[Play online](https://0me1ettef1ipper.github.io/orbis/)**.

## Linux (Ubuntu, Debian, Mint, Fedora, Arch…)

Paste this into a terminal:

```bash
cd ~
wget -O Orbis.zip https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip
unzip -o Orbis.zip && rm Orbis.zip      # unpacks to ~/Orbis
~/Orbis/start-orbis.sh --install        # adds Orbis to your app menu
~/Orbis/start-orbis.sh                  # starts Orbis
```

- From now on, start Orbis from your app menu like any other app (and pin it to your dock if you like).
- No `unzip`? Install it with `sudo apt install unzip` (Ubuntu, Debian, Mint) or `sudo dnf install unzip` (Fedora).
- Orbis opens in its own window with Chrome, Chromium, Edge, Brave or Vivaldi (normal, Snap or Flatpak), and
  otherwise in your default browser. Want the app window on Ubuntu? `sudo snap install chromium`.
- **Update:** run the same commands again; your progress is kept.
  **Uninstall:** `~/Orbis/start-orbis.sh --uninstall && rm -rf ~/Orbis`.

## Windows

1. Download **Orbis.zip** below.
2. Right-click it → **Extract All…** → **Extract**.
3. Open the extracted **Orbis** folder and double-click **Start Orbis**. If Windows says *"Windows protected your
   PC"*, click **More info → Run anyway** (it only opens Orbis in Edge or Chrome).
4. Optional: right-click **Start Orbis** → **Send to → Desktop (create shortcut)**.

Or in PowerShell:

```powershell
cd ~
Invoke-WebRequest https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip -OutFile Orbis.zip
Expand-Archive Orbis.zip -DestinationPath . -Force; Remove-Item Orbis.zip
& ".\Orbis\Start Orbis.cmd"
```

## macOS

Unzip it, then run `./start-orbis.sh` from the Orbis folder in Terminal (or open `app/index.html`).
