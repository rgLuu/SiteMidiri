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

  const canalAtual = useMemo(
    () => listaCanais.find((c) => c.id === String(value || '')) || null,
    [listaCanais, value]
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
    : value
      ? `ID ${value}`
      : '';

  const selecionar = (novoId) => {
    onChange?.(novoId);
    setAberto(false);
    setBusca('');
  };

  return (
    <div className="channel-search-select" ref={wrapperRef}>
      <div className={`channel-search-input-wrap ${aberto ? 'aberto' : ''}`}>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={aberto}
          aria-label={ariaLabel}
          className="admin-input channel-search-input"
          placeholder={
            aberto
              ? placeholder
              : textoExibidoFechado || (allowEmpty ? emptyLabel : placeholder)
          }
          value={aberto ? busca : textoExibidoFechado}
          onFocus={() => {
            setAberto(true);
            setBusca('');
          }}
          onChange={(e) => {
            if (!aberto) setAberto(true);
            setBusca(e.target.value);
          }}
        />
        {value && allowEmpty && (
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
              inputRef.current?.focus();
            }
          }}
          aria-label={aberto ? 'Fechar lista de canais' : 'Abrir lista de canais'}
        >
          {aberto ? '▲' : '▼'}
        </button>
      </div>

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
                aria-selected={!value}
                className={`channel-search-option ${!value ? 'selecionada' : ''}`}
                onClick={() => selecionar('')}
              >
                <span className="channel-opt-nome">{emptyLabel}</span>
              </button>
            )}

            {idManualDigitado && !listaCanais.some((c) => c.id === idManualDigitado) && (
              <button
                type="button"
                role="option"
                aria-selected={value === idManualDigitado}
                className="channel-search-option"
                onClick={() => selecionar(idManualDigitado)}
              >
                <span className="channel-opt-nome">Usar ID digitado: {idManualDigitado}</span>
              </button>
            )}

            {canaisFiltrados.length === 0 ? (
              <div className="channel-search-vazio">
                Nenhum canal encontrado para &ldquo;{busca}&rdquo;.
              </div>
            ) : (
              canaisFiltrados.map((ch) => {
                const selecionada = String(value || '') === ch.id;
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
                    <span className="channel-opt-info">
                      {ch.category ? `${ch.category} • ` : ''}
                      {ch.id}
                    </span>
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
