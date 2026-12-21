@echo off
rem Abre o Doorman numa janela propria do Chrome (modo app). Sem Chrome, abre no navegador padrao.
rem Com Node instalado, sobe o servidor (server.mjs) e a torre mostra os seus terminais reais do Claude Code.
rem Sem Node, abre a demonstracao direto do arquivo.
set "PAGINA=file:///%~dp0index.html"
set "PAGINA=%PAGINA:\=/%"
where node >nul 2>nul
if not errorlevel 1 (
  netstat -ano | findstr /r /c:":4747 .*LISTENING" >nul || start "Doorman (servidor)" /min node "%~dp0server.mjs"
  set "PAGINA=http://127.0.0.1:4747/"
  timeout /t 1 /nobreak >nul
)
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --app="%PAGINA%" --window-size=1440,900
) else (
  start "" "%PAGINA%"
)
