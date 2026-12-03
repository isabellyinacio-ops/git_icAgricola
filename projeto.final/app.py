import os
import smtplib
import secrets
import serial
import threading
import time
import uuid

from io import BytesIO
from xml.sax.saxutils import escape

from email.message import EmailMessage

from itsdangerous import (
    URLSafeTimedSerializer,
    BadSignature,
    SignatureExpired
)

from flask import (
    Flask,
    render_template,
    request,
    redirect,
    url_for,
    session,
    flash,
    jsonify,
    send_file
)

from conexao import conectar

from werkzeug.security import (
    generate_password_hash,
    check_password_hash
)

from validacao import (
    validar_usuario,
    validar_email,
    validar_senha,
    validar_confirmacao_senha,
    validar_produto,
    validar_quantidade,
    validar_preco,
    validar_movimentacao
)

from datetime import datetime

# ==========================================================
# IMPORTAÇÕES PARA GERAÇÃO DE PDF
# ==========================================================

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm

from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle
)


# ==========================================================
# CONFIGURAÇÕES DO FLASK
# ==========================================================

app = Flask(__name__)

app.secret_key = os.getenv(
    "FLASK_SECRET_KEY",
    "estoque2026"
)


# ==========================================================
# CONFIGURAÇÕES DE E-MAIL
# ==========================================================

EMAIL_REMETENTE = "inventorycontrol.agricola@gmail.com"

EMAIL_SENHA = os.getenv("EMAIL_SENHA")

EMAIL_SERVIDOR = "smtp.gmail.com"

EMAIL_PORTA = 587


# ==========================================================
# CONFIGURAÇÃO DO TOKEN DE RECUPERAÇÃO
# ==========================================================

serializer = URLSafeTimedSerializer(
    app.secret_key
)

TEMPO_EXPIRACAO_TOKEN = 1800  # 30 minutos

# ==========================================================
# FUNÇÕES AUXILIARES
# ==========================================================

def usuario_logado():
    return "usuario_id" in session


def resultado_validacao(resultado):
    """
    Aceita validações que retornem:

    (True, "Produto válido.")
    (False, "Produto inválido.")

    ou apenas uma mensagem de erro:

    "Produto inválido."

    ou:

    ""
    """

    if isinstance(resultado, tuple):

        if len(resultado) >= 2:
            valido = resultado[0]
            mensagem = resultado[1]

            return bool(valido), mensagem

        if len(resultado) == 1:
            return bool(resultado[0]), ""

    if isinstance(resultado, str):

        if resultado.strip() == "":
            return True, ""

        return False, resultado

    if isinstance(resultado, bool):
        return resultado, ""

    if resultado is None:
        return True, ""

    return bool(resultado), ""


# ==========================================================
# BUSCAR PRODUTOS DO USUÁRIO
# ==========================================================

def buscar_produtos_usuario():

    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                id,
                nome,
                quantidade,
                preco_unitario,
                usuario_id
            FROM produto
            WHERE usuario_id = %s
            ORDER BY id DESC
        """, (
            session["usuario_id"],
        ))

        return cursor.fetchall()

    except Exception as erro:

        print(
            "ERRO AO BUSCAR PRODUTOS:",
            erro
        )

        return []

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# BUSCAR NOTIFICAÇÕES
# ==========================================================

def buscar_notificacoes_usuario():

    conexao = None
    cursor = None

    notificacoes = []

    try:

        conexao = conectar()

        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # ==================================================
        # ESTOQUE BAIXO
        # ==================================================

        cursor.execute("""
            SELECT
                id,
                nome,
                quantidade
            FROM produto
            WHERE usuario_id = %s
              AND quantidade <= 10
            ORDER BY quantidade ASC
        """, (
            usuario_id,
        ))

        produtos_baixo = cursor.fetchall()

        for produto in produtos_baixo:

            notificacoes.append({

                "tipo": "Estoque baixo",

                "mensagem": (
                    f"O produto {produto['nome']} "
                    f"está com apenas "
                    f"{produto['quantidade']} unidade(s)."
                ),

                "data": None

            })


        # ==================================================
        # ENTRADAS RECENTES
        # ==================================================

        cursor.execute("""
            SELECT
                e.id,
                p.nome,
                e.quantidade,
                e.data_movimentacao
            FROM entrada_estoque e
            INNER JOIN produto p
                ON p.id = e.produto_id
            WHERE p.usuario_id = %s
            ORDER BY e.data_movimentacao DESC
            LIMIT 10
        """, (
            usuario_id,
        ))

        entradas = cursor.fetchall()

        for entrada in entradas:

            notificacoes.append({

                "tipo": "Entrada",

                "mensagem": (
                    f"Entrada de "
                    f"{entrada['quantidade']} unidade(s) "
                    f"do produto {entrada['nome']}."
                ),

                "data": entrada["data_movimentacao"]

            })


        # ==================================================
        # SAÍDAS RECENTES
        # ==================================================

        cursor.execute("""
            SELECT
                s.id,
                p.nome,
                s.quantidade,
                s.data_movimentacao
            FROM saida_estoque s
            INNER JOIN produto p
                ON p.id = s.produto_id
            WHERE p.usuario_id = %s
            ORDER BY s.data_movimentacao DESC
            LIMIT 10
        """, (
            usuario_id,
        ))

        saidas = cursor.fetchall()

        for saida in saidas:

            notificacoes.append({

                "tipo": "Saída",

                "mensagem": (
                    f"Saída de "
                    f"{saida['quantidade']} unidade(s) "
                    f"do produto {saida['nome']}."
                ),

                "data": saida["data_movimentacao"]

            })


        # ==================================================
        # ORDENAR NOTIFICAÇÕES
        # ==================================================

        def data_notificacao(item):

            if isinstance(
                item["data"],
                datetime
            ):

                return item["data"]

            return datetime.min


        notificacoes.sort(
            key=data_notificacao,
            reverse=True
        )


        return notificacoes


    except Exception as erro:

        print(
            "ERRO AO BUSCAR NOTIFICAÇÕES:",
            erro
        )

        return []


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# NOTIFICAÇÕES GLOBAIS
# ==========================================================

@app.context_processor
def adicionar_notificacoes_globais():

    if "usuario_id" not in session:

        return {
            "contador_notificacoes": 0,
            "notificacoes": []
        }

    notificacoes = buscar_notificacoes_usuario()

    return {

        "contador_notificacoes":
            len(notificacoes),

        "notificacoes":
            notificacoes

    }


# ==========================================================
# PÁGINA INICIAL
# ==========================================================

@app.route("/")
def inicio():

    return render_template(
        "inicio.html"
    )


# ==========================================================
# LOGIN
# ==========================================================

@app.route("/login")
def login():

    return render_template(
        "login.html"
    )


@app.route("/logar", methods=["POST"])
def logar():

    email = request.form.get(
        "email",
        ""
    ).strip()

    senha = request.form.get(
        "senha",
        ""
    )

    if not email or not senha:

        flash(
            "Preencha e-mail e senha.",
            "error"
        )

        return redirect(
            url_for("login")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )

        cursor.execute("""
            SELECT
                id,
                usuario,
                email,
                senha
            FROM usuarios
            WHERE email = %s
        """, (
            email,
        ))

        usuario = cursor.fetchone()


        if usuario:

            try:

                senha_correta = check_password_hash(
                    usuario["senha"],
                    senha
                )

            except Exception:

                senha_correta = False


            if senha_correta:

                session["usuario_id"] = (
                    usuario["id"]
                )

                session["usuario"] = (
                    usuario["usuario"]
                )

                session["email"] = (
                    usuario["email"]
                )

                flash(
                    "Login realizado com sucesso!",
                    "success"
                )

                return redirect(
                    url_for("dashboard")
                )


        flash(
            "E-mail ou senha incorretos.",
            "error"
        )

        return redirect(
            url_for("login")
        )


    except Exception as erro:

        print(
            "ERRO AO REALIZAR LOGIN:",
            erro
        )

        flash(
            "Erro ao realizar login.",
            "error"
        )

        return redirect(
            url_for("login")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# ENVIO DE E-MAIL DE RECUPERAÇÃO
# ==========================================================

def enviar_email_recuperacao(destinatario, link):

    if not EMAIL_SENHA:
        raise Exception("Senha de app do Gmail não configurada.")

    mensagem = EmailMessage()

    mensagem["Subject"] = "Recuperação de senha - IC Agrícola"
    mensagem["From"] = EMAIL_REMETENTE
    mensagem["To"] = destinatario

    mensagem.set_content(f"""
Olá!

Recebemos uma solicitação para redefinir sua senha
do Inventory Control Agrícola.

Para cadastrar uma nova senha, acesse o link abaixo:

{link}

Este link é válido por 30 minutos.

Se você não solicitou essa alteração, ignore este e-mail.

Atenciosamente,
Equipe IC Agrícola
""")

    with smtplib.SMTP(
        EMAIL_SERVIDOR,
        EMAIL_PORTA
    ) as servidor:

        servidor.starttls()

        servidor.login(
            EMAIL_REMETENTE,
            EMAIL_SENHA.replace(" ", "")
        )

        servidor.send_message(mensagem)

# ==========================================================
# TELA ESQUECI MINHA SENHA
# ==========================================================

@app.route("/esqueci_senha")
def esqueci_senha():

    return render_template(
        "esqueci_senha.html"
    )

# ==========================================================
# ENVIAR LINK DE RECUPERAÇÃO
# ==========================================================

@app.route("/enviar_link_recuperacao", methods=["POST"])
def enviar_link_recuperacao():

    email = request.form.get(
        "email",
        ""
    ).strip().lower()

    if not email:

        flash(
            "Informe seu e-mail.",
            "error"
        )

        return redirect(
            url_for("esqueci_senha")
        )

    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, email, senha
            FROM usuarios
            WHERE email = %s
        """, (email,))

        usuario = cursor.fetchone()

        # Não revelar se o e-mail existe ou não.
        if usuario:

            token = serializer.dumps(
                {
                    "email": usuario["email"],
                    "senha_hash": usuario["senha"]
                },
                salt="recuperacao-senha"
            )

            link = url_for(
                "redefinir_senha",
                token=token,
                _external=True
            )

            enviar_email_recuperacao(
                usuario["email"],
                link
            )

        flash(
            "Se o e-mail estiver cadastrado, você receberá "
            "um link de recuperação. Verifique sua caixa de entrada.",
            "success"
        )

        return redirect(
            url_for("login")
        )

    except Exception as erro:

        print(
            "ERRO AO ENVIAR RECUPERAÇÃO:",
            erro
        )

        flash(
            "Não foi possível enviar o e-mail. Tente novamente mais tarde.",
            "error"
        )

        return redirect(
            url_for("esqueci_senha")
        )

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# REDEFINIR SENHA
# ==========================================================

