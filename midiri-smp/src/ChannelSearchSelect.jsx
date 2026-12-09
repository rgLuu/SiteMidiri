import { useEffect, useMemo, useRef, useState } from 'react';

const SNOWFLAKE_RE = /^\d{15,22}$/;

function normalizarBusca(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function ChannelSearchSelect({
  channels = [],
  value = '',
  onChange,
  ariaLabel = 'Selecionar canal do Discord',
  placeholder = 'Digite para pesquisar um canal ou cole o ID...',
  allowEmpty = true,
  emptyLabel = 'Nenhum / Desativado',
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  const listaCanais = useMemo(
    () => (Array.isArray(channels) ? channels : []),
    [channels]
  );

  const valorLimpo = String(value || '').trim();

  const canalAtual = useMemo(
    () => listaCanais.find((c) => c.id === valorLimpo) || null,
    [listaCanais, valorLimpo]
  );

  useEffect(() => {
    if (!aberto) return undefined;
    const onPointerDown = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setAberto(false);
        setBusca('');
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAberto(false);
        setBusca('');
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [aberto]);

  useEffect(() => {
    if (aberto) {
      inputRef.current?.focus();
    }
  }, [aberto]);

  const canaisFiltrados = useMemo(() => {
    const termo = normalizarBusca(busca).replace(/^#/, '');
    if (!termo) return listaCanais;
    return listaCanais.filter((ch) => {
      const nomeNorm = normalizarBusca(ch.name);
      const catNorm = normalizarBusca(ch.category || '');
      return nomeNorm.includes(termo) || catNorm.includes(termo) || ch.id.includes(termo);
    });
  }, [listaCanais, busca]);

  const idManualDigitado = SNOWFLAKE_RE.test(busca.trim()) ? busca.trim() : '';

  const textoExibidoFechado = canalAtual
    ? `#${canalAtual.name}${canalAtual.category ? ` (${canalAtual.category})` : ''}`
    : valorLimpo
      ? 'Canal selecionado por ID'
      : '';

  const selecionar = (novoId) => {
    onChange?.(novoId);
    setAberto(false);
    setBusca('');
  };

  return (
    <div className="channel-search-select" ref={wrapperRef}>
      <div className={`channel-search-input-wrap ${aberto ? 'aberto' : ''}`}>
        {aberto ? (
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-label={ariaLabel}
            className="admin-input channel-search-input"
            placeholder={placeholder}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        ) : (
          <button
            type="button"
            role="combobox"
            aria-expanded="false"
            aria-label={ariaLabel}
            className={`admin-input channel-search-trigger ${!textoExibidoFechado ? 'vazio' : ''}`}
            onClick={() => {
              setAberto(true);
              setBusca('');
            }}
          >
            <span className="channel-search-trigger-texto">
              {textoExibidoFechado || (allowEmpty ? emptyLabel : placeholder)}
            </span>
          </button>
        )}

        {valorLimpo && allowEmpty && (
          <button
            type="button"
            className="channel-search-clear"
            onClick={() => selecionar('')}
            aria-label="Limpar canal selecionado"
            title="Limpar canal"
          >
            ✕
          </button>
        )}
        <button
          type="button"
          className="channel-search-chevron"
          onClick={() => {
            if (aberto) {
              setAberto(false);
              setBusca('');
            } else {
              setAberto(true);
              setBusca('');
            }
          }}
          aria-label={aberto ? 'Fechar lista de canais' : 'Abrir lista de canais'}
        >
          {aberto ? '▲' : '▼'}
        </button>
      </div>

      {valorLimpo && (
        <div className="channel-selected-id-line">
          <span>ID do canal selecionado:</span>
          <code>{valorLimpo}</code>
        </div>
      )}

      {aberto && (
        <div className="channel-search-dropdown" role="listbox">
          <div className="channel-search-meta">
            <span>
              {listaCanais.length > 0
                ? `${canaisFiltrados.length} de ${listaCanais.length} canais`
                : 'Aguardando lista de canais do bot (você pode colar o ID numérico)'}
            </span>
          </div>

          <div className="channel-search-options">
            {allowEmpty && !busca.trim() && (
              <button
                type="button"
                role="option"
                aria-selected={!valorLimpo}
                className={`channel-search-option ${!valorLimpo ? 'selecionada' : ''}`}
                onClick={() => selecionar('')}
              >
                <span className="channel-opt-nome">{emptyLabel}</span>
              </button>
            )}

            {idManualDigitado && !listaCanais.some((c) => c.id === idManualDigitado) && (
              <button
                type="button"
                role="option"
                aria-selected={valorLimpo === idManualDigitado}
                className="channel-search-option"
                onClick={() => selecionar(idManualDigitado)}
              >
                <span className="channel-opt-nome">Usar ID informado</span>
                <span className="channel-opt-info">{idManualDigitado}</span>
              </button>
            )}

            {canaisFiltrados.length === 0 ? (
              <div className="channel-search-vazio">
                Nenhum canal encontrado para &ldquo;{busca}&rdquo;.
              </div>
            ) : (
              canaisFiltrados.map((ch) => {
                const selecionada = valorLimpo === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="option"
                    aria-selected={selecionada}
                    className={`channel-search-option ${selecionada ? 'selecionada' : ''}`}
                    onClick={() => selecionar(ch.id)}
                  >
                    <span className="channel-opt-nome">#{ch.name}</span>
                    {ch.category && <span className="channel-opt-info">{ch.category}</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
