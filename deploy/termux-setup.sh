#!/data/data/com.termux/files/usr/bin/bash
set -e

echo "=== PT Manager Pro - Setup para Celular Android (Termux) ==="

pkg update -y
pkg install -y nodejs-lts git

if [ ! -f .env ]; then
  cp .env.example .env
fi

npm install
npm run build

echo ""
echo "Tudo pronto! Para iniciar o aplicativo no celular:"
echo "  npm start"
echo ""
echo "Depois abra no navegador do celular: http://localhost:3000"
echo "Login inicial: personal | Senha inicial: pt123456"