@app.route(
    "/redefinir_senha/<token>",
    methods=["GET", "POST"]
)
def redefinir_senha(token):

    try:

        email = serializer.loads(
            token,
            salt="recuperacao-senha",
            max_age=TEMPO_EXPIRACAO_TOKEN
        )

    except SignatureExpired:

        flash(
            "O link de recuperação expirou. Solicite outro.",
            "error"
        )

        return redirect(
            url_for("esqueci_senha")
        )

    except BadSignature:

        flash(
            "Link de recuperação inválido.",
            "error"
        )

        return redirect(
            url_for("esqueci_senha")
        )

    if request.method == "GET":

        return render_template(
            "redefinir_senha.html",
            token=token
        )

    senha = request.form.get(
        "senha",
        ""
    )

    confirmacao = request.form.get(
        "confirmacao",
        ""
    )

    # VALIDAR SENHA

    resultado = validar_senha(senha)

    valido, mensagem = resultado_validacao(resultado)

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for(
                "redefinir_senha",
                token=token
            )
        )

    # VALIDAR CONFIRMAÇÃO

    resultado = validar_confirmacao_senha(
        senha,
        confirmacao
    )

    valido, mensagem = resultado_validacao(resultado)

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for(
                "redefinir_senha",
                token=token
            )
        )

    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor()

        senha_hash = generate_password_hash(senha)

        cursor.execute("""
            UPDATE usuarios
            SET senha = %s
            WHERE email = %s
        """, (
            senha_hash,
            email
        ))

        if cursor.rowcount == 0:

            conexao.rollback()

            flash(
                "Não foi possível atualizar a senha.",
                "error"
            )

            return redirect(
                url_for("esqueci_senha")
            )

        conexao.commit()

        flash(
            "Senha redefinida com sucesso! Faça login com sua nova senha.",
            "success"
        )

        return redirect(
            url_for("login")
        )

    except Exception as erro:

        if conexao:
            conexao.rollback()

        print(
            "ERRO AO REDEFINIR SENHA:",
            erro
        )

        flash(
            "Erro ao atualizar a senha. Tente novamente.",
            "error"
        )

        return redirect(
            url_for(
                "redefinir_senha",
                token=token
            )
        )

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# CADASTRO DE USUÁRIO
# ==========================================================

@app.route("/cadastro")
def cadastro():

    return render_template(
        "cadastro.html"
    )


@app.route("/cadastrar", methods=["POST"])
def cadastrar():

    usuario = request.form.get(
        "usuario",
        ""
    ).strip()

    email = request.form.get(
        "email",
        ""
    ).strip()

    senha = request.form.get(
        "senha",
        ""
    )

    confirmacao = request.form.get(
        "confirmacao",
        ""
    )


    # USUÁRIO

    resultado = validar_usuario(
        usuario
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("cadastro")
        )


    # E-MAIL

    resultado = validar_email(
        email
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("cadastro")
        )


    # SENHA

    resultado = validar_senha(
        senha
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("cadastro")
        )


    # CONFIRMAÇÃO

    resultado = validar_confirmacao_senha(
        senha,
        confirmacao
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("cadastro")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )

        cursor.execute("""
            SELECT id
            FROM usuarios
            WHERE email = %s
        """, (
            email,
        ))

        usuario_existente = cursor.fetchone()


        if usuario_existente:

            flash(
                "Este e-mail já está cadastrado.",
                "error"
            )

            return redirect(
                url_for("cadastro")
            )


        senha_hash = generate_password_hash(
            senha
        )


        cursor.execute("""
            INSERT INTO usuarios
                (
                    usuario,
                    email,
                    senha
                )
            VALUES
                (
                    %s,
                    %s,
                    %s
                )
        """, (
            usuario,
            email,
            senha_hash
        ))


        conexao.commit()


        flash(
            "Cadastro realizado com sucesso!",
            "success"
        )

        return redirect(
            url_for("login")
        )


    except Exception as erro:

        if conexao:
            conexao.rollback()

        print(
            "ERRO AO CADASTRAR USUÁRIO:",
            erro
        )

        flash(
            "Erro ao realizar cadastro.",
            "error"
        )

        return redirect(
            url_for("cadastro")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# PERFIL
# ==========================================================

@app.route("/perfil", methods=["GET", "POST"])
def perfil():

    if not usuario_logado():
        return redirect(url_for("login"))

    conexao = None
    cursor = None

    try:

        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        # =========================
        # SALVAR ALTERAÇÕES
        # =========================
        if request.method == "POST":

            usuario_novo = request.form.get("usuario", "").strip()
            email_novo = request.form.get("email", "").strip()
            senha = request.form.get("senha", "")
            confirmacao = request.form.get("confirmacao", "")

            # Verifica campos obrigatórios
            if not usuario_novo or not email_novo:
                flash(
                    "Preencha o nome de usuário e o e-mail.",
                    "error"
                )
                return redirect(url_for("perfil"))

            # Verifica se as senhas coincidem
            if senha or confirmacao:

                if senha != confirmacao:
                    flash(
                        "As senhas não coincidem.",
                        "error"
                    )
                    return redirect(url_for("perfil"))

            # Verifica se o e-mail já pertence a outro usuário
            cursor.execute("""
                SELECT id
                FROM usuarios
                WHERE email = %s
                AND id != %s
            """, (
                email_novo,
                session["usuario_id"]
            ))

            email_existente = cursor.fetchone()

            if email_existente:
                flash(
                    "Este e-mail já está cadastrado.",
                    "error"
                )
                return redirect(url_for("perfil"))

            # Verifica se o nome de usuário já pertence a outro usuário
            cursor.execute("""
                SELECT id
                FROM usuarios
                WHERE usuario = %s
                AND id != %s
            """, (
                usuario_novo,
                session["usuario_id"]
            ))

            usuario_existente = cursor.fetchone()

            if usuario_existente:
                flash(
                    "Este nome de usuário já está cadastrado.",
                    "error"
                )
                return redirect(url_for("perfil"))

            # =========================
            # ATUALIZA COM OU SEM SENHA
            # =========================

            if senha:

                senha_hash = generate_password_hash(senha)

                cursor.execute("""
                    UPDATE usuarios
                    SET usuario = %s,
                        email = %s,
                        senha = %s
                    WHERE id = %s
                """, (
                    usuario_novo,
                    email_novo,
                    senha_hash,
                    session["usuario_id"]
                ))

            else:

                cursor.execute("""
                    UPDATE usuarios
                    SET usuario = %s,
                        email = %s
                    WHERE id = %s
                """, (
                    usuario_novo,
                    email_novo,
                    session["usuario_id"]
                ))

            conexao.commit()

            # Atualiza o nome armazenado na sessão
            session["usuario"] = usuario_novo

            flash(
                "Perfil atualizado com sucesso!",
                "success"
            )

            return redirect(url_for("perfil"))

        # =========================
        # CARREGAR PERFIL
        # =========================

        cursor.execute("""
            SELECT
                id,
                usuario,
                email
            FROM usuarios
            WHERE id = %s
        """, (
            session["usuario_id"],
        ))

        usuario = cursor.fetchone()

        return render_template(
            "perfil.html",
            usuario=usuario
        )

    except Exception as erro:

        print(
            "ERRO AO CARREGAR/ATUALIZAR PERFIL:",
            erro
        )

        if conexao:
            conexao.rollback()

        flash(
            "Erro ao atualizar o perfil.",
            "error"
        )

        return redirect(
            url_for("perfil")
        )

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# DASHBOARD
# ==========================================================


@app.route("/dashboard")
def dashboard():

    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = conectar()
    cursor = conexao.cursor(dictionary=True)

    try:

        # PRODUTOS COM SUAS CATEGORIAS
        cursor.execute("""
            SELECT
                p.id,
                p.nome,
                p.quantidade,
                p.preco_unitario,
                p.categoria_id,
                COALESCE(c.nome, 'Sem categoria') AS categoria
            FROM produto p
            LEFT JOIN categoria c
                ON p.categoria_id = c.id
                AND c.usuario_id = p.usuario_id
            WHERE p.usuario_id = %s
            ORDER BY p.id DESC
        """, (usuario_id,))

        produtos = cursor.fetchall()

        # CATEGORIAS DO USUÁRIO
        cursor.execute("""
            SELECT id, nome
            FROM categoria
            WHERE usuario_id = %s
            ORDER BY nome ASC
        """, (usuario_id,))

        categorias = cursor.fetchall()

        # TOTAL DE PRODUTOS
        cursor.execute("""
            SELECT COUNT(*) AS total
            FROM produto
            WHERE usuario_id = %s
        """, (usuario_id,))

        total_produtos = cursor.fetchone()["total"]

        # QUANTIDADE TOTAL EM ESTOQUE
        cursor.execute("""
            SELECT COALESCE(SUM(quantidade), 0) AS total
            FROM produto
            WHERE usuario_id = %s
        """, (usuario_id,))

        total_quantidade = cursor.fetchone()["total"]

        # VALOR TOTAL DO ESTOQUE
        cursor.execute("""
            SELECT COALESCE(
                SUM(quantidade * preco_unitario), 0
            ) AS total
            FROM produto
            WHERE usuario_id = %s
        """, (usuario_id,))

        valor_total = cursor.fetchone()["total"]

        # PRODUTOS COM ESTOQUE BAIXO
        cursor.execute("""
            SELECT COUNT(*) AS total
            FROM produto
            WHERE usuario_id = %s
            AND quantidade <= 10
        """, (usuario_id,))

        estoque_baixo = cursor.fetchone()["total"]

    finally:
        cursor.close()
        conexao.close()

    from datetime import datetime

    data_atual = datetime.now().strftime("%d/%m/%Y")

    return render_template(
        "dashboard.html",
        produtos=produtos,
        categorias=categorias,
        total_produtos=total_produtos,
        total_quantidade=total_quantidade,
        valor_total=valor_total,
        estoque_baixo=estoque_baixo,
        data_atual=data_atual
    )


# ==========================================================
# PRODUTOS
# ==========================================================

@app.route("/produtos")
def produtos():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    lista_produtos = (
        buscar_produtos_usuario()
    )


    return render_template(
        "produtos.html",
        produtos=lista_produtos
    )


# ==========================================================
# CADASTRAR PRODUTO
# ==========================================================


@app.route("/cadastrar_produto", methods=["GET", "POST"])
def cadastrar_produto():

    if not usuario_logado():
        return redirect(url_for("login"))

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # Buscar categorias do usuário
        cursor.execute("""
            SELECT id, nome, descricao
            FROM categoria
            WHERE usuario_id = %s
            ORDER BY nome
        """, (usuario_id,))

        categorias = cursor.fetchall()

        # Data atual
        data_atual = datetime.now().strftime("%d/%m/%Y")

        # Abrir página
        if request.method == "GET":
            return render_template(
                "cadastrar_produto.html",
                categorias=categorias,
                data_atual=data_atual
            )

        # Receber formulário
        nome = request.form.get("nome", "").strip()
        preco_unitario = request.form.get(
            "preco_unitario", ""
        ).strip()

        categoria_id = request.form.get(
            "categoria_id", ""
        ).strip()

        # Validar nome
        resultado = validar_produto(nome)
        valido, mensagem = resultado_validacao(resultado)

        if not valido:
            flash(mensagem, "error")
            return redirect(url_for("cadastrar_produto"))

        # Validar preço
        resultado = validar_preco(preco_unitario)
        valido, mensagem = resultado_validacao(resultado)

        if not valido:
            flash(mensagem, "error")
            return redirect(url_for("cadastrar_produto"))

        try:
            preco = float(
                str(preco_unitario).replace(",", ".")
            )
        except (ValueError, TypeError):
            flash("Informe um preço válido.", "error")
            return redirect(url_for("cadastrar_produto"))

        if preco < 0:
            flash("O preço não pode ser negativo.", "error")
            return redirect(url_for("cadastrar_produto"))

        # Categoria opcional
        if not categoria_id:
            categoria_id = None

        else:
            try:
                categoria_id = int(categoria_id)
            except (ValueError, TypeError):
                flash("Categoria inválida.", "error")
                return redirect(url_for("cadastrar_produto"))

            # Confirmar que a categoria pertence ao usuário
            cursor.execute("""
                SELECT id
                FROM categoria
                WHERE id = %s
                AND usuario_id = %s
            """, (categoria_id, usuario_id))

            categoria = cursor.fetchone()

            if not categoria:
                flash("Categoria inválida.", "error")
                return redirect(url_for("cadastrar_produto"))

        # Cadastrar produto
        cursor.execute("""
            INSERT INTO produto
            (
                nome,
                quantidade,
                preco_unitario,
                usuario_id,
                categoria_id
            )
            VALUES (%s, %s, %s, %s, %s)
        """, (
            nome,
            0,
            preco,
            usuario_id,
            categoria_id
        ))

        conexao.commit()

        flash("Produto cadastrado com sucesso!", "success")

        return redirect(url_for("produtos"))

    except Exception as erro:

        if conexao:
            conexao.rollback()

        print("ERRO AO CADASTRAR PRODUTO:", erro)

        flash("Erro ao cadastrar produto.", "error")

        return redirect(url_for("cadastrar_produto"))

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# EDITAR PRODUTO
# ==========================================================

@app.route(
    "/editar_produto/<int:id>"
)
def editar_produto(id):

    if not usuario_logado():

        return redirect(
            url_for("login")
        )

    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )

        usuario_id = session["usuario_id"]

        # ==================================================
        # BUSCAR PRODUTO
        # ==================================================

        cursor.execute("""
            SELECT
                p.id,
                p.nome,
                p.quantidade,
                p.preco_unitario,
                p.categoria_id
            FROM produto p
            WHERE p.id = %s
            AND p.usuario_id = %s
        """, (
            id,
            usuario_id
        ))

        produto = cursor.fetchone()

        if not produto:

            flash(
                "Produto não encontrado.",
                "error"
            )

            return redirect(
                url_for("produtos")
            )

        # ==================================================
        # BUSCAR CATEGORIAS
        # ==================================================

        cursor.execute("""
            SELECT
                id,
                nome,
                descricao
            FROM categoria
            WHERE usuario_id = %s
            ORDER BY nome
        """, (
            usuario_id,
        ))

        categorias = cursor.fetchall()

        # ==================================================
        # DATA ATUAL
        # ==================================================

        data_atual = datetime.now().strftime(
            "%d/%m/%Y"
        )

        return render_template(
            "editar_produto.html",
            produto=produto,
            categorias=categorias,
            data_atual=data_atual
        )

    except Exception as erro:

        print(
            "ERRO AO EDITAR PRODUTO:",
            erro
        )

        flash(
            "Erro ao carregar produto.",
            "error"
        )

        return redirect(
            url_for("produtos")
        )

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# ATUALIZAR PRODUTO
# ==========================================================

