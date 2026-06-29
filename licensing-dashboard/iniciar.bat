@echo off
title Servidor de Licenciamento LOV 3
echo ==================================================
echo   INICIANDO SERVIDOR DE LICENCIAMENTO LOV 3...
echo ==================================================
echo.

:: Verifica se o Node.js esta instalado
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERRO] O Node.js nao foi encontrado no seu computador!
    echo Por favor, instale o Node.js em: https://nodejs.org/
    echo.
    pause
    exit /b
)

:: Abre o navegador padrao no link do painel após 1.5 segundos
start /b cmd /c "timeout /t 2 >nul && start http://localhost:3000"

:: Executa o servidor Node
node server.js

if %errorlevel% neq 0 (
    echo.
    echo [ERRO] Ocorreu um problema ao rodar o servidor.
    pause
)
