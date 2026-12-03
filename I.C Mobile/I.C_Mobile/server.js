require('dotenv').config(); // Carrega as variáveis do arquivo .env

const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const crypto = require('crypto');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configuração do banco usando variáveis de ambiente
const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

db.getConnection()
    .then(connection => {
        console.log('==========================================');
        console.log('MySQL conectado com sucesso!');
        console.log(`Banco: ${process.env.DB_NAME}`);
        console.log('==========================================');

        connection.release();
    })
    .catch(error => {
        console.log('==========================================');
        console.log('ERRO AO CONECTAR AO MYSQL');
        console.log(error.message);
        console.log('==========================================');
    });

function pegarUsuarioId(req) {
    let usuarioId =
        req.params.usuarioId ||
        req.query.usuarioId ||
        req.body.usuarioId ||
        req.headers['x-user-id'];

    if (!usuarioId) {
        return null;
    }

    usuarioId = parseInt(usuarioId, 10);

    if (isNaN(usuarioId)) {
        return null;
    }

    return usuarioId;
}

async function usuarioExiste(usuarioId) {
    const [rows] = await db.query(
        `
        SELECT id
        FROM usuarios
        WHERE id = ?
        `,
        [usuarioId]
    );

    return rows.length > 0;
}

function verificarSenhaWerkzeug(senha, hash) {
    try {
        if (!hash || !hash.startsWith('scrypt:')) {
            return false;
        }

        const partes = hash.split('$');

        if (partes.length !== 3) {
            return false;
        }

        const configuracao = partes[0];
        const salt = partes[1];
        const hashEsperado = partes[2];

        const valores = configuracao.split(':');

        if (valores.length !== 4) {
            return false;
        }

        const algoritmo = valores[0];

        if (algoritmo !== 'scrypt') {
            return false;
        }

        const N = parseInt(valores[1], 10);
        const r = parseInt(valores[2], 10);
        const p = parseInt(valores[3], 10);

        const hashCalculado = crypto.scryptSync(
            senha,
            salt,
            64,
            {
                N: N,
                r: r,
                p: p,
                maxmem: 64 * 1024 * 1024
            }
        );

        const hashCalculadoHex =
            hashCalculado.toString('hex');

        return hashCalculadoHex === hashEsperado;

    } catch (error) {
        console.log(
            'ERRO AO VERIFICAR SENHA:',
            error.message
        );

        return false;
    }
}

app.get('/api', (req, res) => {
    res.json({
        success: true,
        message: 'API do IC Agrícola funcionando!'
    });
});

app.post('/api/login', async (req, res) => {
    console.log('Corpo recebido:', {
        email: req.body?.email,
        camposRecebidos: Object.keys(req.body || {}),
        tipoSenha: typeof req.body?.senha
    });

    const { email, senha } = req.body || {};

    if (
        typeof email !== 'string' ||
        typeof senha !== 'string' ||
        !email.trim() ||
        !senha
    ) {
        return res.status(400).json({
            success: false,
            message: 'Preencha e-mail e senha.',
            camposRecebidos: Object.keys(req.body || {})
        });
    }

    try {
        const [rows] = await db.query(
            `
            SELECT id, usuario, email, senha
            FROM usuarios
            WHERE email = ?
            `,
            [email.trim()]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'E-mail ou senha incorretos.'
            });
        }

        const usuario = rows[0];

        const senhaCorreta = verificarSenhaWerkzeug(
            senha,
            usuario.senha
        );

        if (!senhaCorreta) {
            return res.status(401).json({
                success: false,
                message: 'E-mail ou senha incorretos.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Login realizado com sucesso!',
            user: {
                id: usuario.id,
                usuario: usuario.usuario,
                email: usuario.email
            }
        });

    } catch (error) {
        console.error('ERRO NO LOGIN:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao realizar login.'
        });
    }
});


