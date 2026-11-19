@echo off
rem Doble clic para arrancar Mussic Sonnar y abrir la web en el navegador.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0arrancar.ps1"