@app.route("/atualizar_produto/<int:id>", methods=["POST"])
def atualizar_produto(id):

    if not usuario_logado():
        return redirect(url_for("login"))

    nome = request.form.get("nome", "").strip()
    preco = request.form.get("preco_unitario", "").strip()
    categoria_id = request.form.get("categoria_id", "").strip()

    # VALIDAR NOME
    resultado = validar_produto(nome)
    valido, mensagem = resultado_validacao(resultado)

    if not valido:
        flash(mensagem, "error")
        return redirect(url_for("editar_produto", id=id))

    # VALIDAR PREÇO
    resultado = validar_preco(preco)
    valido, mensagem = resultado_validacao(resultado)

    if not valido:
        flash(mensagem, "error")
        return redirect(url_for("editar_produto", id=id))

    try:
        preco_float = float(str(preco).replace(",", "."))
    except (ValueError, TypeError):
        flash("Informe um preço válido.", "error")
        return redirect(url_for("editar_produto", id=id))

    if preco_float < 0:
        flash("O preço não pode ser negativo.", "error")
        return redirect(url_for("editar_produto", id=id))

    # VALIDAR CATEGORIA
    try:
        categoria_id = int(categoria_id)
    except (ValueError, TypeError):
        flash("Selecione uma categoria válida.", "error")
        return redirect(url_for("editar_produto", id=id))

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # CONFIRMAR PRODUTO
        cursor.execute("""
            SELECT id
            FROM produto
            WHERE id = %s AND usuario_id = %s
        """, (id, usuario_id))

        if not cursor.fetchone():
            flash("Produto não encontrado.", "error")
            return redirect(url_for("produtos"))

        # CONFIRMAR CATEGORIA
        cursor.execute("""
            SELECT id
            FROM categoria
            WHERE id = %s AND usuario_id = %s
        """, (categoria_id, usuario_id))

        if not cursor.fetchone():
            flash("Categoria inválida.", "error")
            return redirect(url_for("editar_produto", id=id))

        # ATUALIZAR PRODUTO
        cursor.execute("""
            UPDATE produto
            SET nome = %s,
                preco_unitario = %s,
                categoria_id = %s
            WHERE id = %s
              AND usuario_id = %s
        """, (nome, preco_float, categoria_id, id, usuario_id))

        conexao.commit()

        flash("Produto atualizado com sucesso!", "success")
        return redirect(url_for("produtos"))

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO ATUALIZAR PRODUTO:", erro)

        flash("Erro ao atualizar produto.", "error")
        return redirect(url_for("editar_produto", id=id))

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# EXCLUIR PRODUTO
# ==========================================================

