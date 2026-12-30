from pathlib import Path
import sys
import winreg

key = r"Software\Classes\baseline-neuralband"
python = Path(sys.executable).with_name("pythonw.exe")
script = Path(__file__).with_name("band_direct.py").resolve()
command = f'"{python}" -E -s -B "{script}" hosted'
if not python.exists() or not script.exists():
    sys.exit("Python or helper missing")
with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as root:
    with winreg.CreateKey(root, r"shell\open\command") as handler:
        try:
            if winreg.QueryValue(handler, "") not in ("", command):
                sys.exit("An unrelated handler already exists.")
        except FileNotFoundError:
            pass
        winreg.SetValueEx(root, "", 0, winreg.REG_SZ, "URL:BaseLine Neural Band")
        winreg.SetValueEx(root, "URL Protocol", 0, winreg.REG_SZ, "")
        winreg.SetValueEx(handler, "", 0, winreg.REG_SZ, command)
print("BaseLine Neural Band registered for this Windows user.")
