import { useEffect, useMemo, useRef, useState } from 'react';
import BotTextsManager from './BotTextsManager.jsx';
import ChatPointsManager from './ChatPointsManager.jsx';
import ChannelSearchSelect from './ChannelSearchSelect.jsx';
import DiscordFormattingHints, { renderDiscordPreviewText } from './DiscordFormattingHints.jsx';
import EmbedBuilder from './EmbedBuilder.jsx';
import PlaytimePayrollPanel from './PlaytimePayrollPanel.jsx';
import QuizManager from './QuizManager.jsx';
import ScheduledMessagesManager from './ScheduledMessagesManager.jsx';
import TicketsManager from './TicketsManager.jsx';

const WELCOME_PREVIEW_IMAGE_URL = 'https://i.imgur.com/nGzBCtQ.png';

const ERROS_OAUTH = {
  unauthorized: {
    titulo: 'Acesso negado',
    descricao:
      'Esta conta Google não possui autorização para acessar o painel administrativo do Midiri SMP.',
  },
  not_configured: {
    titulo: 'Login indisponível',
    descricao:
      'Não foi possível iniciar o login administrativo no momento. Tente novamente mais tarde.',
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

function formatarDataHoraCurta(iso) {
  if (!iso) return 'Nunca';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Nunca';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatarOrigemAlteracao(updatedBy) {
  if (!updatedBy || updatedBy === 'default' || updatedBy === 'bot-default') return 'Padrão';
  if (updatedBy.startsWith('site:')) return 'Site';
  if (updatedBy.startsWith('discord:')) return 'Discord';
  return updatedBy;
}

function formatarTempoRestante(item, nowMs = 0) {
  if (item?.permanent) return 'Permanente';
  let secs = null;
  if (item?.expiresAt && nowMs > 0) {
    const diffMs = Date.parse(item.expiresAt) - nowMs;
    if (Number.isFinite(diffMs)) {
      secs = Math.max(0, Math.floor(diffMs / 1000));
    }
  }
  if (secs === null && Number.isFinite(Number(item?.remainingSeconds))) {
    secs = Math.max(0, Math.floor(Number(item.remainingSeconds)));
  }
  if (secs === null) return 'Temporário';
  if (secs <= 0) return 'Expirando...';
  const dias = Math.floor(secs / 86400);
  const horas = Math.floor((secs % 86400) / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (dias > 0) return horas > 0 ? `Restam ${dias}d ${horas}h` : `Restam ${dias}d`;
  if (horas > 0) return mins > 0 ? `Restam ${horas}h ${mins}m` : `Restam ${horas}h`;
  if (mins > 0) return `Restam ${mins} min`;
  return `Restam ${secs}s`;
}

function formatarAcaoPunicao(action) {
  if (action === 'ban') return 'Banimento';
  if (action === 'mute') return 'Mute';
  if (action === 'kick') return 'Expulsão';
  return 'Punição';
}

function iniciaisDoNome(nome) {
  return (
    String(nome || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || '?'
  );
}

function extrairDraftValores(schema, fields) {
  const draft = {};
  for (const item of schema) {
    if (item.category === 'modules') continue;
    const val = fields?.[item.key]?.value ?? item.defaultValue;
    draft[item.key] = val === null || val === undefined ? '' : String(val);
  }
  return draft;
}

export default function AdminPanel({
  auth,
  erroOAuth,
  onVoltarSite,
  onIniciarLogin,
  onLimparErro,
}) {
  const [overview, setOverview] = useState(null);
  const [carregandoOverview, setCarregandoOverview] = useState(false);
  const [avatarFalhouUrl, setAvatarFalhouUrl] = useState(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const fieldsRef = useRef({});
  const schemaRef = useRef([]);

  const [schema, setSchema] = useState([]);
  const [fields, setFields] = useState({});
  const [botStatus, setBotStatus] = useState(null);
  const [channels, setChannels] = useState([]);
  const [threads, setThreads] = useState([]);
  const [categories, setCategories] = useState([]);
  const [roles, setRoles] = useState([]);
  const [embeds, setEmbeds] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [scheduledMessages, setScheduledMessages] = useState([]);
  const [quizQuestions, setQuizQuestions] = useState([]);
  const [ticketsData, setTicketsData] = useState({
    updatedAt: null,
    panel: null,
    open: [],
    closed: [],
    deleted: [],
  });
  const [botTexts, setBotTexts] = useState({
    catalogVersion: null,
    items: [],
    overrides: {},
  });
  const [playtimePayroll, setPlaytimePayroll] = useState(null);
  const [pointsAdmin, setPointsAdmin] = useState(null);
  const [abaAdminAtiva, setAbaAdminAtiva] = useState('modulos'); // 'modulos' | 'parametros' | 'embeds' | 'quiz' | 'tickets' | 'textos' | 'punicoes'
  const [enviandoTesteBoasVindas, setEnviandoTesteBoasVindas] = useState(false);
  const [punishments, setPunishments] = useState({
    updatedAt: null,
    active: [],
    history: [],
    partialBanList: false,
  });
  const [abaPunicoes, setAbaPunicoes] = useState('ativas'); // 'ativas' | 'historico'
  const [filtroTipoAtivo, setFiltroTipoAtivo] = useState('todos'); // 'todos' | 'ban' | 'mute'
  const [buscaPunicoes, setBuscaPunicoes] = useState('');
  const [draft, setDraft] = useState({});
  const [carregandoConfig, setCarregandoConfig] = useState(false);
  const [salvandoChaves, setSalvandoChaves] = useState({});
  const [salvandoForm, setSalvandoForm] = useState(false);
  const [avisoBot, setAvisoBot] = useState(null); // { tipo: 'ok' | 'erro', texto: string }

  const temPermissaoAdmin = Boolean(
    auth.authenticated &&
      auth.isAdmin &&
      typeof auth.user?.email === 'string' &&
      auth.user.email.trim().includes('@')
  );

  useEffect(() => {
    fieldsRef.current = fields;
  }, [fields]);

  useEffect(() => {
    schemaRef.current = schema;
  }, [schema]);

  useEffect(() => {
    if (abaAdminAtiva !== 'punicoes' || abaPunicoes !== 'ativas') {
      return undefined;
    }
    setAgoraMs(Date.now());
    const timer = setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [abaAdminAtiva, abaPunicoes]);

  useEffect(() => {
    if (!temPermissaoAdmin) {
      return undefined;
    }

    let cancelado = false;
    let eventSource = null;

    const carregarDados = async () => {
      setCarregandoOverview(true);
      setCarregandoConfig(true);
      try {
        const [ovRes, cfgRes] = await Promise.all([
          fetch('/api/admin/overview', { credentials: 'same-origin', cache: 'no-store' }),
          fetch('/api/admin/bot/config', { credentials: 'same-origin', cache: 'no-store' }),
        ]);

        if (!cancelado && ovRes.ok) {
          const ovData = await ovRes.json();
          if (ovData?.ok) setOverview(ovData);
        }

        if (!cancelado && cfgRes.ok) {
          const cfgData = await cfgRes.json();
          if (cfgData?.ok) {
            const nextSchema = Array.isArray(cfgData.schema) ? cfgData.schema : [];
            const nextFields = cfgData.fields || {};
            const prevServerFields = fieldsRef.current;
            const prevServerSchema = schemaRef.current;
            schemaRef.current = nextSchema;
            fieldsRef.current = nextFields;
            setSchema(nextSchema);
            setFields(nextFields);
            setBotStatus(cfgData.botStatus || null);
            setChannels(Array.isArray(cfgData.channels) ? cfgData.channels : []);
            setThreads(Array.isArray(cfgData.threads) ? cfgData.threads : []);
            setCategories(Array.isArray(cfgData.categories) ? cfgData.categories : []);
            setRoles(Array.isArray(cfgData.roles) ? cfgData.roles : []);
            if (Array.isArray(cfgData.embeds)) {
              setEmbeds(cfgData.embeds);
            }
            if (Array.isArray(cfgData.webhooks)) {
              setWebhooks(cfgData.webhooks);
            }
            if (Array.isArray(cfgData.scheduledMessages)) {
              setScheduledMessages(cfgData.scheduledMessages);
            }
            if (Array.isArray(cfgData.quizQuestions)) {
              setQuizQuestions(cfgData.quizQuestions);
            }
            if (cfgData.tickets && typeof cfgData.tickets === 'object') {
              setTicketsData(cfgData.tickets);
            }
            if (cfgData.botTexts && typeof cfgData.botTexts === 'object') {
              setBotTexts(cfgData.botTexts);
            }
            if (cfgData.playtimePayroll && typeof cfgData.playtimePayroll === 'object') {
              setPlaytimePayroll(cfgData.playtimePayroll);
            }
            if (cfgData.pointsAdmin && typeof cfgData.pointsAdmin === 'object') {
              setPointsAdmin(cfgData.pointsAdmin);
            }
            if (cfgData.punishments && typeof cfgData.punishments === 'object') {
              setPunishments(cfgData.punishments);
            }
            setDraft((prevDraft) => {
              const nextDraft = extrairDraftValores(nextSchema, nextFields);
              for (const item of nextSchema) {
                if (item.category === 'modules') continue;
                const key = item.key;
                if (!Object.prototype.hasOwnProperty.call(prevDraft, key)) continue;
                const prevItem = prevServerSchema.find((s) => s.key === key) || item;
                const prevRaw = prevServerFields?.[key]?.value ?? prevItem?.defaultValue;
                const prevStr = prevRaw === null || prevRaw === undefined ? '' : String(prevRaw);
                if (String(prevDraft[key] ?? '').trim() !== prevStr.trim()) {
                  nextDraft[key] = prevDraft[key];
                }
              }
              return nextDraft;
            });
          }
        }
      } catch {
        // Mantém fallback gracioso
      } finally {
        if (!cancelado) {
          setCarregandoOverview(false);
          setCarregandoConfig(false);
        }
      }
    };

    carregarDados();

    try {
      let sseErroCount = 0;
      let verificandoSessao = false;
      eventSource = new EventSource('/api/admin/bot/stream');

      eventSource.onopen = () => {
        sseErroCount = 0;
      };

      eventSource.onmessage = (event) => {
        if (cancelado) return;
        sseErroCount = 0;
        try {
          const payload = JSON.parse(event.data);
          const nextSchema = Array.isArray(payload.schema) ? payload.schema : schemaRef.current;
          if (Array.isArray(payload.schema)) {
            schemaRef.current = payload.schema;
            setSchema(payload.schema);
          }
          if (payload.botStatus) {
            setBotStatus(payload.botStatus);
          }
          if (Array.isArray(payload.channels)) {
            setChannels(payload.channels);
          }
          if (Array.isArray(payload.threads)) {
            setThreads(payload.threads);
          }
          if (Array.isArray(payload.categories)) {
            setCategories(payload.categories);
          }
          if (Array.isArray(payload.roles)) {
            setRoles(payload.roles);
          }
          if (Array.isArray(payload.embeds)) {
            setEmbeds(payload.embeds);
          }
          if (Array.isArray(payload.webhooks)) {
            setWebhooks(payload.webhooks);
          }
          if (Array.isArray(payload.scheduledMessages)) {
            setScheduledMessages(payload.scheduledMessages);
          }
          if (Array.isArray(payload.quizQuestions)) {
            setQuizQuestions(payload.quizQuestions);
          }
          if (payload.tickets && typeof payload.tickets === 'object') {
            setTicketsData(payload.tickets);
          }
          if (payload.botTexts && typeof payload.botTexts === 'object') {
            setBotTexts(payload.botTexts);
          }
          if (payload.playtimePayroll && typeof payload.playtimePayroll === 'object') {
            setPlaytimePayroll(payload.playtimePayroll);
          }
          if (payload.pointsAdmin && typeof payload.pointsAdmin === 'object') {
            setPointsAdmin(payload.pointsAdmin);
          }
          if (payload.punishments && typeof payload.punishments === 'object') {
            setPunishments(payload.punishments);
          }
          if (payload.fields && typeof payload.fields === 'object') {
            const prevServerFields = fieldsRef.current;
            fieldsRef.current = payload.fields;
            setFields(payload.fields);
            if (payload.type === 'init' || (Array.isArray(payload.changedKeys) && payload.changedKeys.length > 0)) {
              setDraft((prevDraft) => {
                const updated = { ...prevDraft };
                const keysToSync =
                  payload.type === 'init'
                    ? Object.keys(payload.fields)
                    : payload.changedKeys;
                for (const key of keysToSync) {
                  if (key.startsWith('modules.')) continue;
                  const val = payload.fields[key]?.value;
                  const nextStr = val === null || val === undefined ? '' : String(val);
                  if (payload.type === 'init' && Object.prototype.hasOwnProperty.call(prevDraft, key)) {
                    const itemDef = nextSchema.find((it) => it.key === key);
                    const prevRaw = prevServerFields?.[key]?.value ?? itemDef?.defaultValue;
                    const prevStr = prevRaw === null || prevRaw === undefined ? '' : String(prevRaw);
                    if (String(prevDraft[key] ?? '').trim() !== prevStr.trim()) {
                      continue;
                    }
                  }
                  updated[key] = nextStr;
                }
                return updated;
              });
            }
          }
        } catch {
          // Ignora pacotes SSE malformados
        }
      };

      eventSource.onerror = async () => {
        if (cancelado || !eventSource) return;
        sseErroCount += 1;

        if (!verificandoSessao) {
          verificandoSessao = true;
          try {
            const authRes = await fetch('/api/auth/me', {
              credentials: 'same-origin',
              cache: 'no-store',
            });
            if (!cancelado && (authRes.status === 401 || authRes.status === 403)) {
              eventSource.close();
              setAvisoBot({
                tipo: 'erro',
                texto: 'Sessão de administrador expirada. Recarregue a página ou faça login novamente.',
              });
              return;
            }
            if (!cancelado && authRes.ok) {
              const authData = await authRes.json().catch(() => null);
              if (authData && (!authData.authenticated || !authData.isAdmin)) {
                eventSource.close();
                setAvisoBot({
                  tipo: 'erro',
                  texto: 'Sessão de administrador expirada. Recarregue a página ou faça login novamente.',
                });
                return;
              }
            }
          } catch {
            // Rede temporariamente indisponível
          } finally {
            verificandoSessao = false;
          }
        }

        if (!cancelado && sseErroCount >= 5) {
          eventSource.close();
          setAvisoBot({
            tipo: 'erro',
            texto: 'Conexão em tempo real do painel interrompida após várias falhas. Recarregue a página para reconectar.',
          });
        }
      };
    } catch {
      // Fallback já carregado via REST
    }

    return () => {
      cancelado = true;
      if (eventSource) eventSource.close();
    };
  }, [temPermissaoAdmin]);

  const modulosSchema = useMemo(
    () =>
      schema
        .filter((item) => item.category === 'modules')
        .sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'pt-BR')),
    [schema]
  );
  const canaisSchema = useMemo(
    () => schema.filter((item) => item.category === 'channels'),
    [schema]
  );
  const pontosSchema = useMemo(
    () => schema.filter((item) => item.category === 'points'),
    [schema]
  );
  const geralSchema = useMemo(
    () => schema.filter((item) => item.category === 'general'),
    [schema]
  );
  const welcomeTextItem = useMemo(
    () => schema.find((item) => item.key === 'settings.welcomeMessage') || null,
    [schema]
  );

  const punicoesAtivas = useMemo(
    () => (Array.isArray(punishments?.active) ? punishments.active : []),
    [punishments]
  );
  const historicoPunicoes = useMemo(
    () => (Array.isArray(punishments?.history) ? punishments.history : []),
    [punishments]
  );

  const totalBanidosAtivos = useMemo(
    () => punicoesAtivas.filter((p) => p.kind === 'ban').length,
    [punicoesAtivas]
  );
  const totalMutadosAtivos = useMemo(
    () => punicoesAtivas.filter((p) => p.kind === 'mute').length,
    [punicoesAtivas]
  );

  const punicoesAtivasFiltradas = useMemo(() => {
    const q = buscaPunicoes.trim().toLowerCase();
    return punicoesAtivas.filter((item) => {
      if (filtroTipoAtivo !== 'todos' && item.kind !== filtroTipoAtivo) return false;
      if (!q) return true;
      return (
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.username || '').toLowerCase().includes(q) ||
        String(item.userId || '').includes(q) ||
        String(item.reason || '').toLowerCase().includes(q) ||
        String(item.moderatorName || '').toLowerCase().includes(q)
      );
    });
  }, [punicoesAtivas, filtroTipoAtivo, buscaPunicoes]);

  const historicoFiltrado = useMemo(() => {
    const q = buscaPunicoes.trim().toLowerCase();
    if (!q) return historicoPunicoes;
    return historicoPunicoes.filter(
      (item) =>
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.username || '').toLowerCase().includes(q) ||
        String(item.userId || '').includes(q) ||
        String(item.lastReason || '').toLowerCase().includes(q) ||
        String(item.lastModeratorName || '').toLowerCase().includes(q)
    );
  }, [historicoPunicoes, buscaPunicoes]);

  const alteracoesPendentes = useMemo(() => {
    const diffs = {};
    for (const item of schema) {
      if (item.category === 'modules') continue;
      const atualRaw = fields?.[item.key]?.value ?? item.defaultValue;
      const atualStr = atualRaw === null || atualRaw === undefined ? '' : String(atualRaw);
      const draftStr = draft[item.key] ?? atualStr;
      if (draftStr.trim() !== atualStr.trim()) {
        if (item.kind === 'snowflake') {
          diffs[item.key] = draftStr.trim() || null;
        } else if (item.kind === 'int' || item.kind === 'float') {
          diffs[item.key] = Number(draftStr);
        } else {
          diffs[item.key] = draftStr.trim();
        }
      }
    }
    return diffs;
  }, [schema, fields, draft]);

  const temAlteracoesPendentes = Object.keys(alteracoesPendentes).length > 0;

  const enviarAtualizacaoBot = async (updates) => {
    const res = await fetch('/api/admin/bot/config', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || 'Não foi possível salvar a configuração.');
    }
    if (data.fields) setFields(data.fields);
    if (data.botStatus) setBotStatus(data.botStatus);
    if (Array.isArray(data.channels)) setChannels(data.channels);
    if (data.punishments && typeof data.punishments === 'object') setPunishments(data.punishments);
    return data;
  };

  const handleToggleModulo = async (item) => {
    const atual = Boolean(fields?.[item.key]?.value ?? item.defaultValue);
    const proximo = !atual;

    setSalvandoChaves((prev) => ({ ...prev, [item.key]: true }));
    setAvisoBot(null);
    try {
      const data = await enviarAtualizacaoBot({ [item.key]: proximo });
      const entrega = data?.botStatus?.sseConnected
        ? 'aplicado em tempo real no bot'
        : 'salvo (será aplicado assim que o bot sincronizar)';
      setAvisoBot({
        tipo: 'ok',
        texto: `${item.label} ${proximo ? 'ativado' : 'desativado'} — ${entrega}.`,
      });
    } catch (err) {
      setAvisoBot({
        tipo: 'erro',
        texto: err?.message || 'Erro ao alterar módulo.',
      });
    } finally {
      setSalvandoChaves((prev) => ({ ...prev, [item.key]: false }));
    }
  };

  const handleSalvarAjustes = async (e) => {
    e.preventDefault();
    if (!temAlteracoesPendentes || salvandoForm) return;

    setSalvandoForm(true);
    setAvisoBot(null);
    try {
      const data = await enviarAtualizacaoBot(alteracoesPendentes);
      setDraft(extrairDraftValores(schema, data.fields || fields));
      const entrega = data?.botStatus?.sseConnected
        ? 'enviado em tempo real para o bot'
        : 'salvo e aguardando sincronização do bot';
      setAvisoBot({
        tipo: 'ok',
        texto: `Configurações atualizadas com sucesso (${entrega}).`,
      });
    } catch (err) {
      setAvisoBot({
        tipo: 'erro',
        texto: err?.message || 'Erro ao salvar ajustes.',
      });
    } finally {
      setSalvandoForm(false);
    }
  };

  const handleDescartarAjustes = () => {
    setDraft(extrairDraftValores(schema, fields));
    setAvisoBot(null);
  };

  const handleTestarBoasVindas = async () => {
    const canalDestino =
      (draft['settings.welcomeChannelId'] ?? fields?.['settings.welcomeChannelId']?.value ?? '').trim();
    const textoAtual =
      draft['settings.welcomeMessage'] ??
      fields?.['settings.welcomeMessage']?.value ??
      welcomeTextItem?.defaultValue ??
      '';

    if (!canalDestino) {
      setAvisoBot({
        tipo: 'erro',
        texto: 'Selecione um Canal de Entrada de Novos Players (Boas-vindas) antes de enviar o teste.',
      });
      return;
    }

    setEnviandoTesteBoasVindas(true);
    setAvisoBot(null);
    try {
      const res = await fetch('/api/admin/bot/welcome/test', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: canalDestino,
          description: textoAtual,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível enviar o teste de boas-vindas.');
      }
      const chLabel = data.channelName ? `#${data.channelName}` : `ID ${data.channelId}`;
      setAvisoBot({
        tipo: 'ok',
        texto: `Mensagem de teste de boas-vindas enviada com sucesso em ${chLabel}!`,
      });
    } catch (err) {
      setAvisoBot({
        tipo: 'erro',
        texto: err?.message || 'Erro ao enviar teste de boas-vindas.',
      });
    } finally {
      setEnviandoTesteBoasVindas(false);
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

  const statusMc = overview?.minecraft;
  const statusBotAtual = botStatus || overview?.bot;

  const badgeBot = !statusBotAtual?.secretConfigured
    ? { classe: 'srv-offline', texto: 'Sincronização pendente' }
    : statusBotAtual.sseConnected
      ? { classe: 'srv-online', texto: 'Conectado em tempo real' }
      : statusBotAtual.connected
        ? { classe: 'srv-online', texto: 'Sincronizado' }
        : { classe: 'srv-starting', texto: 'Aguardando bot' };

  return (
    <section className="admin-shell" aria-label="Painel administrativo do MidiriBOT">
      {/* Cards de resumo de status */}
      <div className="admin-cards-grid">
        <article className="admin-info-card">
          <div className="admin-card-cabecalho">
            <h3>MidiriBOT</h3>
            <span className={`badge-servidor ${badgeBot.classe}`}>
              <span className={`led-status ${badgeBot.classe}`} aria-hidden="true" />
              {carregandoConfig ? 'Verificando...' : badgeBot.texto}
            </span>
          </div>
          <p className="admin-card-desc">
            {statusBotAtual?.botTag
              ? `${statusBotAtual.botTag}${statusBotAtual.guildName ? ` • ${statusBotAtual.guildName}` : ''}`
              : 'Alterações feitas aqui são aplicadas via SSE em tempo real e sincronizadas com comandos do Discord.'}
          </p>
          <div className="admin-card-rodape">
            <span>Último contato:</span>
            <strong>{formatarDataHoraCurta(statusBotAtual?.lastSeenAt)}</strong>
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
      </div>

      {avisoBot && (
        <div
          className={avisoBot.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
          role="status"
        >
          <span>{avisoBot.texto}</span>
        </div>
      )}

      {/* Navegação centralizada entre os módulos do painel */}
      <nav
        className="admin-nav-modulos"
        role="tablist"
        aria-label="Módulos do painel administrativo"
      >
        {[
          {
            id: 'modulos',
            label: 'Módulos do Bot',
            badge: `${modulosSchema.filter((m) => Boolean(fields?.[m.key]?.value ?? m.defaultValue)).length}/${modulosSchema.length}`,
          },
          {
            id: 'parametros',
            label: 'Canais e Parâmetros',
            badge: temAlteracoesPendentes ? 'Não salvo' : null,
            alerta: temAlteracoesPendentes,
          },
          {
            id: 'embeds',
            label: 'Embeds e Webhooks',
            badge: embeds.length > 0 ? String(embeds.length) : null,
          },
          {
            id: 'agendadas',
            label: 'Mensagens Programadas',
            badge: String(scheduledMessages.filter((item) => item.status === 'pendente').length),
            alerta: scheduledMessages.some((item) => item.status === 'pendente'),
          },
          {
            id: 'quiz',
            label: 'Perguntas do Quiz',
            badge: String(quizQuestions.length),
          },
          {
            id: 'tickets',
            label: 'Tickets',
            badge: String(Array.isArray(ticketsData?.open) ? ticketsData.open.length : 0),
            alerta: Array.isArray(ticketsData?.open) && ticketsData.open.length > 0,
          },
          {
            id: 'textos',
            label: 'Textos do Bot',
            badge: String(Array.isArray(botTexts?.items) ? botTexts.items.length : 0),
          },
          {
            id: 'tophoras',
            label: 'Top Horas',
            badge: String(
              Array.isArray(playtimePayroll?.entries)
                ? playtimePayroll.entries.filter((e) => Number(e.weeklySeconds) > 0).length
                : 0
            ),
          },
          {
            id: 'pontos',
            label: 'Pontos de Chat',
            badge: String(Array.isArray(pointsAdmin?.entries) ? pointsAdmin.entries.length : 0),
          },
          {
            id: 'punicoes',
            label: 'Jogadores Punidos',
            badge: String(punicoesAtivas.length),
            alerta: punicoesAtivas.length > 0,
          },
        ].map((aba) => {
          const ativa = abaAdminAtiva === aba.id;
          return (
            <button
              key={aba.id}
              type="button"
              role="tab"
              aria-selected={ativa}
              className={`admin-nav-modulo-btn ${ativa ? 'ativo' : ''}`}
              onClick={() => setAbaAdminAtiva(aba.id)}
            >
              <span>{aba.label}</span>
              {aba.badge !== null && aba.badge !== undefined && (
                <span className={`admin-nav-badge ${aba.alerta ? 'alerta' : ''}`}>
                  {aba.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Seção 1: Módulos do Bot (Ligar / Desligar em tempo real) */}
      {abaAdminAtiva === 'modulos' && (
      <section className="admin-painel-secao" aria-label="Módulos do MidiriBOT">
        <div className="admin-secao-topo">
          <div className="admin-secao-titulo-grupo">
            <div className="admin-banner-icone">
              <IconeBot />
            </div>
            <div>
              <h2>Módulos do MidiriBOT</h2>
              <p>
                Ative ou desative recursos do bot instantaneamente. Também sincronizado com os
                comandos <code>/modulo</code> e <code>/boasvindas</code> no Discord.
              </p>
            </div>
          </div>
        </div>

        <div className="admin-modulos-grid">
          {modulosSchema.map((item) => {
            const entry = fields?.[item.key];
            const ativo = Boolean(entry?.value ?? item.defaultValue);
            const ocupando = Boolean(salvandoChaves[item.key]);
            const origem = formatarOrigemAlteracao(entry?.updatedBy);

            return (
              <div
                key={item.key}
                className={`admin-modulo-card ${ativo ? 'modulo-ativo' : 'modulo-inativo'}`}
              >
                <div className="admin-modulo-info">
                  <div className="admin-modulo-cabecalho">
                    <h3>{item.label}</h3>
                    <span className={`pill-modulo-estado ${ativo ? 'ativo' : 'inativo'}`}>
                      {ativo ? 'Ativo' : 'Desativado'}
                    </span>
                  </div>
                  <p className="admin-modulo-desc">{item.description}</p>
                  {entry?.updatedAt && (
                    <span className="admin-modulo-meta">
                      Alterado via {origem} em {formatarDataHoraCurta(entry.updatedAt)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={ativo}
                  aria-label={`${ativo ? 'Desativar' : 'Ativar'} ${item.label}`}
                  className={`admin-toggle ${ativo ? 'ligado' : ''}`}
                  onClick={() => handleToggleModulo(item)}
                  disabled={ocupando || carregandoConfig}
                >
                  <span className="admin-toggle-thumb" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* Seção 2: Canais e Parâmetros Operacionais */}
      {abaAdminAtiva === 'parametros' && (
      <form className="admin-painel-secao" onSubmit={handleSalvarAjustes}>
        <div className="admin-secao-topo">
          <div>
            <h2>Canais e Parâmetros</h2>
            <p>
              Ajuste canais de destino e regras do sistema de pontos, cooldown e quiz sem precisar
              reiniciar o bot.
            </p>
          </div>

          <div className="admin-form-acoes">
            {temAlteracoesPendentes && (
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={handleDescartarAjustes}
                disabled={salvandoForm}
              >
                Descartar
              </button>
            )}
            <button
              type="submit"
              className="btn-admin-salvar"
              disabled={!temAlteracoesPendentes || salvandoForm}
            >
              {salvandoForm ? 'Salvando...' : 'Salvar ajustes'}
            </button>
          </div>
        </div>

        <div className="admin-config-grupos">
          <div className="admin-config-grupo">
            <h3>Canais do Discord</h3>
            <div className="admin-campos-grid">
              {canaisSchema.map((item) => {
                const valorAtivoRaw = fields?.[item.key]?.value ?? item.defaultValue ?? '';
                const valorAtivo = valorAtivoRaw ? String(valorAtivoRaw) : '';
                const canalAtivoObj = channels.find((c) => c.id === valorAtivo) || null;
                const valor = draft[item.key] ?? valorAtivo;

                return (
                  <div key={item.key} className="admin-campo">
                    <span className="admin-campo-label">{item.label}</span>
                    <span className="admin-campo-desc">{item.description}</span>

                    <div className="admin-canal-ativo">
                      <span>Ativo agora:</span>
                      <strong>
                        {canalAtivoObj
                          ? `#${canalAtivoObj.name} (${canalAtivoObj.id})`
                          : valorAtivo
                            ? `ID ${valorAtivo}`
                            : 'Nenhum / Desativado'}
                      </strong>
                    </div>

                    <ChannelSearchSelect
                      channels={channels}
                      value={valor}
                      onChange={(novoId) =>
                        setDraft((prev) => ({ ...prev, [item.key]: novoId }))
                      }
                      ariaLabel={item.label}
                      emptyLabel="Nenhum / Desativado"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {welcomeTextItem && (
            <div className="admin-config-grupo">
              <div className="admin-welcome-topo">
                <h3>Mensagem de Boas-vindas</h3>
                <div className="admin-form-acoes">
                  <button
                    type="button"
                    className="btn-admin-link"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        [welcomeTextItem.key]: welcomeTextItem.defaultValue || '',
                      }))
                    }
                  >
                    Restaurar texto padrão
                  </button>
                  <button
                    type="button"
                    className="btn-admin-secundario"
                    onClick={handleTestarBoasVindas}
                    disabled={enviandoTesteBoasVindas}
                  >
                    {enviandoTesteBoasVindas ? 'Enviando teste...' : 'Enviar teste no Discord'}
                  </button>
                </div>
              </div>

              <div className="admin-welcome-split">
                <div className="admin-campo admin-campo-full">
                  <span className="admin-campo-label">{welcomeTextItem.label}</span>
                  <span className="admin-campo-desc">{welcomeTextItem.description}</span>
                  <textarea
                    className="admin-input admin-textarea"
                    aria-label={welcomeTextItem.label}
                    rows={11}
                    maxLength={welcomeTextItem.maxLength || 3500}
                    value={draft[welcomeTextItem.key] ?? welcomeTextItem.defaultValue ?? ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        [welcomeTextItem.key]: e.target.value,
                      }))
                    }
                  />
                  <div className="admin-welcome-rodape">
                    <span>Pré-visualização atualizada ao vivo ao lado.</span>
                    <strong>
                      {(draft[welcomeTextItem.key] ?? welcomeTextItem.defaultValue ?? '').length}/
                      {welcomeTextItem.maxLength || 3500}
                    </strong>
                  </div>
                  <DiscordFormattingHints />
                </div>

                <div className="admin-welcome-preview-col" aria-label="Pré-visualização da mensagem de boas-vindas no Discord">
                  <div className="embed-preview-cabecalho">
                    <h4>Pré-visualização (Discord)</h4>
                    <span className="pill-meta">Boas-vindas</span>
                  </div>
                  <div className="discord-preview-canvas">
                    <div className="discord-preview-msg-topo">
                      <img src="/midiri-logo.png" alt="" className="discord-preview-avatar" />
                      <div className="discord-preview-autor-linha">
                        <strong>MidiriBOT</strong>
                        <span className="discord-app-tag">APP</span>
                        <span className="discord-preview-hora">Hoje às agora</span>
                      </div>
                    </div>

                    <div className="discord-preview-content">
                      <span className="discord-mention-pill">@{primeiroNome}</span>
                    </div>

                    <div
                      className="discord-embed-card"
                      style={{ borderLeftColor: '#9b59b6' }}
                    >
                      <div className="discord-embed-author">
                        {adminUser?.picture && avatarFalhouUrl !== adminUser.picture ? (
                          <img
                            src={adminUser.picture}
                            alt=""
                            className="discord-embed-author-icon"
                            referrerPolicy="no-referrer"
                            onError={() => setAvatarFalhouUrl(adminUser.picture)}
                          />
                        ) : (
                          <img src="/midiri-logo.png" alt="" className="discord-embed-author-icon" />
                        )}
                        <span>{`⋆﹒⁺ ₊ Olá Aventureire , ${primeiroNome}! ₊ ⁺﹒⋆`}</span>
                      </div>

                      <div className="discord-embed-desc">
                        {renderDiscordPreviewText(
                          draft[welcomeTextItem.key] ?? welcomeTextItem.defaultValue ?? '',
                          channels
                        )}
                      </div>

                      <img
                        src={WELCOME_PREVIEW_IMAGE_URL}
                        alt="Banner de boas-vindas Midiri"
                        className="discord-embed-image"
                      />

                      <div className="discord-embed-footer">
                        <img src="/midiri-logo.png" alt="" className="discord-embed-footer-icon" />
                        <span>⋆  ୧⠀˚﹒ Em nome da aventura, agora temos membros!</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="admin-config-grupo">
            <h3>Pontos e Comportamento Geral</h3>
            <div className="admin-campos-grid">
              {[...pontosSchema, ...geralSchema].map((item) => {
                const valor = draft[item.key] ?? '';
                const isNumerico = item.kind === 'int' || item.kind === 'float';

                return (
                  <div key={item.key} className="admin-campo">
                    <span className="admin-campo-label">{item.label}</span>
                    <span className="admin-campo-desc">{item.description}</span>
                    <input
                      type={isNumerico ? 'number' : 'text'}
                      className="admin-input"
                      aria-label={item.label}
                      min={item.min}
                      max={item.max}
                      step={item.kind === 'float' ? '0.5' : '1'}
                      maxLength={item.maxLength}
                      value={valor}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, [item.key]: e.target.value }))
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </form>
      )}

      {/* Seção 3: Gerador de Embeds e Webhooks */}
      {abaAdminAtiva === 'embeds' && (
      <EmbedBuilder
        embeds={embeds}
        webhooks={webhooks}
        channels={channels}
        threads={threads}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onEmbedsChange={setEmbeds}
        onWebhooksChange={setWebhooks}
      />
      )}

      {/* Seção 3B: Mensagens Programadas (Agendadas) */}
      {abaAdminAtiva === 'agendadas' && (
      <ScheduledMessagesManager
        scheduledMessages={scheduledMessages}
        webhooks={webhooks}
        channels={channels}
        threads={threads}
        roles={roles}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onScheduledMessagesChange={setScheduledMessages}
      />
      )}

      {/* Seção 4: Perguntas do Quiz */}
      {abaAdminAtiva === 'quiz' && (
      <QuizManager
        questions={quizQuestions}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onQuestionsChange={setQuizQuestions}
      />
      )}

      {/* Seção 5: Sistema de Tickets */}
      {abaAdminAtiva === 'tickets' && (
      <TicketsManager
        ticketsData={ticketsData}
        channels={channels}
        categories={categories}
        roles={roles}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onTicketsChange={setTicketsData}
      />
      )}

      {/* Seção 6: Editor Dinâmico de Textos do Bot */}
      {abaAdminAtiva === 'textos' && (
      <BotTextsManager
        botTexts={botTexts}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onBotTextsChange={setBotTexts}
      />
      )}

      {/* Seção 7: Top Horas por Profissão (/profhorasjog) */}
      {abaAdminAtiva === 'tophoras' && (
      <PlaytimePayrollPanel
        playtimePayroll={playtimePayroll}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onPlaytimeChange={setPlaytimePayroll}
      />
      )}

      {/* Seção 8: Pontos de Chat (Call somente leitura) */}
      {abaAdminAtiva === 'pontos' && (
      <ChatPointsManager
        pointsAdmin={pointsAdmin}
        botConnected={Boolean(statusBotAtual?.sseConnected)}
        onPointsChange={setPointsAdmin}
      />
      )}

      {/* Seção 5: Jogadores Punidos e Punições Ativas */}
      {abaAdminAtiva === 'punicoes' && (
      <section className="admin-painel-secao" aria-label="Jogadores punidos e punições ativas">
        <div className="admin-secao-topo">
          <div className="admin-secao-titulo-grupo">
            <div className="admin-banner-icone">
              <IconeEscudo />
            </div>
            <div>
              <h2>Jogadores Punidos</h2>
              <p>
                Acompanhe banimentos e mutes ativos no Discord em tempo real, além do histórico
                registrado pela equipe.
              </p>
            </div>
          </div>

          <div className="admin-punicoes-resumo">
            <span className={`pill-punicao ${punicoesAtivas.length > 0 ? 'alerta' : 'limpo'}`}>
              {punicoesAtivas.length}{' '}
              {punicoesAtivas.length === 1 ? 'punição ativa' : 'punições ativas'}
            </span>
            <span className="pill-meta">{totalBanidosAtivos} ban(s)</span>
            <span className="pill-meta">{totalMutadosAtivos} mute(s)</span>
            {punishments?.updatedAt && (
              <span className="pill-meta">
                Atualizado: {formatarDataHoraCurta(punishments.updatedAt)}
              </span>
            )}
          </div>
        </div>

        <div className="admin-punicoes-barra">
          <div className="admin-punicoes-tabs" role="tablist" aria-label="Tipo de lista de punições">
            <button
              type="button"
              role="tab"
              aria-selected={abaPunicoes === 'ativas'}
              className={`admin-tab-btn ${abaPunicoes === 'ativas' ? 'ativa' : ''}`}
              onClick={() => setAbaPunicoes('ativas')}
            >
              Punições Ativas ({punicoesAtivas.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={abaPunicoes === 'historico'}
              className={`admin-tab-btn ${abaPunicoes === 'historico' ? 'ativa' : ''}`}
              onClick={() => setAbaPunicoes('historico')}
            >
              Histórico ({historicoPunicoes.length})
            </button>
          </div>

          <div className="admin-punicoes-controles">
            {abaPunicoes === 'ativas' && (
              <div className="admin-filtros-grupo">
                {[
                  { id: 'todos', label: 'Todos' },
                  { id: 'ban', label: 'Banidos' },
                  { id: 'mute', label: 'Mutados' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`admin-filtro-pill ${filtroTipoAtivo === f.id ? 'selecionado' : ''}`}
                    onClick={() => setFiltroTipoAtivo(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            <input
              type="search"
              className="admin-input admin-busca-punicoes"
              placeholder="Buscar por nome, @usuário, ID ou motivo..."
              value={buscaPunicoes}
              onChange={(e) => setBuscaPunicoes(e.target.value)}
            />
          </div>
        </div>

        {punishments?.partialBanList && abaPunicoes === 'ativas' && (
          <div className="aviso-status">
            <small>
              Aviso: o bot não teve permissão para consultar banimentos permanentes do Discord;
              exibindo apenas banimentos temporários e mutes ativos.
            </small>
          </div>
        )}

        {abaPunicoes === 'ativas' ? (
          punicoesAtivasFiltradas.length === 0 ? (
            <div className="admin-punicoes-vazio">
              {punicoesAtivas.length === 0
                ? 'Nenhuma punição ativa no servidor no momento.'
                : 'Nenhum jogador encontrado com esse filtro.'}
            </div>
          ) : (
            <div className="admin-punicoes-lista">
              {punicoesAtivasFiltradas.map((item) => {
                const motivoLongo = String(item.reason || '').trim().length > 140;
                return (
                <article
                  key={`${item.kind}-${item.userId}`}
                  className={`admin-punicao-card tipo-${item.kind}${motivoLongo ? ' motivo-longo' : ''}`}
                >
                  <div className="admin-punicao-topo">
                    <div className="admin-punicao-usuario">
                      {item.avatar ? (
                        <img
                          src={item.avatar}
                          alt={item.name}
                          className="admin-punicao-avatar"
                          loading="lazy"
                        />
                      ) : (
                        <div className="admin-punicao-avatar fallback" aria-hidden="true">
                          {iniciaisDoNome(item.name)}
                        </div>
                      )}
                      <div className="admin-punicao-nome-grupo">
                        <strong>{item.name}</strong>
                        <span className="admin-punicao-sub">
                          {item.username ? `@${item.username} • ` : ''}
                          ID {item.userId}
                        </span>
                      </div>
                    </div>

                    <div className="admin-punicao-badges">
                      <span className={`pill-punicao ${item.kind === 'ban' ? 'ban' : 'mute'}`}>
                        {item.kind === 'ban'
                          ? item.permanent
                            ? 'Banido Permanente'
                            : 'Banido Temporariamente'
                          : item.permanent
                            ? 'Mutado Permanente'
                            : 'Mutado'}
                      </span>
                      {!item.permanent && (
                        <span className="pill-tempo-restante">{formatarTempoRestante(item, agoraMs)}</span>
                      )}
                    </div>
                  </div>

                  <div className="admin-punicao-detalhes">
                    <p className="admin-punicao-motivo">
                      <span>Motivo:</span> {item.reason || 'Sem motivo informado'}
                    </p>
                    <div className="admin-punicao-meta-linha">
                      {item.moderatorName && (
                        <span>
                          Aplicado por: <strong>{item.moderatorName}</strong>
                        </span>
                      )}
                      {item.expiresAt && !item.permanent && (
                        <span>
                          Expira em: <strong>{formatarDataHoraCurta(item.expiresAt)}</strong>
                        </span>
                      )}
                      {item.appliedAt && (
                        <span>
                          Em: <strong>{formatarDataHoraCurta(item.appliedAt)}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </article>
                );
              })}
            </div>
          )
        ) : historicoFiltrado.length === 0 ? (
          <div className="admin-punicoes-vazio">
            {historicoPunicoes.length === 0
              ? 'Nenhum histórico de punições registrado pelo bot ainda.'
              : 'Nenhum registro encontrado com essa busca.'}
          </div>
        ) : (
          <div className="admin-punicoes-lista">
            {historicoFiltrado.map((item) => {
              const motivoLongo = String(item.lastReason || '').trim().length > 140;
              return (
              <article
                key={`hist-${item.userId}`}
                className={`admin-punicao-card${motivoLongo ? ' motivo-longo' : ''}`}
              >
                <div className="admin-punicao-topo">
                  <div className="admin-punicao-usuario">
                    {item.avatar ? (
                      <img
                        src={item.avatar}
                        alt={item.name}
                        className="admin-punicao-avatar"
                        loading="lazy"
                      />
                    ) : (
                      <div className="admin-punicao-avatar fallback" aria-hidden="true">
                        {iniciaisDoNome(item.name)}
                      </div>
                    )}
                    <div className="admin-punicao-nome-grupo">
                      <strong>{item.name}</strong>
                      <span className="admin-punicao-sub">
                        {item.username ? `@${item.username} • ` : ''}
                        ID {item.userId}
                      </span>
                    </div>
                  </div>

                  <div className="admin-punicao-badges">
                    {item.activeKind === 'ban' ? (
                      <span className="pill-punicao ban">Banido agora</span>
                    ) : item.activeKind === 'mute' ? (
                      <span className="pill-punicao mute">Mutado agora</span>
                    ) : (
                      <span className="pill-meta">
                        {item.inGuild ? 'No servidor' : 'Fora do servidor'}
                      </span>
                    )}
                    {item.banCount > 0 && (
                      <span className="pill-meta">
                        {item.banCount} {item.banCount === 1 ? 'ban' : 'bans'}
                      </span>
                    )}
                    {item.muteCount > 0 && (
                      <span className="pill-meta">
                        {item.muteCount} {item.muteCount === 1 ? 'mute' : 'mutes'}
                      </span>
                    )}
                    {item.kickCount > 0 && (
                      <span className="pill-meta">
                        {item.kickCount} {item.kickCount === 1 ? 'kick' : 'kicks'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="admin-punicao-detalhes">
                  <p className="admin-punicao-motivo">
                    <span>Última ({formatarAcaoPunicao(item.lastAction)}):</span>{' '}
                    {item.lastReason || 'Sem motivo informado'}
                  </p>
                  <div className="admin-punicao-meta-linha">
                    {item.lastModeratorName && (
                      <span>
                        Moderador: <strong>{item.lastModeratorName}</strong>
                      </span>
                    )}
                    {item.lastPunishmentAt && (
                      <span>
                        Última data: <strong>{formatarDataHoraCurta(item.lastPunishmentAt)}</strong>
                      </span>
                    )}
                    <span>
                      Total: <strong>{item.totalCount}</strong>
                    </span>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}
      </section>
      )}
    </section>
  );
}
