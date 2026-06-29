const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const DB_FILE = path.join(__dirname, 'database.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Inicializa o banco de dados local
function initDb() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ licenses: [] }, null, 2));
  }
}

// Carrega os dados do banco de dados
function loadDb() {
  initDb();
  try {
    const data = fs.readFileSync(DB_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Erro ao ler banco de dados, resetando...', err);
    return { licenses: [] };
  }
}

// Salva os dados no banco de dados
function saveDb(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Erro ao salvar banco de dados:', err);
  }
}

// Gera uma chave aleatória no formato LOV3-XXXX-XXXX-XXXX
function generateKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const segment = () => {
    let seg = '';
    for (let i = 0; i < 4; i++) {
      seg += chars[Math.floor(Math.random() * chars.length)];
    }
    return seg;
  };
  return `LOV3-${segment()}-${segment()}-${segment()}`;
}

// Função auxiliar de validação reutilizada
function performValidation(body) {
  console.log('[DEBUG] Requisição de validação recebida:', JSON.stringify(body, null, 2));
  const { license_key, key, device_info, hwid } = body;
  const targetKey = license_key || key;

  if (!targetKey) {
    return { status: 'invalid', error: 'Chave de licença ausente' };
  }

  const targetHwid = device_info?.hwid || hwid || 'unknown';
  const db = loadDb();
  const license = db.licenses.find(l => l.key === targetKey);

  if (!license) {
    return { status: 'invalid', error: 'Chave de licença inválida' };
  }

  if (license.status === 'suspended') {
    return { status: 'suspended', error: 'Licença suspensa. Entre em contato com o suporte.' };
  }

  const now = new Date();
  const expirationDate = new Date(license.expires_at);

  if (now > expirationDate) {
    return { status: 'expired', error: 'Esta licença expirou.' };
  }

  // Validação de trava de dispositivo (HWID)
  if (!license.hwid) {
    // Primeiro uso: vincula o dispositivo
    license.hwid = targetHwid;
    saveDb(db);
  } else if (license.hwid !== targetHwid) {
    // Tentativa em outro dispositivo
    return { 
      status: 'invalid', 
      error: 'Licença vinculada a outro dispositivo. Acesse o painel do cliente e clique em "Reset Device" para liberar.' 
    };
  }

  // Calcula tempo restante
  const diffTime = Math.abs(expirationDate - now);
  const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  return {
    status: 'valid',
    session_token: `token_${license.id}_${Date.now()}`,
    days_remaining: daysRemaining,
    hours_remaining: 0,
    license_id: license.id,
    plan: license.plan,
    expires_at: license.expires_at,
    bound_email: license.email
  };
}

