import { useEffect, useState } from 'react';

const ALLOWED_ADMIN_EMAIL = 'lusilva.lia@gmail.com';

const ERROS_OAUTH = {
  unauthorized: {
    titulo: 'Acesso negado',
    descricao:
      'Esta conta Google não possui autorização para acessar o painel administrativo do Midiri SMP.',
  },
  not_configured: {
    titulo: 'Google OAuth não configurado',
    descricao:
      'Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nas variáveis de ambiente (.env ou Render) para habilitar o login.',
  },
  cancelled: {
    titulo: 'Login cancelado',
    descricao: 'A autenticação com o Google foi cancelada antes de ser concluída.',
  },
  invalid_state: {
    titulo: 'Sessão de login expirada',
    descricao: 'O pedido de autenticação expirou ou ficou inválido. Tente entrar novamente.',
  },
  oauth_failed: {
    titulo: 'Falha na autenticação',
    descricao: 'Não foi possível validar o login junto ao Google. Tente novamente em instantes.',
  },
};

function IconeGoogle() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.5 7.4l3.2 2.4C7.6 7.5 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.6c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.5-1.9.9-3.4.9-3.9 0-5.2-2.6-5.5-3.9l-3.2 2.5C4.9 19.5 8.2 21.6 12 21.6z"
      />
      <path
        fill="#4285F4"
        d="M21.2 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.5c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.8-1.6 2.9-4.1 2.9-7.9z"
      />
    </svg>
  );
}

function IconeEscudo() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function IconeBot() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="8" width="18" height="12" rx="3" />
      <path d="M12 2v6" />
      <circle cx="12" cy="2" r="1" />
      <circle cx="9" cy="14" r="1.2" fill="currentColor" />
      <circle cx="15" cy="14" r="1.2" fill="currentColor" />
    </svg>
  );
}

