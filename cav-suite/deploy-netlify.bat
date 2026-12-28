@echo off
REM ==========================================================================
REM  CAV - pubblicazione su Netlify (usa i siti gia' creati nel tuo account)
REM  Requisiti: Node.js 20 o superiore, Netlify CLI (npm i -g netlify-cli),
REM  login fatto una volta sola (netlify login).
REM  Esegui questo file dalla cartella cav-suite. Si ferma al primo errore.
REM  IMPORTANTE: ogni sito si pubblica DALLA SUA CARTELLA, cosi' netlify.toml,
REM  il blocco di accesso (edge function) e la funzione sessione vengono inclusi.
REM  Per pubblicare anche cav-classics: imposta DEPLOY_CLASSICS=1 qui sotto.
REM ==========================================================================
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set HUB_ID=03778b9c-0b63-4c35-b0e9-c72982990a76
set ARENA_ID=caa482ee-5686-4924-abe5-5ebaf117b318
set AUDIO_ID=c9bc1ace-8b45-4a8d-b647-c4420f2590fc
set CLASSICS_ID=44baffc4-2280-4b93-be61-aa9530494b0c
set MATERIALS_ID=f148451f-89ab-48fc-a5ec-7bc411a57d93
set DEPLOY_CLASSICS=1

echo.
echo === 1/6 Controllo strumenti ===
where node >nul 2>nul
if errorlevel 1 goto :errore_node
where npm >nul 2>nul
if errorlevel 1 goto :errore_node
where netlify >nul 2>nul
if errorlevel 1 goto :errore_cli

echo.
echo === Verifica accesso Netlify (prima di qualsiasi build) ===
call :controlla_sito %HUB_ID% cav-hub
if errorlevel 1 goto :errore_account
call :controlla_sito %ARENA_ID% cav-arena-ucl4
if errorlevel 1 goto :errore_account
call :controlla_sito %AUDIO_ID% cav-audio
if errorlevel 1 goto :errore_account
call :controlla_sito %MATERIALS_ID% cav-materials
if errorlevel 1 goto :errore_account
if "%DEPLOY_CLASSICS%"=="1" (
  call :controlla_sito %CLASSICS_ID% cav-classics
  if errorlevel 1 goto :errore_account
)

echo.
echo === 2/6 Build cav-materials ===
pushd app-materials
if exist package-lock.json (call npm ci) else (call npm install)
if errorlevel 1 (popd & goto :errore_build_materials)
call npm run build
if errorlevel 1 (popd & goto :errore_build_materials)
popd
if not exist app-materials\dist\index.html goto :errore_build_materials

echo.
echo === 3/6 Deploy cav-hub ===
pushd hub
call netlify deploy --prod --no-build --dir=. --site=%HUB_ID% --message "cav-hub"
if errorlevel 1 (popd & goto :errore_deploy)
popd

echo.
echo === 4/6 Deploy cav-arena ===
pushd arena-sito
call netlify deploy --prod --site=%ARENA_ID% --message "cav-arena"
if errorlevel 1 (popd & goto :errore_deploy)
popd

echo.
echo === 5/6 Deploy cav-audio ===
pushd app-audio
call netlify deploy --prod --site=%AUDIO_ID% --message "cav-audio"
if errorlevel 1 (popd & goto :errore_deploy)
popd

echo.
echo === 6/6 Deploy cav-materials ===
pushd app-materials
call netlify deploy --prod --site=%MATERIALS_ID% --message "cav-materials"
if errorlevel 1 (popd & goto :errore_deploy)
popd

if "%DEPLOY_CLASSICS%"=="1" goto :classics
echo.
echo NOTA: cav-classics non pubblicato (DEPLOY_CLASSICS=0). Il suo login va ancora unificato.
goto :fine_ok

:classics
echo.
echo === Build e deploy cav-classics ===
pushd app-classics
if exist package-lock.json (call npm ci) else (call npm install)
if errorlevel 1 (popd & goto :errore_build_classics)
call npm run build
if errorlevel 1 (popd & goto :errore_build_classics)
popd
pushd app-classics
call netlify deploy --prod --site=%CLASSICS_ID% --message "cav-classics"
if errorlevel 1 (popd & goto :errore_deploy)
popd

:fine_ok
echo.
echo ==========================================================
echo  Pubblicazione completata.
echo   https://cav-hub.netlify.app
echo   https://cav-arena-ucl4.netlify.app
echo   https://cav-audio.netlify.app
echo   https://cav-materials.netlify.app
echo ==========================================================
pause
exit /b 0

:controlla_sito
REM Verifica che il CLI veda il sito con questo ID nell'account collegato
call netlify api getSite --data "{\"site_id\":\"%~1\"}" >nul 2>nul
if errorlevel 1 (
  echo    Sito %~2 non accessibile con l'account attuale.
  exit /b 1
)
echo    OK %~2
exit /b 0

:errore_account
echo.
echo ERRORE: il Netlify CLI non e' collegato all'account che contiene i siti.
echo Soluzione, una volta sola:
echo   1. netlify logout
echo   2. netlify login
echo   3. nel browser scegli l'account/team "cav-study's team" (quello con i 5 siti)
echo   4. riavvia questo file.
echo Nessun sito e' stato modificato.
goto :fine_errore

:errore_node
echo ERRORE: Node.js/npm non trovato. Installa Node.js 20 o superiore.
goto :fine_errore
:errore_cli
echo ERRORE: Netlify CLI non trovata. Installa con: npm i -g netlify-cli
goto :fine_errore
:errore_build_materials
echo ERRORE: build di cav-materials fallita. Nessun sito e' stato modificato. Copia l'errore completo e mandalo.
goto :fine_errore
:errore_build_classics
echo ERRORE: build di cav-classics fallita. Nessun sito e' stato modificato. Copia l'errore completo e mandalo.
goto :fine_errore
:errore_deploy
echo ERRORE: deploy non riuscito. I siti gia' pubblicati restano invariati.
goto :fine_errore
:fine_errore
pause
exit /b 1