// Handler principal do servidor HTTP
const server = http.createServer((req, res) => {
  // Configura cabeçalhos de CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, apikey');

  // Trata requisição de preflight de CORS
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = parsedUrl.pathname;

  // Função utilitária para ler corpo JSON
  const readJsonBody = (callback) => {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        callback(null, body ? JSON.parse(body) : {});
      } catch (err) {
        callback(err, null);
      }
    });
  };

  // Helper para responder JSON
  const sendJson = (statusCode, data) => {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };

  // ==========================================
  // APIS ADMINISTRATIVAS E DE VALIDAÇÃO
  // ==========================================

  // 1. GET /api/licenses - Lista licenças e estatísticas
  if (pathname === '/api/licenses' && req.method === 'GET') {
    const db = loadDb();
    const licenses = db.licenses;
    const stats = {
      total: licenses.length,
      active: licenses.filter(l => l.status === 'active' && new Date(l.expires_at) > new Date()).length,
      expired: licenses.filter(l => new Date(l.expires_at) <= new Date()).length,
      suspended: licenses.filter(l => l.status === 'suspended').length
    };
    sendJson(200, { licenses, stats });
    return;
  }

  // 2. POST /api/licenses/generate - Cria nova licença
  if (pathname === '/api/licenses/generate' && req.method === 'POST') {
    readJsonBody((err, body) => {
      if (err || !body.plan || !body.durationDays) {
        return sendJson(400, { error: 'Plano e duração válidos são obrigatórios' });
      }
      
      const db = loadDb();
      const key = generateKey();
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + parseInt(body.durationDays));

      const newLicense = {
        id: Math.random().toString(36).substring(2, 11),
        key,
        email: body.email || '',
        hwid: null,
        plan: body.plan,
        status: 'active',
        expires_at: expiresAt.toISOString(),
        created_at: new Date().toISOString()
      };

      db.licenses.push(newLicense);
      saveDb(db);
      sendJson(200, newLicense);
    });
    return;
  }

  // 3. POST /api/licenses/reset-hwid - Reseta HWID
  if (pathname === '/api/licenses/reset-hwid' && req.method === 'POST') {
    readJsonBody((err, body) => {
      if (err || !body.key) return sendJson(400, { error: 'Chave é obrigatória' });
      
      const db = loadDb();
      const index = db.licenses.findIndex(l => l.key === body.key);

      if (index === -1) return sendJson(404, { error: 'Licença não encontrada' });

      db.licenses[index].hwid = null;
      saveDb(db);
      sendJson(200, { success: true, license: db.licenses[index] });
    });
    return;
  }

  // 4. POST /api/licenses/status - Altera status da licença
  if (pathname === '/api/licenses/status' && req.method === 'POST') {
    readJsonBody((err, body) => {
      if (err || !body.key || !body.status) return sendJson(400, { error: 'Chave e status são obrigatórios' });
      
      const db = loadDb();
      const index = db.licenses.findIndex(l => l.key === body.key);

      if (index === -1) return sendJson(404, { error: 'Licença não encontrada' });

      db.licenses[index].status = body.status;
      saveDb(db);
      sendJson(200, { success: true, license: db.licenses[index] });
    });
    return;
  }

  // 5. DELETE /api/licenses/:key - Exclui uma licença
  if (pathname.startsWith('/api/licenses/') && req.method === 'DELETE') {
    const key = pathname.replace('/api/licenses/', '');
    const db = loadDb();
    const originalLength = db.licenses.length;
    
    db.licenses = db.licenses.filter(l => l.key !== key);
    
    if (db.licenses.length === originalLength) {
      return sendJson(404, { error: 'Licença não encontrada' });
    }

    saveDb(db);
    sendJson(200, { success: true });
    return;
  }

  // 6. POST /validate-license e POST /functions/v1/validate-license-v2
  if ((pathname === '/validate-license' || pathname === '/functions/v1/validate-license-v2') && req.method === 'POST') {
    readJsonBody((err, body) => {
      if (err) return sendJson(400, { status: 'invalid', error: 'Corpo da requisição inválido' });
      const result = performValidation(body);
      const statusCode = result.status === 'valid' ? 200 : 403;
      sendJson(statusCode, result);
    });
    return;
  }

  // 7. POST /functions/v1/inject-config
  if (pathname === '/functions/v1/inject-config' && req.method === 'POST') {
    readJsonBody((err, body) => {
      if (err) return sendJson(400, { status: 'invalid', error: 'Corpo da requisição inválido' });
      const result = performValidation(body);
      
      if (result.status === 'valid') {
        sendJson(200, {
          config: { unlimited: true },
          license: {
            plan: result.plan,
            expires_at: result.expires_at,
            bound_email: result.bound_email
          }
        });
      } else {
        sendJson(403, result);
      }
    });
    return;
  }

  // ==========================================
  // ROTEAMENTO DE ARQUIVOS ESTÁTICOS (HTML/CSS/JS)
  // ==========================================
  
  // Se for raiz, serve o index.html
  let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname);
  
  // Impede directory traversal
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Acesso proibido');
    return;
  }

  fs.exists(filePath, (exists) => {
    if (!exists) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Nao Encontrado');
      return;
    }

    // Identifica Content-Type
    const ext = path.extname(filePath).toLowerCase();
    let contentType = 'text/html';
    if (ext === '.js') contentType = 'application/javascript';
    else if (ext === '.css') contentType = 'text/css';
    else if (ext === '.json') contentType = 'application/json';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.jpg') contentType = 'image/jpeg';
    else if (ext === '.svg') contentType = 'image/svg+xml';

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500);
        res.end('Erro interno do servidor');
      } else {
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      }
    });
  });
});

// Inicializa banco de dados e inicia servidor
initDb();
server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 SERVIDOR DE LICENCIAMENTO LOV 3 ATIVO (SEM DEPENDÊNCIAS)!`);
  console.log(`📊 Painel Administrador: http://localhost:${PORT}`);
  console.log(`🔗 Endpoint de Validação: http://localhost:${PORT}/validate-license`);
  console.log(`==================================================`);
});
