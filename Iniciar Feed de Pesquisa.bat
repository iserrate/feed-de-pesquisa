@echo off
cd /d "D:\04 - GEM\6 - FEED-DE-PESQUISA"
echo Iniciando Feed de Pesquisa em http://localhost:3456 ...
start "" http://localhost:3456
node server/index.js
pause
