@echo off
REM Doppio clic: installa, compila e pubblica su Netlify. Rimuove i file dei test di prova e i residui di versioni precedenti.
cd /d "%~dp0"
for %%F in (src\Tutor.tsx src\Tutorial.tsx src\Exam.tsx src\SyntaxTree.tsx src\MeterLab.tsx src\Rhetoric.tsx src\Trainer.tsx src\Vocab.tsx.bak) do if exist %%F del %%F
if exist src\discover\quests.json del src\discover\quests.json
call npm install
if errorlevel 1 goto fail
call npm run build
if errorlevel 1 goto fail
call netlify deploy --prod
if errorlevel 1 goto fail
echo.
echo FATTO. Il sito e' aggiornato: https://cav-classics.netlify.app
pause
exit /b 0
:fail
echo.
echo ERRORE nel passo sopra. Copia il messaggio e mandalo a Claude.
pause
exit /b 1