app.get('/api/products', async (req, res) => {
    const usuarioId = pegarUsuarioId(req);

    if (!usuarioId) {
        return res.status(400).json({
            success: false,
            message: 'ID do usuário não informado.'
        });
    }

    try {
        const existe = await usuarioExiste(usuarioId);

        if (!existe) {
            return res.status(404).json({
                success: false,
                message: 'Usuário não encontrado.'
            });
        }

        const [produtos] = await db.query(
            `
            SELECT
                p.*,
                c.nome AS categoria_nome
            FROM produto p
            LEFT JOIN categoria c
                ON c.id = p.categoria_id
            WHERE p.usuario_id = ?
            ORDER BY p.nome ASC
            `,
            [usuarioId]
        );

        return res.status(200).json(produtos);

    } catch (error) {
        console.error('ERRO AO BUSCAR PRODUTOS:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao buscar produtos.'
        });
    }
});



app.get(
    '/api/dashboard/:usuarioId',
    async (req, res) => {
        const usuarioId =
            pegarUsuarioId(req);

        if (!usuarioId) {
            return res.status(400).json({
                message: 'Usuário inválido.'
            });
        }

        try {
            const [
                totalProdutos
            ] = await db.query(
                `
                SELECT
                    COUNT(*) AS totalProducts
                FROM produto
                WHERE usuario_id = ?
                `,
                [usuarioId]
            );

            const [
                estoqueBaixo
            ] = await db.query(
                `
                SELECT
                    COUNT(*) AS lowStockCount
                FROM produto
                WHERE usuario_id = ?
                  AND quantidade <= 10
                `,
                [usuarioId]
            );

            const [
                quantidadeTotal
            ] = await db.query(
                `
                SELECT
                    COALESCE(
                        SUM(quantidade),
                        0
                    ) AS totalQuantity
                FROM produto
                WHERE usuario_id = ?
                `,
                [usuarioId]
            );

            const [
                valorTotal
            ] = await db.query(
                `
                SELECT
                    COALESCE(
                        SUM(
                            quantidade *
                            preco_unitario
                        ),
                        0
                    ) AS totalValue
                FROM produto
                WHERE usuario_id = ?
                `,
                [usuarioId]
            );

            const [
                atividades
            ] = await db.query(
                `
                SELECT
                    id,
                    produto,
                    quantidade,
                    data,
                    tipo
                FROM (
                    SELECT
                        CONCAT('entrada-', e.id) AS id,
                        p.nome AS produto,
                        e.quantidade AS quantidade,
                        e.data_movimentacao AS data,
                        'Entrada' AS tipo
                    FROM entrada_estoque e
                    INNER JOIN produto p ON p.id = e.produto_id
                    WHERE p.usuario_id = ?
                    UNION ALL
                    SELECT
                        CONCAT('saida-', s.id) AS id,
                        p.nome AS produto,
                        s.quantidade AS quantidade,
                        s.data_movimentacao AS data,
                        'Saída' AS tipo
                    FROM saida_estoque s
                    INNER JOIN produto p ON p.id = s.produto_id
                    WHERE p.usuario_id = ?
                ) AS combinada
                ORDER BY data DESC
                LIMIT 5;
                `,
                [usuarioId, usuarioId]
            );

            return res.status(200).json({
                totalProducts: totalProdutos[0].totalProducts,
                lowStockCount: estoqueBaixo[0].lowStockCount,
                totalQuantity: quantidadeTotal[0].totalQuantity,
                totalValue: valorTotal[0].totalValue,
                recentActivities: atividades
            });

        } catch (error) {
            console.error('ERRO NO DASHBOARD:', error.message);
            return res.status(500).json({
                message: 'Erro ao carregar dados do dashboard.'
            });
        }
    }
);


// ==========================================
// BUSCAR PRODUTO PELO QR CODE
// ==========================================

app.get('/api/produto/code/:code', async (req, res) => {
    const usuarioId = pegarUsuarioId(req);
    const produtoId = parseInt(req.params.code, 10);

    if (!usuarioId || !Number.isInteger(produtoId) || produtoId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Dados inválidos.'
        });
    }

    try {
        const [produtos] = await db.query(
            `
            SELECT
                id,
                nome AS name,
                codigo AS code,
                quantidade AS stock,
                preco_unitario AS price
            FROM produto
            WHERE id = ?
              AND usuario_id = ?
            `,
            [produtoId, usuarioId]
        );

        if (produtos.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Produto não encontrado.'
            });
        }

        return res.status(200).json(produtos[0]);

    } catch (error) {
        console.error('ERRO AO BUSCAR PRODUTO:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao buscar produto.'
        });
    }
});