@app.route(
    "/excluir/<int:id>",
    methods=["POST"]
)
def excluir(id):

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )


        # CONFIRMAR PRODUTO

        cursor.execute("""
            SELECT id
            FROM produto
            WHERE id = %s
              AND usuario_id = %s
        """, (
            id,
            session["usuario_id"]
        ))


        produto = cursor.fetchone()


        if not produto:

            flash(
                "Produto não encontrado.",
                "error"
            )

            return redirect(
                url_for("produtos")
            )


        # EXCLUIR ENTRADAS

        cursor.execute("""
            DELETE FROM entrada_estoque
            WHERE produto_id = %s
        """, (
            id,
        ))


        # EXCLUIR SAÍDAS

        cursor.execute("""
            DELETE FROM saida_estoque
            WHERE produto_id = %s
        """, (
            id,
        ))


        # EXCLUIR PRODUTO

        cursor.execute("""
            DELETE FROM produto
            WHERE id = %s
              AND usuario_id = %s
        """, (
            id,
            session["usuario_id"]
        ))


        conexao.commit()


        flash(
            "Produto excluído com sucesso!",
            "success"
        )

        return redirect(
            url_for("produtos")
        )


    except Exception as erro:

        if conexao:
            conexao.rollback()

        print(
            "ERRO AO EXCLUIR PRODUTO:",
            erro
        )

        flash(
            "Erro ao excluir produto.",
            "error"
        )

        return redirect(
            url_for("produtos")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# ENTRADA DE ESTOQUE
# ==========================================================

@app.route("/entrada")
def entrada():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    produtos_usuario = (
        buscar_produtos_usuario()
    )


    return render_template(
        "entrada.html",
        produtos=produtos_usuario
    )


@app.route(
    "/registrar_entrada",
    methods=["POST"]
)
def registrar_entrada():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    produto_id = request.form.get(
        "produto",
        ""
    ).strip()

    quantidade = request.form.get(
        "quantidade",
        ""
    ).strip()


    # VALIDAR QUANTIDADE

    resultado = validar_quantidade(
        quantidade
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("entrada")
        )


    if not produto_id:

        flash(
            "Selecione um produto.",
            "error"
        )

        return redirect(
            url_for("entrada")
        )


    try:

        quantidade_int = int(
            quantidade
        )

    except (ValueError, TypeError):

        flash(
            "Informe uma quantidade válida.",
            "error"
        )

        return redirect(
            url_for("entrada")
        )


    if quantidade_int <= 0:

        flash(
            "A quantidade deve ser maior que zero.",
            "error"
        )

        return redirect(
            url_for("entrada")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )


        # CONFIRMAR PRODUTO

        cursor.execute("""
            SELECT id
            FROM produto
            WHERE id = %s
              AND usuario_id = %s
        """, (
            produto_id,
            session["usuario_id"]
        ))


        produto = cursor.fetchone()


        if not produto:

            flash(
                "Produto inválido.",
                "error"
            )

            return redirect(
                url_for("entrada")
            )


        # REGISTRAR ENTRADA

        cursor.execute("""
            INSERT INTO entrada_estoque
                (
                    produto_id,
                    quantidade
                )
            VALUES
                (
                    %s,
                    %s
                )
        """, (
            produto_id,
            quantidade_int
        ))


        # ATUALIZAR ESTOQUE

        cursor.execute("""
            UPDATE produto
            SET quantidade =
                quantidade + %s
            WHERE id = %s
              AND usuario_id = %s
        """, (
            quantidade_int,
            produto_id,
            session["usuario_id"]
        ))


        conexao.commit()


        flash(
            "Entrada registrada com sucesso!",
            "success"
        )

        return redirect(
            url_for("entrada")
        )


    except Exception as erro:

        if conexao:
            conexao.rollback()

        print(
            "ERRO AO REGISTRAR ENTRADA:",
            erro
        )

        flash(
            "Erro ao registrar entrada.",
            "error"
        )

        return redirect(
            url_for("entrada")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# SAÍDA DE ESTOQUE
# ==========================================================

@app.route("/saida")
def saida():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    produtos_usuario = (
        buscar_produtos_usuario()
    )


    return render_template(
        "saida.html",
        produtos=produtos_usuario
    )


@app.route(
    "/registrar_saida",
    methods=["POST"]
)
def registrar_saida():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    produto_id = request.form.get(
        "produto",
        ""
    ).strip()

    quantidade = request.form.get(
        "quantidade",
        ""
    ).strip()


    # VALIDAR QUANTIDADE

    resultado = validar_quantidade(
        quantidade
    )

    valido, mensagem = resultado_validacao(
        resultado
    )

    if not valido:

        flash(
            mensagem,
            "error"
        )

        return redirect(
            url_for("saida")
        )


    if not produto_id:

        flash(
            "Selecione um produto.",
            "error"
        )

        return redirect(
            url_for("saida")
        )


    try:

        quantidade_saida = int(
            quantidade
        )

    except (ValueError, TypeError):

        flash(
            "Informe uma quantidade válida.",
            "error"
        )

        return redirect(
            url_for("saida")
        )


    if quantidade_saida <= 0:

        flash(
            "A quantidade deve ser maior que zero.",
            "error"
        )

        return redirect(
            url_for("saida")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )


        # BUSCAR PRODUTO

        cursor.execute("""
            SELECT
                id,
                quantidade
            FROM produto
            WHERE id = %s
              AND usuario_id = %s
        """, (
            produto_id,
            session["usuario_id"]
        ))


        produto = cursor.fetchone()


        if not produto:

            flash(
                "Produto inválido.",
                "error"
            )

            return redirect(
                url_for("saida")
            )


        # VERIFICAR ESTOQUE

        if quantidade_saida > produto["quantidade"]:

            flash(
                "Quantidade insuficiente em estoque.",
                "error"
            )

            return redirect(
                url_for("saida")
            )


        # REGISTRAR SAÍDA

        cursor.execute("""
            INSERT INTO saida_estoque
                (
                    produto_id,
                    quantidade
                )
            VALUES
                (
                    %s,
                    %s
                )
        """, (
            produto_id,
            quantidade_saida
        ))


        # ATUALIZAR ESTOQUE

        cursor.execute("""
            UPDATE produto
            SET quantidade =
                quantidade - %s
            WHERE id = %s
              AND usuario_id = %s
        """, (
            quantidade_saida,
            produto_id,
            session["usuario_id"]
        ))


        conexao.commit()


        flash(
            "Saída registrada com sucesso!",
            "success"
        )

        return redirect(
            url_for("saida")
        )


    except Exception as erro:

        if conexao:
            conexao.rollback()

        print(
            "ERRO AO REGISTRAR SAÍDA:",
            erro
        )

        flash(
            "Erro ao registrar saída.",
            "error"
        )

        return redirect(
            url_for("saida")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# MOVIMENTAÇÕES
# ==========================================================

@app.route("/movimentacao")
def movimentacao():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )

        usuario_id = session["usuario_id"]


        # ==================================================
        # CONSULTA DE MOVIMENTAÇÕES
        #
        # A consulta foi feita usando uma subconsulta para
        # evitar problemas do MySQL com ORDER BY no UNION.
        # ==================================================

        cursor.execute("""
            SELECT
                id,
                produto,
                quantidade,
                data,
                tipo
            FROM (

                SELECT
                    e.id AS id,
                    p.nome AS produto,
                    e.quantidade AS quantidade,
                    e.data_movimentacao AS data,
                    'Entrada' AS tipo

                FROM entrada_estoque e

                INNER JOIN produto p
                    ON p.id = e.produto_id

                WHERE p.usuario_id = %s


                UNION ALL


                SELECT
                    s.id AS id,
                    p.nome AS produto,
                    s.quantidade AS quantidade,
                    s.data_movimentacao AS data,
                    'Saída' AS tipo

                FROM saida_estoque s

                INNER JOIN produto p
                    ON p.id = s.produto_id

                WHERE p.usuario_id = %s

            ) AS movimentacoes_tabela

            ORDER BY data DESC
        """, (
            usuario_id,
            usuario_id
        ))


        movimentacoes = cursor.fetchall()


        total_movimentacao = len(
            movimentacoes
        )


        print(
            "MOVIMENTAÇÕES CARREGADAS:",
            total_movimentacao
        )


        return render_template(
            "movimentacao.html",
            movimentacoes=movimentacoes,
            total_movimentacao=total_movimentacao
        )


    except Exception as erro:

        # AGORA O ERRO REAL APARECE NO TERMINAL

        print(
            "=========================================="
        )

        print(
            "ERRO AO CARREGAR MOVIMENTAÇÕES:"
        )

        print(
            erro
        )

        print(
            "=========================================="
        )


        flash(
            "Erro ao carregar movimentações.",
            "error"
        )

        return redirect(
            url_for("dashboard")
        )


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# NOTIFICAÇÕES
# ==========================================================

@app.route("/notificacoes")
def notificacoes():

    if not usuario_logado():

        return redirect(
            url_for("login")
        )


    lista_notificacoes = (
        buscar_notificacoes_usuario()
    )


    return render_template(
        "notificacoes.html",
        notificacoes=lista_notificacoes,
        notificacoes_recentes=lista_notificacoes
    )


# ==========================================================
# API DO DASHBOARD
# ==========================================================

@app.route(
    "/api/dashboard/<int:usuario_id>"
)
def api_dashboard(usuario_id):

    if not usuario_logado():

        return jsonify({
            "erro":
                "Usuário não autenticado"
        }), 401


    if usuario_id != session["usuario_id"]:

        return jsonify({
            "erro":
                "Acesso não permitido"
        }), 403


    conexao = None
    cursor = None

    try:

        conexao = conectar()

        cursor = conexao.cursor(
            dictionary=True
        )


        # TOTAL DE PRODUTOS

        cursor.execute("""
            SELECT
                COUNT(*) AS totalProducts
            FROM produto
            WHERE usuario_id = %s
        """, (
            usuario_id,
        ))

        total_products = cursor.fetchone()[
            "totalProducts"
        ]


        # ESTOQUE BAIXO

        cursor.execute("""
            SELECT
                COUNT(*) AS lowStockCount
            FROM produto
            WHERE usuario_id = %s
              AND quantidade <= 10
        """, (
            usuario_id,
        ))

        low_stock_count = cursor.fetchone()[
            "lowStockCount"
        ]


        # ATIVIDADES

        cursor.execute("""
            SELECT
                id,
                produto,
                quantidade,
                data,
                tipo

            FROM (

                SELECT
                    CONCAT(
                        'entrada-',
                        e.id
                    ) AS id,

                    p.nome AS produto,

                    e.quantidade AS quantidade,

                    e.data_movimentacao AS data,

                    'Entrada' AS tipo

                FROM entrada_estoque e

                INNER JOIN produto p
                    ON p.id = e.produto_id

                WHERE p.usuario_id = %s


                UNION ALL


                SELECT
                    CONCAT(
                        'saida-',
                        s.id
                    ) AS id,

                    p.nome AS produto,

                    s.quantidade AS quantidade,

                    s.data_movimentacao AS data,

                    'Saída' AS tipo

                FROM saida_estoque s

                INNER JOIN produto p
                    ON p.id = s.produto_id

                WHERE p.usuario_id = %s

            ) AS atividades_tabela

            ORDER BY data DESC

            LIMIT 5
        """, (
            usuario_id,
            usuario_id
        ))


        atividades = cursor.fetchall()


        for atividade in atividades:

            if isinstance(
                atividade["data"],
                datetime
            ):

                atividade["data"] = (
                    atividade["data"]
                    .strftime(
                        "%d/%m/%Y %H:%M"
                    )
                )


        return jsonify({

            "totalProducts":
                total_products,

            "lowStockCount":
                low_stock_count,

            "recentActivities":
                atividades

        })


    except Exception as erro:

        print(
            "ERRO NA API DO DASHBOARD:",
            erro
        )

        return jsonify({
            "erro":
                "Erro ao carregar dados"
        }), 500


    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()




@app.route("/categorias")
def categorias():
    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = conectar()
    cursor = conexao.cursor(dictionary=True)

    cursor.execute("""
        SELECT
            c.id,
            c.nome,
            c.descricao,
            COUNT(p.id) AS total_produtos
        FROM categoria c
        LEFT JOIN produto p
            ON p.categoria_id = c.id
            AND p.usuario_id = %s
        WHERE c.usuario_id = %s
        GROUP BY c.id, c.nome, c.descricao
        ORDER BY c.nome
    """, (usuario_id, usuario_id))

    categorias = cursor.fetchall()

    cursor.close()
    conexao.close()

    return render_template(
        "categorias.html",
        categorias=categorias
    )

@app.route("/categoria/<int:id>")
def categoria_detalhes(id):
    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = conectar()
    cursor = conexao.cursor(dictionary=True)

    cursor.execute("""
        SELECT id, nome, descricao
        FROM categoria
        WHERE id = %s
        AND usuario_id = %s
    """, (id, usuario_id))

    categoria = cursor.fetchone()

    if not categoria:
        cursor.close()
        conexao.close()

        flash("Categoria não encontrada.", "erro")
        return redirect(url_for("categorias"))

    cursor.execute("""
        SELECT
            id,
            nome,
            quantidade,
            preco_unitario
        FROM produto
        WHERE categoria_id = %s
        AND usuario_id = %s
        ORDER BY nome
    """, (id, usuario_id))

    produtos = cursor.fetchall()

    cursor.close()
    conexao.close()

    return render_template(
        "categoria_detalhes.html",
        categoria=categoria,
        produtos=produtos
    )

@app.route("/editar_categoria/<int:id>", methods=["POST"])
def editar_categoria(id):
    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    nome = request.form.get("nome", "").strip()
    descricao = request.form.get("descricao", "").strip()

    if not nome:
        flash("Informe o nome da categoria.", "erro")
        return redirect(url_for("categorias"))

    conexao = conectar()
    cursor = conexao.cursor(dictionary=True)

    # Verifica se a categoria pertence ao usuário
    cursor.execute("""
        SELECT id
        FROM categoria
        WHERE id = %s AND usuario_id = %s
    """, (id, usuario_id))

    categoria = cursor.fetchone()

    if not categoria:
        cursor.close()
        conexao.close()
        flash("Categoria não encontrada.", "erro")
        return redirect(url_for("categorias"))

    # Impede categorias com nomes duplicados para o mesmo usuário
    cursor.execute("""
        SELECT id
        FROM categoria
        WHERE nome = %s
        AND usuario_id = %s
        AND id != %s
    """, (nome, usuario_id, id))

    duplicada = cursor.fetchone()

    if duplicada:
        cursor.close()
        conexao.close()
        flash("Você já possui uma categoria com esse nome.", "erro")
        return redirect(url_for("categorias"))

    cursor.execute("""
        UPDATE categoria
        SET nome = %s, descricao = %s
        WHERE id = %s AND usuario_id = %s
    """, (nome, descricao, id, usuario_id))

    conexao.commit()

    cursor.close()
    conexao.close()

    flash("Categoria atualizada com sucesso!", "sucesso")

    return redirect(url_for("categoria_detalhes", id=id))


@app.route("/excluir_categoria/<int:id>", methods=["POST"])
def excluir_categoria(id):

    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = conectar()
    cursor = conexao.cursor()

    try:

        # Verifica se a categoria pertence ao usuário
        cursor.execute("""
            SELECT id
            FROM categoria
            WHERE id = %s
            AND usuario_id = %s
        """, (id, usuario_id))

        categoria = cursor.fetchone()

        if not categoria:
            conexao.rollback()

            flash("Categoria não encontrada.", "erro")

            return redirect(url_for("categorias"))

        # Retira os produtos da categoria,
        # mas mantém os produtos cadastrados
        cursor.execute("""
            UPDATE produto
            SET categoria_id = NULL
            WHERE categoria_id = %s
            AND usuario_id = %s
        """, (id, usuario_id))

        # Exclui somente a categoria do usuário
        cursor.execute("""
            DELETE FROM categoria
            WHERE id = %s
            AND usuario_id = %s
        """, (id, usuario_id))

        conexao.commit()

        flash(
            "Categoria excluída com sucesso! "
            "Os produtos foram mantidos sem categoria.",
            "sucesso"
        )

    except Exception as erro:

        conexao.rollback()

        print("Erro ao excluir categoria:", erro)

        flash(
            "Ocorreu um erro ao excluir a categoria. "
            "Tente novamente.",
            "erro"
        )

    finally:
        cursor.close()
        conexao.close()

    return redirect(url_for("categorias"))

@app.route("/produto/<int:id>")
def produto_detalhes(id):

    if "usuario_id" not in session:
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = None
    cursor = None

    try:

        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                p.id,
                p.nome,
                p.quantidade,
                p.preco_unitario,
                p.categoria_id,
                c.nome AS categoria_nome
            FROM produto p
            LEFT JOIN categoria c
                ON p.categoria_id = c.id
            WHERE p.id = %s
            AND p.usuario_id = %s
        """, (id, usuario_id))

        produto = cursor.fetchone()

        if not produto:
            flash("Produto não encontrado.", "erro")
            return redirect(url_for("produtos"))

        return render_template(
            "produto_detalhes.html",
            produto=produto
        )

    except Exception as erro:

        print("ERRO AO CARREGAR PRODUTO:", erro)

        flash(
            "Erro ao carregar informações do produto.",
            "erro"
        )

        return redirect(url_for("produtos"))

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

@app.route("/cadastrar_categoria", methods=["GET", "POST"])
def cadastrar_categoria():
    if "usuario_id" not in session:
        return redirect(url_for("login"))

    if request.method == "POST":

        nome = request.form.get("nome", "").strip()
        descricao = request.form.get("descricao", "").strip()

        if not nome:
            flash("Informe o nome da categoria.", "erro")
            return redirect(url_for("cadastrar_categoria"))

        usuario_id = session["usuario_id"]

        conexao = conectar()
        cursor = conexao.cursor()

        cursor.execute("""
            INSERT INTO categoria (nome, descricao, usuario_id)
            VALUES (%s, %s, %s)
        """, (nome, descricao, usuario_id))

        conexao.commit()

        cursor.close()
        conexao.close()

        flash("Categoria cadastrada com sucesso!", "sucesso")

        return redirect(url_for("categorias"))

    return render_template("cadastrar_categoria.html")
# ==========================================================
# LOGOUT
# ==========================================================

@app.route("/logout")
def logout():

    session.clear()

    flash(
        "Você saiu da sua conta.",
        "success"
    )

    return redirect(
        url_for("login")
    )

@app.route("/404")
def pagina_404():
    return render_template("404.html"), 404

@app.errorhandler(404)
def pagina_nao_encontrada(e):
    return render_template("404.html"), 404



# ==========================================================
# FORNECEDORES
# ==========================================================


@app.route("/fornecedores")
def fornecedores():

    if not usuario_logado():
        return redirect(url_for("login"))

    conexao = None
    cursor = None

    usuario_id = session["usuario_id"]

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        pesquisa = request.args.get("pesquisa", "").strip()
        status = request.args.get("status", "").strip()

        sql = """
            SELECT
                f.id,
                f.nome,
                f.cnpj,
                f.responsavel,
                f.telefone,
                f.email,
                f.endereco,
                f.observacoes,
                f.status,

                (
                    SELECT COUNT(*)
                    FROM fornecedor_produto fp
                    WHERE fp.fornecedor_id = f.id
                    AND fp.usuario_id = f.usuario_id
                ) AS total_produtos,

                (
                    SELECT GROUP_CONCAT(
                        p.nome
                        ORDER BY p.nome ASC
                        SEPARATOR ', '
                    )
                    FROM fornecedor_produto fp
                    INNER JOIN produto p
                        ON p.id = fp.produto_id
                    WHERE fp.fornecedor_id = f.id
                    AND fp.usuario_id = f.usuario_id
                    AND p.usuario_id = f.usuario_id
                ) AS produtos_fornecidos,

                (
                    SELECT COUNT(*)
                    FROM pedido_compra pc
                    WHERE pc.fornecedor_id = f.id
                    AND pc.usuario_id = f.usuario_id
                ) AS total_pedidos

            FROM fornecedor f

            WHERE f.usuario_id = %s
        """

        parametros = [usuario_id]

        if pesquisa:
            sql += """
                AND (
                    f.nome LIKE %s
                    OR f.cnpj LIKE %s
                    OR f.responsavel LIKE %s
                )
            """

            busca = f"%{pesquisa}%"

            parametros.extend([
                busca,
                busca,
                busca
            ])

        if status in ["Ativo", "Inativo"]:
            sql += " AND f.status = %s"
            parametros.append(status)

        sql += " ORDER BY f.nome ASC"

        cursor.execute(sql, parametros)

        lista_fornecedores = cursor.fetchall()

        cursor.execute("""
            SELECT
                COUNT(*) AS total,

                SUM(
                    CASE
                        WHEN status = 'Ativo' THEN 1
                        ELSE 0
                    END
                ) AS ativos,

                SUM(
                    CASE
                        WHEN status = 'Inativo' THEN 1
                        ELSE 0
                    END
                ) AS inativos

            FROM fornecedor
            WHERE usuario_id = %s
        """, (usuario_id,))

        indicadores = cursor.fetchone()

        return render_template(
            "fornecedores.html",
            fornecedores=lista_fornecedores,
            indicadores=indicadores,
            pesquisa=pesquisa,
            status=status
        )

    except Exception as erro:

        print("ERRO AO BUSCAR FORNECEDORES:", erro)

        flash(
            "Erro ao carregar fornecedores.",
            "error"
        )

        return redirect(url_for("dashboard"))

    finally:

        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

# ==========================================================
# CADASTRAR FORNECEDOR
# ==========================================================

@app.route("/cadastrar_fornecedor", methods=["GET", "POST"])
def cadastrar_fornecedor():

    if not usuario_logado():
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        # BUSCAR PRODUTOS DO USUÁRIO
        cursor.execute("""
            SELECT id, nome
            FROM produto
            WHERE usuario_id = %s
            ORDER BY nome ASC
        """, (usuario_id,))

        produtos = cursor.fetchall()

        if request.method == "GET":
            return render_template(
                "cadastrar_fornecedor.html",
                produtos=produtos
            )

        # DADOS DO FORNECEDOR
        nome = request.form.get("nome", "").strip()
        cnpj = request.form.get("cnpj", "").strip() or None
        responsavel = request.form.get("responsavel", "").strip()
        telefone = request.form.get("telefone", "").strip()
        email = request.form.get("email", "").strip()
        endereco = request.form.get("endereco", "").strip()
        observacoes = request.form.get("observacoes", "").strip()

        if not nome or len(nome) > 150:
            flash("Informe um nome válido para o fornecedor.", "error")
            return redirect(url_for("cadastrar_fornecedor"))

        if cnpj and len(cnpj) > 18:
            flash("Informe um CNPJ válido.", "error")
            return redirect(url_for("cadastrar_fornecedor"))

        # VERIFICAR CNPJ DUPLICADO
        if cnpj:
            cursor.execute("""
                SELECT id
                FROM fornecedor
                WHERE cnpj = %s AND usuario_id = %s
            """, (cnpj, usuario_id))

            if cursor.fetchone():
                flash("Este CNPJ já está cadastrado.", "error")
                return redirect(url_for("cadastrar_fornecedor"))

        # CADASTRAR FORNECEDOR
        cursor.execute("""
            INSERT INTO fornecedor
            (
                nome, cnpj, responsavel, telefone,
                email, endereco, observacoes, usuario_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            nome, cnpj, responsavel, telefone,
            email, endereco, observacoes, usuario_id
        ))

        fornecedor_id = cursor.lastrowid

        # PRODUTOS SELECIONADOS NO FORMULÁRIO
        produtos_selecionados = request.form.getlist("produtos")

        for produto_id_texto in produtos_selecionados:

            try:
                produto_id = int(produto_id_texto)
                preco = float(request.form.get(
                    f"preco_{produto_id}", ""
                ).replace(",", "."))

                prazo_texto = request.form.get(
                    f"prazo_{produto_id}", ""
                ).strip()

                prazo = int(prazo_texto) if prazo_texto else None

                if preco < 0 or (prazo is not None and prazo < 0):
                    raise ValueError

            except (ValueError, TypeError):
                conexao.rollback()
                flash(
                    "Confira o preço e o prazo dos produtos selecionados.",
                    "error"
                )
                return redirect(url_for("cadastrar_fornecedor"))

            # CONFIRMAR QUE O PRODUTO PERTENCE AO USUÁRIO
            cursor.execute("""
                SELECT id
                FROM produto
                WHERE id = %s AND usuario_id = %s
            """, (produto_id, usuario_id))

            if not cursor.fetchone():
                conexao.rollback()
                flash("Um dos produtos selecionados é inválido.", "error")
                return redirect(url_for("cadastrar_fornecedor"))

            # VINCULAR PRODUTO AO FORNECEDOR
            cursor.execute("""
                INSERT INTO fornecedor_produto
                (
                    fornecedor_id,
                    produto_id,
                    usuario_id,
                    preco,
                    prazo_entrega_dias
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (
                fornecedor_id,
                produto_id,
                usuario_id,
                preco,
                prazo
            ))

        conexao.commit()

        flash("Fornecedor cadastrado com sucesso!", "success")
        return redirect(url_for("fornecedores"))

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO CADASTRAR FORNECEDOR:", erro)
        flash("Erro ao cadastrar fornecedor.", "error")
        return redirect(url_for("cadastrar_fornecedor"))

    finally:
        if cursor:
            cursor.close()
        if conexao:
            conexao.close()


# ==========================================================
# EDITAR FORNECEDOR
# ==========================================================

@app.route("/editar_fornecedor/<int:id>", methods=["GET", "POST"])
def editar_fornecedor(id):

    if not usuario_logado():
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        # BUSCAR FORNECEDOR DO USUÁRIO
        cursor.execute("""
            SELECT *
            FROM fornecedor
            WHERE id = %s AND usuario_id = %s
        """, (id, usuario_id))

        fornecedor = cursor.fetchone()

        if not fornecedor:
            flash("Fornecedor não encontrado.", "error")
            return redirect(url_for("fornecedores"))

        # BUSCAR PRODUTOS DO USUÁRIO
        cursor.execute("""
            SELECT id, nome
            FROM produto
            WHERE usuario_id = %s
            ORDER BY nome ASC
        """, (usuario_id,))

        produtos = cursor.fetchall()

        if request.method == "GET":

            cursor.execute("""
                SELECT produto_id, preco, prazo_entrega_dias
                FROM fornecedor_produto
                WHERE fornecedor_id = %s AND usuario_id = %s
            """, (id, usuario_id))

            vinculos = {
                item["produto_id"]: item
                for item in cursor.fetchall()
            }

            return render_template(
                "editar_fornecedor.html",
                fornecedor=fornecedor,
                produtos=produtos,
                vinculos=vinculos
            )

        # DADOS ATUALIZADOS
        nome = request.form.get("nome", "").strip()
        cnpj = request.form.get("cnpj", "").strip() or None
        responsavel = request.form.get("responsavel", "").strip()
        telefone = request.form.get("telefone", "").strip()
        email = request.form.get("email", "").strip()
        endereco = request.form.get("endereco", "").strip()
        observacoes = request.form.get("observacoes", "").strip()

        if not nome or len(nome) > 150:
            flash("Informe um nome válido para o fornecedor.", "error")
            return redirect(url_for("editar_fornecedor", id=id))

        if cnpj and len(cnpj) > 18:
            flash("Informe um CNPJ válido.", "error")
            return redirect(url_for("editar_fornecedor", id=id))

        # VERIFICAR CNPJ DE OUTRO FORNECEDOR
        if cnpj:
            cursor.execute("""
                SELECT id
                FROM fornecedor
                WHERE cnpj = %s
                  AND usuario_id = %s
                  AND id <> %s
            """, (cnpj, usuario_id, id))

            if cursor.fetchone():
                flash("Este CNPJ já pertence a outro fornecedor.", "error")
                return redirect(url_for("editar_fornecedor", id=id))

        # ATUALIZAR DADOS DO FORNECEDOR
        cursor.execute("""
            UPDATE fornecedor
            SET nome = %s,
                cnpj = %s,
                responsavel = %s,
                telefone = %s,
                email = %s,
                endereco = %s,
                observacoes = %s
            WHERE id = %s AND usuario_id = %s
        """, (
            nome, cnpj, responsavel, telefone,
            email, endereco, observacoes, id, usuario_id
        ))

        # ATUALIZAR VÍNCULOS DOS PRODUTOS
        cursor.execute("""
            DELETE FROM fornecedor_produto
            WHERE fornecedor_id = %s AND usuario_id = %s
        """, (id, usuario_id))

        produtos_selecionados = request.form.getlist("produtos")

        for produto_id_texto in produtos_selecionados:

            try:
                produto_id = int(produto_id_texto)
                preco = float(request.form.get(
                    f"preco_{produto_id}", ""
                ).replace(",", "."))

                prazo_texto = request.form.get(
                    f"prazo_{produto_id}", ""
                ).strip()

                prazo = int(prazo_texto) if prazo_texto else None

                if preco < 0 or (prazo is not None and prazo < 0):
                    raise ValueError

            except (ValueError, TypeError):
                conexao.rollback()
                flash(
                    "Confira o preço e o prazo dos produtos selecionados.",
                    "error"
                )
                return redirect(url_for("editar_fornecedor", id=id))

            cursor.execute("""
                SELECT id
                FROM produto
                WHERE id = %s AND usuario_id = %s
            """, (produto_id, usuario_id))

            if not cursor.fetchone():
                conexao.rollback()
                flash("Um dos produtos selecionados é inválido.", "error")
                return redirect(url_for("editar_fornecedor", id=id))

            cursor.execute("""
                INSERT INTO fornecedor_produto
                (
                    fornecedor_id,
                    produto_id,
                    usuario_id,
                    preco,
                    prazo_entrega_dias
                )
                VALUES (%s, %s, %s, %s, %s)
            """, (id, produto_id, usuario_id, preco, prazo))

        conexao.commit()

        flash("Fornecedor atualizado com sucesso!", "success")
        return redirect(url_for("fornecedores"))

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO EDITAR FORNECEDOR:", erro)
        flash("Erro ao atualizar fornecedor.", "error")
        return redirect(url_for("fornecedores"))

    finally:
        if cursor:
            cursor.close()
        if conexao:
            conexao.close()


@app.route("/excluir_fornecedor/<int:id>", methods=["POST"])
def excluir_fornecedor(id):

    if not usuario_logado():
        return redirect(url_for("login"))

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # Verifica se o fornecedor pertence ao usuário
        cursor.execute("""
            SELECT id
            FROM fornecedor
            WHERE id = %s AND usuario_id = %s
        """, (id, usuario_id))

        fornecedor = cursor.fetchone()

        if not fornecedor:
            flash("Fornecedor não encontrado.", "erro")
            return redirect(url_for("fornecedores"))

        # Verifica se existem pedidos de compra vinculados
        cursor.execute("""
            SELECT COUNT(*) AS total
            FROM pedido_compra
            WHERE fornecedor_id = %s
            AND usuario_id = %s
        """, (id, usuario_id))

        resultado = cursor.fetchone()

        if resultado["total"] > 0:
            flash(
                "Não é possível excluir este fornecedor, "
                "pois existem pedidos de compra vinculados a ele.",
                "erro"
            )
            return redirect(url_for("fornecedores"))

        # Exclui os produtos vinculados ao fornecedor
        cursor.execute("""
            DELETE FROM fornecedor_produto
            WHERE fornecedor_id = %s
            AND usuario_id = %s
        """, (id, usuario_id))

        # Exclui o fornecedor
        cursor.execute("""
            DELETE FROM fornecedor
            WHERE id = %s AND usuario_id = %s
        """, (id, usuario_id))

        conexao.commit()

        flash("Fornecedor excluído com sucesso!", "sucesso")

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO EXCLUIR FORNECEDOR:", erro)
        flash("Não foi possível excluir o fornecedor.", "erro")

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

    return redirect(url_for("fornecedores"))


# ==========================================================
# RELATÓRIOS
# ==========================================================

def consultar_dados_relatorio(filtros):

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        tipo = filtros["tipo"]
        produto_id = filtros["produto_id"]
        categoria_id = filtros["categoria_id"]
        data_inicio = filtros["data_inicio"]
        data_fim = filtros["data_fim"]

        # --------------------------------------------------
        # RELATÓRIO DE ESTOQUE ATUAL
        # --------------------------------------------------

        if tipo == "estoque":

            sql = """
                SELECT
                    p.id,
                    p.nome,
                    p.quantidade,
                    p.preco_unitario,
                    COALESCE(c.nome, 'Sem categoria') AS categoria_nome,
                    (p.quantidade * p.preco_unitario) AS valor_total
                FROM produto p
                LEFT JOIN categoria c
                    ON c.id = p.categoria_id
                WHERE p.usuario_id = %s
            """

            parametros = [usuario_id]

            if produto_id:
                sql += " AND p.id = %s"
                parametros.append(produto_id)

            if categoria_id:
                sql += " AND p.categoria_id = %s"
                parametros.append(categoria_id)

            sql += " ORDER BY p.nome"

            cursor.execute(sql, tuple(parametros))
            return cursor.fetchall()

        # --------------------------------------------------
        # RELATÓRIOS DE ENTRADAS, SAÍDAS E MOVIMENTAÇÕES
        # --------------------------------------------------

        sql = """
            SELECT *
            FROM (
                SELECT
                    e.id,
                    p.id AS produto_id,
                    p.nome AS produto,
                    p.categoria_id,
                    COALESCE(c.nome, 'Sem categoria') AS categoria_nome,
                    e.quantidade,
                    e.data_movimentacao AS data,
                    'Entrada' AS tipo
                FROM entrada_estoque e
                INNER JOIN produto p
                    ON p.id = e.produto_id
                LEFT JOIN categoria c
                    ON c.id = p.categoria_id
                WHERE p.usuario_id = %s

                UNION ALL

                SELECT
                    s.id,
                    p.id AS produto_id,
                    p.nome AS produto,
                    p.categoria_id,
                    COALESCE(c.nome, 'Sem categoria') AS categoria_nome,
                    s.quantidade,
                    s.data_movimentacao AS data,
                    'Saída' AS tipo
                FROM saida_estoque s
                INNER JOIN produto p
                    ON p.id = s.produto_id
                LEFT JOIN categoria c
                    ON c.id = p.categoria_id
                WHERE p.usuario_id = %s
            ) AS movimentacoes
            WHERE 1 = 1
        """

        parametros = [usuario_id, usuario_id]

        if tipo == "entradas":
            sql += " AND tipo = %s"
            parametros.append("Entrada")

        elif tipo == "saidas":
            sql += " AND tipo = %s"
            parametros.append("Saída")

        if produto_id:
            sql += " AND produto_id = %s"
            parametros.append(produto_id)

        if categoria_id:
            sql += " AND categoria_id = %s"
            parametros.append(categoria_id)

        if data_inicio:
            sql += " AND DATE(data) >= %s"
            parametros.append(data_inicio)

        if data_fim:
            sql += " AND DATE(data) <= %s"
            parametros.append(data_fim)

        sql += " ORDER BY data DESC"

        cursor.execute(sql, tuple(parametros))

        return cursor.fetchall()

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# VALIDAR FILTROS DOS RELATÓRIOS
# ==========================================================

def obter_filtros_relatorio():

    tipo = request.args.get("tipo", "estoque")

    tipos_permitidos = [
        "estoque",
        "entradas",
        "saidas",
        "movimentacoes"
    ]

    if tipo not in tipos_permitidos:
        tipo = "estoque"

    produto_texto = request.args.get("produto_id", "").strip()
    categoria_texto = request.args.get("categoria_id", "").strip()

    try:
        produto_id = int(produto_texto) if produto_texto else None
        if produto_id is not None and produto_id <= 0:
            raise ValueError
    except ValueError:
        produto_id = None

    try:
        categoria_id = int(categoria_texto) if categoria_texto else None
        if categoria_id is not None and categoria_id <= 0:
            raise ValueError
    except ValueError:
        categoria_id = None

    data_inicio = request.args.get("data_inicio", "").strip()
    data_fim = request.args.get("data_fim", "").strip()

    # Validar formato das datas
    try:
        if data_inicio:
            datetime.strptime(data_inicio, "%Y-%m-%d")

        if data_fim:
            datetime.strptime(data_fim, "%Y-%m-%d")

        if data_inicio and data_fim and data_inicio > data_fim:
            raise ValueError

    except ValueError:
        data_inicio = ""
        data_fim = ""

    return {
        "tipo": tipo,
        "produto_id": produto_id,
        "categoria_id": categoria_id,
        "data_inicio": data_inicio,
        "data_fim": data_fim
    }


# ==========================================================
# TELA DE RELATÓRIOS
# ==========================================================

@app.route("/relatorios")
def relatorios():

    if not usuario_logado():
        return redirect(url_for("login"))

    conexao = None
    cursor = None

    try:
        filtros = obter_filtros_relatorio()

        dados = consultar_dados_relatorio(filtros)

        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # Buscar produtos do usuário
        cursor.execute("""
            SELECT id, nome
            FROM produto
            WHERE usuario_id = %s
            ORDER BY nome
        """, (usuario_id,))

        produtos = cursor.fetchall()

        # Buscar categorias do usuário
        cursor.execute("""
            SELECT id, nome
            FROM categoria
            WHERE usuario_id = %s
            ORDER BY nome
        """, (usuario_id,))

        categorias = cursor.fetchall()

        # Resumo do relatório
        total_registros = len(dados)

        total_quantidade = sum(
            int(item.get("quantidade") or 0)
            for item in dados
        )

        valor_total = sum(
            float(item.get("valor_total") or 0)
            for item in dados
        ) if filtros["tipo"] == "estoque" else 0

        produtos_estoque_baixo = sum(
            1 for item in dados
            if filtros["tipo"] == "estoque"
            and int(item.get("quantidade") or 0) <= 10
        )

        return render_template(
            "relatorios.html",
            dados=dados,
            produtos=produtos,
            categorias=categorias,
            filtros=filtros,
            total_registros=total_registros,
            total_quantidade=total_quantidade,
            valor_total=valor_total,
            produtos_estoque_baixo=produtos_estoque_baixo
        )

    except Exception as erro:
        print("ERRO AO CARREGAR RELATÓRIOS:", erro)

        flash(
            "Não foi possível carregar os relatórios.",
            "error"
        )

        return redirect(url_for("dashboard"))

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()


# ==========================================================
# GERAR PDF DO RELATÓRIO
# ==========================================================

@app.route("/gerar_relatorio_pdf")
def gerar_relatorio_pdf():

    if not usuario_logado():
        return redirect(url_for("login"))

    try:
        filtros = obter_filtros_relatorio()

        dados = consultar_dados_relatorio(filtros)

        arquivo = BytesIO()

        documento = SimpleDocTemplate(
            arquivo,
            pagesize=landscape(A4),
            rightMargin=1.5 * cm,
            leftMargin=1.5 * cm,
            topMargin=1.5 * cm,
            bottomMargin=1.5 * cm
        )

        estilos = getSampleStyleSheet()

        titulo = ParagraphStyle(
            "TituloRelatorio",
            parent=estilos["Title"],
            textColor=colors.HexColor("#0d4d2c"),
            fontSize=19,
            spaceAfter=8
        )

        texto = ParagraphStyle(
            "TextoRelatorio",
            parent=estilos["Normal"],
            fontSize=9,
            leading=13
        )

        elementos = []

        nomes_relatorios = {
            "estoque": "Estoque Atual",
            "entradas": "Entradas de Estoque",
            "saidas": "Saídas de Estoque",
            "movimentacoes": "Histórico de Movimentações"
        }

        nome_relatorio = nomes_relatorios[filtros["tipo"]]

        elementos.append(
            Paragraph(
                "IC AGRÍCOLA",
                titulo
            )
        )

        elementos.append(
            Paragraph(
                f"Relatório: {escape(nome_relatorio)}",
                estilos["Heading2"]
            )
        )

        elementos.append(
            Paragraph(
                f"Usuário: {escape(str(session.get('usuario', 'Usuário')))}",
                texto
            )
        )

        elementos.append(
            Paragraph(
                "Gerado em: " + datetime.now().strftime("%d/%m/%Y às %H:%M"),
                texto
            )
        )

        elementos.append(Spacer(1, 15))

        # --------------------------------------------------
        # TABELA DO ESTOQUE
        # --------------------------------------------------

        if filtros["tipo"] == "estoque":

            cabecalho = [
                "Produto",
                "Categoria",
                "Quantidade",
                "Preço unitário",
                "Valor total"
            ]

            tabela_dados = [cabecalho]

            total_unidades = 0
            total_valor = 0

            for item in dados:

                quantidade = int(item["quantidade"] or 0)
                preco = float(item["preco_unitario"] or 0)
                valor = float(item["valor_total"] or 0)

                total_unidades += quantidade
                total_valor += valor

                tabela_dados.append([
                    Paragraph(escape(str(item["nome"])), texto),
                    Paragraph(escape(str(item["categoria_nome"])), texto),
                    str(quantidade),
                    f"R$ {preco:,.2f}".replace(",", "X").replace(".", ",").replace("X", "."),
                    f"R$ {valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
                ])

            tabela_dados.append([
                "TOTAL",
                "",
                str(total_unidades),
                "",
                f"R$ {total_valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
            ])

        # --------------------------------------------------
        # TABELA DE MOVIMENTAÇÕES
        # --------------------------------------------------

        else:

            cabecalho = [
                "Produto",
                "Categoria",
                "Tipo",
                "Quantidade",
                "Data"
            ]

            tabela_dados = [cabecalho]

            for item in dados:

                data = item["data"]

                if isinstance(data, datetime):
                    data_formatada = data.strftime("%d/%m/%Y %H:%M")
                else:
                    data_formatada = str(data)

                tabela_dados.append([
                    Paragraph(escape(str(item["produto"])), texto),
                    Paragraph(escape(str(item["categoria_nome"])), texto),
                    str(item["tipo"]),
                    str(item["quantidade"]),
                    data_formatada
                ])

            if not dados:
                tabela_dados.append([
                    "Nenhuma movimentação encontrada.",
                    "",
                    "",
                    "",
                    ""
                ])

        if not dados:
            elementos.append(
                Paragraph(
                    "Nenhum registro encontrado com os filtros selecionados.",
                    texto
                )
            )

        else:
            tabela = Table(
                tabela_dados,
                repeatRows=1,
                hAlign="LEFT"
            )

            tabela.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0d4d2c")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ALIGN", (2, 1), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d5dfd8")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [
                    colors.white,
                    colors.HexColor("#f0f6f2")
                ]),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8)
            ]))

            elementos.append(tabela)

        elementos.append(Spacer(1, 15))

        elementos.append(
            Paragraph(
                f"Total de registros: {len(dados)}",
                texto
            )
        )

        documento.build(elementos)

        arquivo.seek(0)

        return send_file(
            arquivo,
            as_attachment=True,
            download_name="relatorio_ic_agricola.pdf",
            mimetype="application/pdf"
        )

    except Exception as erro:
        print("ERRO AO GERAR PDF:", erro)

        flash(
            "Não foi possível gerar o PDF. Tente novamente.",
            "error"
        )

        return redirect(url_for("relatorios"))

@app.route("/controle_iot")
def controle_iot():

    if not usuario_logado():
        return redirect(url_for("login"))

    usuario_id = session["usuario_id"]

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        # Buscar produtos do usuário
        cursor.execute("""
            SELECT id, nome, quantidade
            FROM produto
            WHERE usuario_id = %s
            ORDER BY nome
        """, (usuario_id,))

        produtos = cursor.fetchall()

        # Verificar se o usuário já possui um dispositivo
        cursor.execute("""
            SELECT id, token
            FROM iot_dispositivo
            WHERE usuario_id = %s
            ORDER BY id
            LIMIT 1
        """, (usuario_id,))

        dispositivo = cursor.fetchone()

        # Criar dispositivo e token se ainda não existir
        if not dispositivo:

            token = secrets.token_urlsafe(32)

            cursor.execute("""
                INSERT INTO iot_dispositivo
                    (usuario_id, token)
                VALUES (%s, %s)
            """, (usuario_id, token))

            conexao.commit()

        else:
            token = dispositivo["token"]

        return render_template(
            "controle_iot.html",
            produtos=produtos,
            token_iot=token
        )

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO NA TELA CONTROLE IOT:", erro)

        return "Erro ao carregar o Controle IoT.", 500

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()



@app.route("/iot/iniciar", methods=["POST"])
def iniciar_iot():

    if not usuario_logado():
        return jsonify({
            "sucesso": False,
            "mensagem": "Sessão expirada. Faça login novamente."
        }), 401

    dados = request.get_json(silent=True) or {}

    produto_id = dados.get("produto")
    operacao = dados.get("tipo")

    if not produto_id or operacao not in ["entrada", "saida"]:
        return jsonify({
            "sucesso": False,
            "mensagem": "Selecione o produto e a movimentação."
        }), 400

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        conexao.start_transaction()
        cursor = conexao.cursor(dictionary=True)

        usuario_id = session["usuario_id"]

        # Verificar se o produto pertence ao usuário
        cursor.execute("""
            SELECT id
            FROM produto
            WHERE id = %s AND usuario_id = %s
        """, (produto_id, usuario_id))

        produto = cursor.fetchone()

        if not produto:
            conexao.rollback()
            return jsonify({
                "sucesso": False,
                "mensagem": "Produto inválido."
            }), 400

        # Desativar todos os dispositivos anteriores
        cursor.execute("""
            UPDATE iot_dispositivo
            SET ativo = 0
            WHERE ativo = 1
        """)

        # Ativar somente o dispositivo do usuário atual
        cursor.execute("""
            UPDATE iot_dispositivo
            SET produto_id = %s,
                operacao = %s,
                ativo = 1
            WHERE usuario_id = %s
        """, (
            produto_id,
            operacao,
            usuario_id
        ))

        if cursor.rowcount == 0:
            conexao.rollback()
            return jsonify({
                "sucesso": False,
                "mensagem": "Dispositivo IoT não encontrado."
            }), 400

        conexao.commit()

        return jsonify({
            "sucesso": True,
            "mensagem": "Monitoramento iniciado!"
        })

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO INICIAR IOT:", erro)

        return jsonify({
            "sucesso": False,
            "mensagem": "Não foi possível iniciar o monitoramento."
        }), 500

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()



@app.route("/iot/parar", methods=["POST"])
def parar_iot():

    if not usuario_logado():
        return jsonify({
            "sucesso": False,
            "mensagem": "Sessão expirada."
        }), 401

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor()

        cursor.execute("""
            UPDATE iot_dispositivo
            SET ativo = 0
            WHERE usuario_id = %s
        """, (session["usuario_id"],))

        conexao.commit()

        return jsonify({
            "sucesso": True,
            "mensagem": "Monitoramento parado."
        })

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO PARAR IOT:", erro)

        return jsonify({
            "sucesso": False,
            "mensagem": "Não foi possível parar o monitoramento."
        }), 500

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()

@app.route("/api/iot/configuracao", methods=["GET"])
def configuracao_iot():

    token = request.headers.get("X-IOT-Token")

    if not token:
        return jsonify({"erro": "Token não informado."}), 401

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                ativo,
                produto_id,
                operacao
            FROM iot_dispositivo
            WHERE token = %s
        """, (token,))

        dispositivo = cursor.fetchone()

        if not dispositivo:
            return jsonify({"erro": "Dispositivo não autorizado."}), 401

        return jsonify({
            "ativo": bool(dispositivo["ativo"]),
            "produto": dispositivo["produto_id"],
            "operacao": dispositivo["operacao"]
        })

    except Exception as erro:
        print("ERRO NA CONFIGURAÇÃO IOT:", erro)
        return jsonify({"erro": "Erro interno."}), 500

    finally:
        if cursor:
            cursor.close()
        if conexao:
            conexao.close()


@app.route("/api/iot/evento", methods=["POST"])
def receber_evento_iot():

    token = request.headers.get("X-IOT-Token")
    dados = request.get_json(silent=True) or {}

    evento_id = str(dados.get("evento_id", "")).strip()

    if not token or not evento_id or len(evento_id) > 80:
        return jsonify({
            "sucesso": False,
            "mensagem": "Dados inválidos."
        }), 400

    conexao = None
    cursor = None

    try:
        conexao = conectar()
        cursor = conexao.cursor(dictionary=True)

        # Identificar dispositivo e configuração ativa
        cursor.execute("""
            SELECT
                id,
                usuario_id,
                produto_id,
                operacao,
                ativo
            FROM iot_dispositivo
            WHERE token = %s
        """, (token,))

        dispositivo = cursor.fetchone()

        if not dispositivo:
            return jsonify({
                "sucesso": False,
                "mensagem": "Dispositivo não autorizado."
            }), 401

        if not dispositivo["ativo"] or not dispositivo["produto_id"]:
            return jsonify({
                "sucesso": False,
                "mensagem": "Monitoramento não está ativo."
            }), 409

        # Registrar identificador único da detecção
        cursor.execute("""
            INSERT IGNORE INTO iot_evento
                (dispositivo_id, evento_id)
            VALUES (%s, %s)
        """, (
            dispositivo["id"],
            evento_id
        ))

        # Se já existe, não registrar novamente
        if cursor.rowcount == 0:
            conexao.commit()

            return jsonify({
                "sucesso": True,
                "duplicado": True,
                "mensagem": "Detecção já recebida."
            })

        # Bloquear produto durante a atualização
        cursor.execute("""
            SELECT id, quantidade
            FROM produto
            WHERE id = %s
              AND usuario_id = %s
            FOR UPDATE
        """, (
            dispositivo["produto_id"],
            dispositivo["usuario_id"]
        ))

        produto = cursor.fetchone()

        if not produto:
            conexao.rollback()
            return jsonify({
                "sucesso": False,
                "mensagem": "Produto não encontrado."
            }), 404

        # Registrar entrada ou saída
        if dispositivo["operacao"] == "entrada":

            cursor.execute("""
                INSERT INTO entrada_estoque
                    (produto_id, quantidade)
                VALUES (%s, 1)
            """, (produto["id"],))

            cursor.execute("""
                UPDATE produto
                SET quantidade = quantidade + 1
                WHERE id = %s
                  AND usuario_id = %s
            """, (
                produto["id"],
                dispositivo["usuario_id"]
            ))

        elif dispositivo["operacao"] == "saida":

            if produto["quantidade"] < 1:
                conexao.rollback()

                return jsonify({
                    "sucesso": False,
                    "mensagem": "Estoque insuficiente."
                }), 409

            cursor.execute("""
                INSERT INTO saida_estoque
                    (produto_id, quantidade)
                VALUES (%s, 1)
            """, (produto["id"],))

            cursor.execute("""
                UPDATE produto
                SET quantidade = quantidade - 1
                WHERE id = %s
                  AND usuario_id = %s
            """, (
                produto["id"],
                dispositivo["usuario_id"]
            ))

        else:
            conexao.rollback()

            return jsonify({
                "sucesso": False,
                "mensagem": "Operação inválida."
            }), 400

        conexao.commit()

        return jsonify({
            "sucesso": True,
            "duplicado": False,
            "mensagem": "Movimentação registrada!",
            "quantidade": 1
        })

    except Exception as erro:
        if conexao:
            conexao.rollback()

        print("ERRO AO RECEBER EVENTO IOT:", erro)

        return jsonify({
            "sucesso": False,
            "mensagem": "Erro ao registrar a detecção."
        }), 500

    finally:
        if cursor:
            cursor.close()

        if conexao:
            conexao.close()



def processar_deteccao_iot(evento_id):
    conexao = None
    cursor = None

    try:
        conexao = conectar()
        conexao.start_transaction()
        cursor = conexao.cursor(dictionary=True)

        # Busca o dispositivo que está ativo
        cursor.execute("""
            SELECT id, usuario_id, produto_id, operacao
            FROM iot_dispositivo
            WHERE ativo = 1
              AND produto_id IS NOT NULL
              AND operacao IS NOT NULL
            LIMIT 1
            FOR UPDATE
        """)

        dispositivo = cursor.fetchone()

        if not dispositivo:
            conexao.rollback()
            return

        dispositivo_id = dispositivo["id"]
        usuario_id = dispositivo["usuario_id"]
        produto_id = dispositivo["produto_id"]
        operacao = dispositivo["operacao"]

        # Impede que a mesma detecção seja registrada duas vezes
        cursor.execute("""
            INSERT IGNORE INTO iot_evento
            (dispositivo_id, evento_id)
            VALUES (%s, %s)
        """, (dispositivo_id, evento_id))

        if cursor.rowcount != 1:
            conexao.rollback()
            return

        # Confere se o produto pertence ao usuário
        cursor.execute("""
            SELECT quantidade
            FROM produto
            WHERE id = %s AND usuario_id = %s
            FOR UPDATE
        """, (produto_id, usuario_id))

        produto = cursor.fetchone()

        if not produto:
            conexao.rollback()
            return

        # REGISTRA ENTRADA
        if operacao == "entrada":

            cursor.execute("""
                INSERT INTO entrada_estoque
                (produto_id, quantidade)
                VALUES (%s, 1)
            """, (produto_id,))

            cursor.execute("""
                UPDATE produto
                SET quantidade = quantidade + 1
                WHERE id = %s AND usuario_id = %s
            """, (produto_id, usuario_id))

        # REGISTRA SAÍDA
        elif operacao == "saida":

            if produto["quantidade"] <= 0:
                conexao.rollback()
                print("Estoque insuficiente para registrar a saída.")
                return

            cursor.execute("""
                INSERT INTO saida_estoque
                (produto_id, quantidade)
                VALUES (%s, 1)
            """, (produto_id,))

            cursor.execute("""
                UPDATE produto
                SET quantidade = quantidade - 1
                WHERE id = %s AND usuario_id = %s
            """, (produto_id, usuario_id))

        conexao.commit()
        print(f"Movimentação IoT registrada: {operacao} | Evento: {evento_id}")

    except Exception as erro:
        if conexao:
            conexao.rollback()
        print("Erro ao processar detecção IoT:", erro)

    finally:
        if cursor:
            cursor.close()
        if conexao:
            conexao.close()


def ler_serial_esp32():

    while True:
        dispositivo_serial = None

        try:
            print("Conectando ao ESP32 pela COM4...")

            dispositivo_serial = serial.Serial(
                "COM4",
                115200,
                timeout=1
            )

            print("ESP32 conectado pela USB!")

            while True:
                linha = dispositivo_serial.readline().decode(
                    "utf-8",
                    errors="ignore"
                ).strip()

                # Mostrar tudo que chegar pela USB
                if linha:
                    print("DADO RECEBIDO DA USB:", repr(linha))

                if not linha.startswith("DETECCAO:"):
                    continue

                evento_id = linha.replace("DETECCAO:", "", 1)

                print("Detecção recebida:", evento_id)

                processar_deteccao_iot(evento_id)

        except Exception as erro:
            print("Erro na comunicação com ESP32:", erro)
            time.sleep(3)

        finally:
            if dispositivo_serial and dispositivo_serial.is_open:
                dispositivo_serial.close()


# ==========================================================
# EXECUTAR SISTEMA
# ==========================================================
if __name__ == "__main__":

    threading.Thread(
        target=ler_serial_esp32,
        daemon=True
    ).start()

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=True,
        use_reloader=False
    )