function formatarDataHora(iso) {
  if (!iso) return 'Ainda não sincronizado';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return 'Ainda não sincronizado';
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatarUptime(segundos) {
  const total = Math.max(0, Number(segundos) || 0);
  const dias = Math.floor(total / 86400);
  const horas = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (dias > 0) return `${dias}d ${horas}h ${mins}m`;
  if (horas > 0) return `${horas}h ${mins}m`;
  return `${mins} min`;
}

export default function AdminPanel({
  auth,
  erroOAuth,
  onVoltarSite,
  onLogout,
  onIniciarLogin,
  onLimparErro,
}) {
  const [overview, setOverview] = useState(null);
  const [carregandoOverview, setCarregandoOverview] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [avatarFalhou, setAvatarFalhou] = useState(false);

  const temPermissaoAdmin = Boolean(
    auth.authenticated &&
      auth.isAdmin &&
      typeof auth.user?.email === 'string' &&
      auth.user.email.trim().toLowerCase() === ALLOWED_ADMIN_EMAIL
  );

  useEffect(() => {
    if (!temPermissaoAdmin) {
      return undefined;
    }

    let cancelado = false;

    const carregarOverview = async () => {
      setCarregandoOverview(true);
      try {
        const res = await fetch('/api/admin/overview', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) {
          if (!cancelado) setOverview(null);
          return;
        }
        const data = await res.json();
        if (!cancelado && data?.ok) {
          setOverview(data);
        }
      } catch {
        if (!cancelado) setOverview(null);
      } finally {
        if (!cancelado) setCarregandoOverview(false);
      }
    };

    carregarOverview();
    return () => {
      cancelado = true;
    };
  }, [temPermissaoAdmin]);

  const handleSair = async () => {
    setSaindo(true);
    try {
      await onLogout();
    } finally {
      setSaindo(false);
    }
  };

  if (auth.loading) {
    return (
      <section className="admin-shell" aria-label="Verificando acesso administrativo">
        <div className="admin-gate-card">
          <span className="pill-roxo">Área Administrativa</span>
          <h1>Verificando sessão...</h1>
          <p className="admin-subtexto">
            Confirmando suas credenciais administrativas com segurança.
          </p>
        </div>
      </section>
    );
  }

  if (!temPermissaoAdmin) {
    const infoErro = erroOAuth ? ERROS_OAUTH[erroOAuth] || ERROS_OAUTH.oauth_failed : null;

    return (
      <section className="admin-shell" aria-label="Login administrativo">
        <div className="admin-gate-card">
          <div className="admin-gate-icone">
            <IconeEscudo />
          </div>
          <span className="pill-roxo">Acesso Restrito</span>
          <h1>Painel Administrativo</h1>
          <p className="admin-subtexto">
            Esta área é exclusiva para a administração do Midiri SMP. Faça login com a conta Google
            autorizada para continuar.
          </p>

          {infoErro && (
            <div className="admin-alerta-erro" role="alert">
              <strong>{infoErro.titulo}</strong>
              <p>{infoErro.descricao}</p>
            </div>
          )}

          <div className="admin-gate-acoes">
            <button
              type="button"
              className="btn-google-oauth"
              onClick={() => {
                onLimparErro?.();
                onIniciarLogin();
              }}
            >
              <IconeGoogle />
              <span>Entrar com Google</span>
            </button>

            <button type="button" className="btn-admin-secundario" onClick={onVoltarSite}>
              Voltar ao site
            </button>
          </div>
        </div>
      </section>
    );
  }

  const adminUser = overview?.admin || auth.user;
  const primeiroNome = (adminUser?.name || 'Admin').split(' ')[0];
  const iniciais = (adminUser?.name || 'A')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0].toUpperCase())
    .join('');

  const statusMc = overview?.minecraft;
  const statusBot = overview?.bot;
  const statusSite = overview?.site;

  return (
    <section className="admin-shell" aria-label="Recepção do painel administrativo">
      <div className="admin-recepcao-topo">
        <div className="admin-identidade">
          {adminUser?.picture && !avatarFalhou ? (
            <img
              src={adminUser.picture}
              alt={adminUser.name || 'Administrador'}
              className="admin-avatar"
              referrerPolicy="no-referrer"
              onError={() => setAvatarFalhou(true)}
            />
          ) : (
            <div className="admin-avatar admin-avatar-fallback" aria-hidden="true">
              {iniciais}
            </div>
          )}

          <div className="admin-identidade-texto">
            <div className="admin-badges-linha">
              <span className="pill-roxo">Administrador</span>
              <span className="pill-admin-verificado">Google OAuth verificado</span>
            </div>
            <h1>Olá, {primeiroNome}!</h1>
            <p className="admin-email-texto">{adminUser?.email}</p>
          </div>
        </div>

        <div className="admin-topo-acoes">
          <button type="button" className="btn-admin-secundario" onClick={onVoltarSite}>
            Voltar ao site
          </button>
          <button
            type="button"
            className="btn-admin-sair"
            onClick={handleSair}
            disabled={saindo}
          >
            {saindo ? 'Saindo...' : 'Sair'}
          </button>
        </div>
      </div>

      <div className="admin-banner-recepcao">
        <div className="admin-banner-icone">
          <IconeBot />
        </div>
        <div className="admin-banner-conteudo">
          <span className="pill-meta">Próxima etapa</span>
          <h2>Central do MidiriBOT pronta para integração</h2>
          <p>
            Bem-vinda à tela de recepção administrativa do Midiri SMP. Este painel foi preparado
            para receber a futura integração direta com o bot do Discord — permitindo ativar ou
            desativar módulos (como sistema de pontos, boas-vindas e quiz) e gerenciar
            configurações com segurança diretamente pelo site.
          </p>
        </div>
      </div>

      <div className="admin-cards-grid">
        <article className="admin-info-card">
          <div className="admin-card-cabecalho">
            <h3>Integração com o Bot</h3>
            <span className="pill-roxo">Em breve</span>
          </div>
          <p className="admin-card-desc">
            Controle de módulos, canais e preferências em tempo real sincronizados entre o site e
            os comandos do Discord.
          </p>
          <div className="admin-card-rodape">
            <span>Sincronização de stats:</span>
            <strong>
              {carregandoOverview
                ? 'Carregando...'
                : statusBot?.statsSynced
                  ? formatarDataHora(statusBot.lastStatsSyncAt)
                  : statusSite?.botSyncConfigured
                    ? 'Aguardando envio do bot'
                    : 'BOT_SYNC_SECRET pendente'}
            </strong>
          </div>
        </article>

        <article className="admin-info-card">
          <div className="admin-card-cabecalho">
            <h3>Servidor Minecraft</h3>
            <span
              className={`badge-servidor ${
                statusMc?.online ? 'srv-online' : 'srv-offline'
              }`}
            >
              <span
                className={`led-status ${statusMc?.online ? 'srv-online' : 'srv-offline'}`}
                aria-hidden="true"
              />
              {carregandoOverview
                ? 'Verificando...'
                : statusMc?.online
                  ? 'Online'
                  : 'Offline'}
            </span>
          </div>
          <p className="admin-card-desc">
            Estado atual monitorado pelo backend do site para exibição pública na página inicial.
          </p>
          <div className="admin-card-rodape">
            <span>Jogadores conectados:</span>
            <strong>
              {carregandoOverview
                ? '--'
                : `${statusMc?.playersOnline ?? 0}/${statusMc?.playersMax || '--'}`}
            </strong>
          </div>
        </article>

        <article className="admin-info-card">
          <div className="admin-card-cabecalho">
            <h3>Segurança da Sessão</h3>
            <span className="pill-admin-verificado">Ativa</span>
          </div>
          <p className="admin-card-desc">
            Sessão assinada em cookie HttpOnly com verificação estrita de conta administrativa no
            servidor em todas as rotas protegidas.
          </p>
          <div className="admin-card-rodape">
            <span>Uptime do site:</span>
            <strong>
              {carregandoOverview ? '--' : formatarUptime(statusSite?.uptimeSec)}
            </strong>
          </div>
        </article>
      </div>
    </section>
  );
}