// ==========================================
// REGISTRAR ENTRADA DE ESTOQUE
// ==========================================

app.post('/api/stock/move', async (req, res) => {
    const usuarioId = pegarUsuarioId(req);

    const { productId, type, quantity } = req.body;

    const produtoId = parseInt(productId, 10);
    const quantidade = parseInt(quantity, 10);

    if (
        !usuarioId ||
        !Number.isInteger(produtoId) ||
        produtoId <= 0 ||
        !Number.isInteger(quantidade) ||
        quantidade <= 0 ||
        type !== 'Entrada'
    ) {
        return res.status(400).json({
            success: false,
            message: 'Dados da movimentação inválidos.'
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        // Verifica se o produto pertence ao usuário
        const [produtos] = await connection.query(
            `
            SELECT id, quantidade
            FROM produto
            WHERE id = ?
              AND usuario_id = ?
            FOR UPDATE
            `,
            [produtoId, usuarioId]
        );

        if (produtos.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Produto não encontrado.'
            });
        }

        // Atualiza a quantidade do estoque
        await connection.query(
            `
            UPDATE produto
            SET quantidade = quantidade + ?
            WHERE id = ?
              AND usuario_id = ?
            `,
            [quantidade, produtoId, usuarioId]
        );

        // Registra a movimentação de entrada
        await connection.query(
            `
            INSERT INTO entrada_estoque
                (produto_id, quantidade)
            VALUES (?, ?)
            `,
            [produtoId, quantidade]
        );

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: 'Entrada registrada com sucesso!'
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error('ERRO AO REGISTRAR ENTRADA:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao registrar entrada no estoque.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});


app.get('/api/history', async (req, res) => {
  try {
    const usuarioId = pegarUsuarioId(req);

    if (!usuarioId) {
      return res.status(400).json({
        message: 'Usuário não identificado.'
      });
    }

    const [movimentacoes] = await db.query(`
      SELECT
        id,
        product,
        quantity,
        date,
        hour,
        type
      FROM (
        SELECT
          CONCAT('entrada-', e.id) AS id,
          p.nome AS product,
          e.quantidade AS quantity,
          DATE_FORMAT(e.data_movimentacao, '%d/%m/%Y') AS date,
          DATE_FORMAT(e.data_movimentacao, '%H:%i') AS hour,
          'Entrada' AS type,
          e.data_movimentacao AS data_ordem
        FROM entrada_estoque e
        INNER JOIN produto p ON p.id = e.produto_id
        WHERE p.usuario_id = ?

        UNION ALL

        SELECT
          CONCAT('saida-', s.id) AS id,
          p.nome AS product,
          s.quantidade AS quantity,
          DATE_FORMAT(s.data_movimentacao, '%d/%m/%Y') AS date,
          DATE_FORMAT(s.data_movimentacao, '%H:%i') AS hour,
          'Saída' AS type,
          s.data_movimentacao AS data_ordem
        FROM saida_estoque s
        INNER JOIN produto p ON p.id = s.produto_id
        WHERE p.usuario_id = ?
      ) AS movimentacoes
      ORDER BY data_ordem DESC
    `, [usuarioId, usuarioId]);

    res.json(movimentacoes);

  } catch (error) {
    console.error('Erro ao carregar histórico:', error);

    res.status(500).json({
      message: 'Erro ao buscar movimentações.'
    });
  }
});


// ==========================================
// BUSCAR PERFIL DO USUÁRIO
// ==========================================

app.get('/api/profile/:usuarioId', async (req, res) => {
    const usuarioId = parseInt(req.params.usuarioId, 10);

    if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'ID do usuário inválido.'
        });
    }

    try {
        const [rows] = await db.query(
            `
            SELECT id, usuario, email
            FROM usuarios
            WHERE id = ?
            `,
            [usuarioId]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Usuário não encontrado.'
            });
        }

        return res.json({
            success: true,
            user: rows[0]
        });

    } catch (error) {
        console.error('ERRO AO BUSCAR PERFIL:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao buscar perfil.'
        });
    }
});


