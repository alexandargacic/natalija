@echo off
rem Pokrece server dnevnika i otvara ga u pregledacu. Dvoklik na ovaj fajl je dovoljan.
rem (Zaobilazi PowerShell ogranicenje zbog kog "npm start" ume da javi "running scripts is disabled".)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nije instaliran. Preuzmite ga sa https://nodejs.org pa pokusajte ponovo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Prvo pokretanje: instaliram zavisnosti...
  call npm.cmd install
)

rem Ako je stari server ostao da radi (zaboravljen prozor), ugasi ga da port 3100 bude slobodan.
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3100 .*LISTENING"') do taskkill /f /fi "IMAGENAME eq node.exe" /pid %%p >nul 2>nul

echo.
echo Server se pokrece na http://localhost:3100
echo Ostavite ovaj prozor otvoren. Za zaustavljanje pritisnite Ctrl+C ili zatvorite prozor.
echo.
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3100"
node server\index.js
pause
