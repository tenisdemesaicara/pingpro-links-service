const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');

const app = express();
const port = process.env.PORT || 3000;

// Configuração CORS
app.use(cors());
app.use(express.json());

// Configuração do banco PostgreSQL
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL não configurada');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

// Teste de conexão
pool.connect((err, client, release) => {
  if (err) {
    console.error('Erro ao conectar ao banco:', err.stack);
  } else {
    console.log('✅ Conectado ao PostgreSQL');
    release();
  }
});

// Rota de health check
app.get('/', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'PingPro Links Service',
    version: '1.0.0'
  });
});

// Rota de redirecionamento de links externos
app.get('/api/public/external-links/redirect/:shortCode', async (req, res) => {
  try {
    const { shortCode } = req.params;
    
    console.log(`🔗 Redirecionamento solicitado para: ${shortCode}`);
    
    // Buscar o link no banco
    const result = await pool.query(
      'SELECT * FROM external_links WHERE short_code = $1 AND is_active = true',
      [shortCode]
    );
    
    if (result.rows.length === 0) {
      console.log(`❌ Link não encontrado: ${shortCode}`);
      return res.status(404).json({ error: 'Link não encontrado ou expirado' });
    }
    
    const link = result.rows[0];
    
    // Verificar expiração
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
      console.log(`⏰ Link expirado: ${shortCode}`);
      return res.status(410).json({ error: 'Link expirado' });
    }
    
    // Incrementar contador de acessos
    await pool.query(
      'UPDATE external_links SET access_count = access_count + 1, updated_at = NOW() WHERE id = $1',
      [link.id]
    );
    
    console.log(`✅ Redirecionando ${shortCode} para: ${link.original_url}`);
    
    // Redirecionar para a URL original
    res.redirect(302, link.original_url);
    
  } catch (error) {
    console.error('Erro no redirecionamento:', error);
    res.status(500).json({ error: 'Erro interno do servidor' });
  }
});

// Iniciar servidor
app.listen(port, '0.0.0.0', () => {
  console.log(`🚀 PingPro Links Service rodando na porta ${port}`);
  console.log(`📡 Health check: http://localhost:${port}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('🔴 Finalizando servidor...');
  pool.end(() => {
    console.log('📦 Conexões do banco fechadas');
    process.exit(0);
  });
});
