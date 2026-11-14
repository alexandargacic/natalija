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

echo.
echo Server se pokrece na http://localhost:3100
echo Ostavite ovaj prozor otvoren. Za zaustavljanje pritisnite Ctrl+C ili zatvorite prozor.
echo.
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3100"
node server\index.js
pause
