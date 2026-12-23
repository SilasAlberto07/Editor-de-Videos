@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js 22 ou mais novo em https://nodejs.org e abra este arquivo de novo. & pause & exit /b 1)
if not exist "node_modules\.pronto" (
  echo Instalando pela primeira vez. Pode levar alguns minutos...
  call npm install || (echo A instalacao falhou. Confira a internet e tente de novo. & pause & exit /b 1)
  echo ok> "node_modules\.pronto"
)
call npm start
if errorlevel 1 pause
