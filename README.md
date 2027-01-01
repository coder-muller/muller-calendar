# Müller Calendar

Agenda compartilhada para equipes. Cada equipe tem um espaço com seus calendários, e cada membro vê só o que pode ver.

Em uso em [calendar.muller.sh](https://calendar.muller.sh).

## O que faz

- Acesso por membro em cada calendário: quem edita, quem só vê e quem nem sabe que ele existe
- Histórico de cada evento, com o que mudou e quem mudou
- Eventos recorrentes, feriados nacionais e modelos de evento
- Busca e comandos no `⌘K`
- Importação do Google Agenda (`.ics` ou `.zip`)
- Exportação para PDF, Excel e Word
- Login com passkey

## Rodando localmente

Você precisa do [Bun](https://bun.sh) 1.5, do Node 20.19 ou mais recente e de um PostgreSQL (o CI usa o 18).

```bash
git clone https://github.com/coder-muller/muller-calendar.git
cd muller-calendar
bun install
cp .env.example .env
```

No `.env`, preencha:

- `DATABASE_URL`: um banco vazio, que você cria com `createdb calendar`
- `BETTER_AUTH_SECRET`: gere com `openssl rand -base64 32`
- `MULLER_UPLOAD_KEY`: chave de um bucket privado do [Müller Upload](https://upload.muller.sh), usado nas fotos e logos. Se não for testar upload, qualquer valor serve, só não pode ficar vazio.

Depois:

```bash
bun run --cwd apps/api db:migrate
bun run dev
```

O app abre em `http://localhost:5173`. Em desenvolvimento nenhum e-mail é enviado: os códigos e convites aparecem no log da API, ou em `bun run dev:emails`.

## Código

```
apps/api       API em Hono, Drizzle e better-auth
apps/web       React, Vite e TanStack Router
packages/ui    componentes e tema
```

`bun run check` roda formatação, lint, tipos, testes e knip. Os testes de integração precisam do banco: `bun run --cwd apps/api test:integration`.

## Licença

[MIT](LICENSE)
