# Como Utilizar o Servidor de Licenciamento LOV 3

Este projeto contém um servidor de licenciamento autônomo (zero dependências) e um painel administrativo para você gerenciar chaves de licença e dispositivos (HWID) para seus usuários.

---

## 1. Como Iniciar o Painel Administrativo

Como removemos todas as dependências externas, você só precisa do Node.js instalado (sem necessidade de NPM).

1. Abra seu terminal (PowerShell ou CMD) na pasta `licensing-dashboard`.
2. Execute o comando:
   ```bash
   node server.js
   ```
3. Acesse no seu navegador:
   `http://localhost:3000`

---

## 2. Como Integrar a Extensão dos Clientes ao seu Servidor

Quando você for empacotar a extensão para enviar para os seus clientes (com as verificações de licença ativas), siga os passos abaixo para fazê-los conectar ao seu painel administrativo local ou hospedado:

### A. No arquivo `sidepanel.js` da extensão:
Substitua a URL do servidor antigo (`https://wvelcefgihlxcnrmslul.supabase.co`) pelo seu endereço local ou domínio de hospedagem:

```javascript
// Procure por esta linha no topo de sidepanel.js:
const SUPABASE_URL = 'http://localhost:3000'; // Mude para o seu domínio
```

### B. No arquivo `lib/constants.js` da extensão:
Substitua a URL base do Supabase no topo do arquivo:

```javascript
// No arquivo lib/constants.js, mude o SUPABASE_URL para o seu domínio:
export const SUPABASE_URL = 'http://localhost:3000';
```

---

## 3. Hospedando Online (Produção)
Para colocar o sistema na nuvem e permitir que seus clientes validem as chaves em qualquer lugar:
1. Suba esta pasta `licensing-dashboard` em um serviço gratuito de hospedagem Node.js como **Render**, **Railway**, **Fly.io** ou **Vercel**.
2. Altere o `SUPABASE_URL` na extensão (passos acima) para o endereço fornecido pela hospedagem (ex: `https://seu-painel.render.com`).
3. As chaves geradas e os dispositivos ficarão guardados com segurança no arquivo `database.json` no seu servidor.