// ==========================================
// EDITAR PERFIL
// ==========================================

app.put('/api/profile', async (req, res) => {
    const usuarioId = parseInt(req.body.usuarioId, 10);

    const nome = String(req.body.nome || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();

    if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0 ||
        !nome ||
        !email
    ) {
        return res.status(400).json({
            success: false,
            message: 'Preencha todos os campos.'
        });
    }

    if (nome.length > 100) {
        return res.status(400).json({
            success: false,
            message: 'O nome deve ter no máximo 100 caracteres.'
        });
    }

    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (!emailValido) {
        return res.status(400).json({
            success: false,
            message: 'Informe um e-mail válido.'
        });
    }

    try {
        const [usuario] = await db.query(
            'SELECT id FROM usuarios WHERE id = ?',
            [usuarioId]
        );

        if (usuario.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Usuário não encontrado.'
            });
        }

        const [emailExistente] = await db.query(
            `
            SELECT id
            FROM usuarios
            WHERE email = ?
              AND id <> ?
            `,
            [email, usuarioId]
        );

        if (emailExistente.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Este e-mail já está sendo utilizado.'
            });
        }

        await db.query(
            `
            UPDATE usuarios
            SET usuario = ?, email = ?
            WHERE id = ?
            `,
            [nome, email, usuarioId]
        );

        return res.json({
            success: true,
            message: 'Perfil atualizado com sucesso!',
            user: {
                id: usuarioId,
                usuario: nome,
                email: email
            }
        });

    } catch (error) {
        console.error('ERRO AO EDITAR PERFIL:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao atualizar perfil.'
        });
    }
});


// ==========================================
// ALTERAR SENHA
// ==========================================

app.put('/api/change-password', async (req, res) => {
    const usuarioId = parseInt(req.body.usuarioId, 10);

    const senhaAtual = req.body.senhaAtual;
    const novaSenha = req.body.novaSenha;
    const confirmarSenha = req.body.confirmarSenha;

    if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0 ||
        typeof senhaAtual !== 'string' ||
        typeof novaSenha !== 'string' ||
        typeof confirmarSenha !== 'string' ||
        !senhaAtual ||
        !novaSenha ||
        !confirmarSenha
    ) {
        return res.status(400).json({
            success: false,
            message: 'Preencha todos os campos.'
        });
    }

    if (novaSenha.length < 8) {
        return res.status(400).json({
            success: false,
            message: 'A nova senha deve ter pelo menos 8 caracteres.'
        });
    }

    if (novaSenha !== confirmarSenha) {
        return res.status(400).json({
            success: false,
            message: 'As senhas não coincidem.'
        });
    }

    try {
        const [usuarios] = await db.query(
            `
            SELECT id, senha
            FROM usuarios
            WHERE id = ?
            `,
            [usuarioId]
        );

        if (usuarios.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Usuário não encontrado.'
            });
        }

        const usuario = usuarios[0];

        const senhaCorreta = verificarSenhaWerkzeug(
            senhaAtual,
            usuario.senha
        );

        if (!senhaCorreta) {
            return res.status(401).json({
                success: false,
                message: 'A senha atual está incorreta.'
            });
        }

        const salt = crypto.randomBytes(8).toString('hex');

        const hash = crypto.scryptSync(
            novaSenha,
            salt,
            64,
            {
                N: 32768,
                r: 8,
                p: 1,
                maxmem: 64 * 1024 * 1024
            }
        ).toString('hex');

        const novaSenhaHash =
            `scrypt:32768:8:1$${salt}$${hash}`;

        await db.query(
            `
            UPDATE usuarios
            SET senha = ?
            WHERE id = ?
            `,
            [novaSenhaHash, usuarioId]
        );

        return res.json({
            success: true,
            message: 'Senha alterada com sucesso!'
        });

    } catch (error) {
        console.error('ERRO AO ALTERAR SENHA:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Erro ao alterar senha.'
        });
    }
});


// Define a porta usando o .env ou assume a 3000 por segurança
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
