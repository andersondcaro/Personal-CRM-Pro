# PT Manager Pro — Guia de Instalação (Celular/Termux ou VPS Linux)

## Credenciais iniciais
- **Usuário:** `personal`
- **Senha inicial:** `pt123456`
- Você pode alterar ambos na aba **Perfil -> Acesso e Segurança (Login)** ou definindo `ADMIN_USER` e `ADMIN_PASSWORD` no arquivo `.env`.

## Banco de dados SQLite
- O banco SQLite fica salvo em `data/crm.sqlite`.
- Para fazer backup, basta copiar o arquivo `data/crm.sqlite`.

---

## Opção 1: Rodar direto no Celular Android (Termux como VPS local)
1. Instale o **Termux** (via F-Droid ou GitHub oficial).
2. No Termux, clone o projeto e execute:
   ```bash
   bash deploy/termux-setup.sh
   npm start
   ```
3. Acesse pelo navegador do próprio celular em: `http://localhost:3000`
   (ou de outro dispositivo no mesmo Wi-Fi usando o IP local do celular na porta `3000`).

---

## Opção 2: Rodar em uma VPS Linux (Docker)
1. Copie `.env.example` para `.env` e altere `ADMIN_USER` e `ADMIN_PASSWORD`.
2. Suba com:
   ```bash
   docker compose up -d --build
   ```
3. Acesse em `http://SEU_IP_DA_VPS:3000`.

## Quando comprar um domínio (HTTPS)
1. Aponte o DNS (`A`) do domínio para o IP da VPS.
2. Coloque um proxy reverso com SSL automático (ex.: Caddy ou Nginx + Certbot) encaminhando para `127.0.0.1:3000`.
3. Defina `FORCE_HTTPS=true` no `.env` e reinicie o container/processo.
