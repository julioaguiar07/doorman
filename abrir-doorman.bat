@echo off
rem Abre o Doorman numa janela propria do Chrome (modo app). Sem Chrome, abre no navegador padrao.
set "PAGINA=%~dp0index.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --app="file:///%PAGINA:\=/%" --window-size=1440,900
) else (
  start "" "%PAGINA%"
)
