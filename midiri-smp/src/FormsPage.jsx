import { useState } from 'react';

const ALLOWLIST_FORMS = [
  {
    slug: 'aventureire',
    labelBotao: 'Formulário de aventureire',
    titulo: 'Formulário de Aventureire',
    descricaoBotao: 'Allowlist geral para aventureires da Cidade dos Vagalumes',
    formId: '1wREcox9-PMN1hwHdMoBeKDlro_XiG-u6QU-VrpG2o2U',
    embedUrl:
      'https://docs.google.com/forms/d/1wREcox9-PMN1hwHdMoBeKDlro_XiG-u6QU-VrpG2o2U/viewform?embedded=true',
    directUrl:
      'https://docs.google.com/forms/d/1wREcox9-PMN1hwHdMoBeKDlro_XiG-u6QU-VrpG2o2U/viewform',
  },
  {
    slug: 'criancas',
    labelBotao: 'Formulário de crianças',
    titulo: 'Formulário de Crianças',
    descricaoBotao: 'Allowlist específica para personagens crianças',
    formId: '1ah-Db3b7IfqVHhvHDmT9HB2OXgbZMZaiKQCYkmU4E3A',
    embedUrl:
      'https://docs.google.com/forms/d/1ah-Db3b7IfqVHhvHDmT9HB2OXgbZMZaiKQCYkmU4E3A/viewform?embedded=true',
    directUrl:
      'https://docs.google.com/forms/d/1ah-Db3b7IfqVHhvHDmT9HB2OXgbZMZaiKQCYkmU4E3A/viewform',
  },
];

// Flocos determinísticos fora do ciclo de renderização para compatibilidade estrita com React 19
const FLOCOS_NEVE = Array.from({ length: 38 }, (_, i) => {
  const left = ((i * 29 + 7) % 98) + 1;
  const size = Number((3.4 + ((i * 17) % 10) * 0.5).toFixed(2));
  const duration = Number((7.5 + ((i * 13) % 9) * 0.95).toFixed(2));
  const delay = Number((-((i * 19) % 16) * 0.95).toFixed(2));
  const drift = ((i * 23) % 72) - 36;
  const opacity = Number((0.4 + ((i * 11) % 6) * 0.09).toFixed(2));

  return {
    id: i,
    left: `${left}%`,
    size: `${size}px`,
    duration: `${duration}s`,
    delay: `${delay}s`,
    drift: `${drift}px`,
    opacity,
  };
});

function IconeSetaVoltar() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  );
}

function IconeExternoForm() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  );
}

function SnowOverlay() {
  return (
    <div className="forms-snow-layer" aria-hidden="true">
      {FLOCOS_NEVE.map((floco) => (
        <span
          key={floco.id}
          className="forms-snowflake"
          style={{
            left: floco.left,
            '--snow-size': floco.size,
            '--snow-duration': floco.duration,
            '--snow-delay': floco.delay,
            '--snow-drift': floco.drift,
            '--snow-opacity': floco.opacity,
          }}
        />
      ))}
    </div>
  );
}

function FormEmbedFrame({ form }) {
  const [carregando, setCarregando] = useState(true);

  return (
    <div className="forms-iframe-wrap">
      {carregando && (
        <div className="forms-iframe-loading" role="status" aria-live="polite">
          <span className="forms-spinner" aria-hidden="true" />
          <span>Carregando formulário...</span>
        </div>
      )}
      <iframe
        src={form.embedUrl}
        title={form.titulo}
        className="forms-iframe"
        frameBorder="0"
        marginHeight="0"
        marginWidth="0"
        loading="eager"
        onLoad={() => setCarregando(false)}
      >
        Carregando…
      </iframe>
    </div>
  );
}

export default function FormsPage({
  formSlug,
  isAdmin,
  onNavegar,
  onVoltarSite,
  onVoltarAdmin,
}) {
  const formAtivo = ALLOWLIST_FORMS.find((item) => item.slug === formSlug) || null;
  const outroForm = formAtivo
    ? ALLOWLIST_FORMS.find((item) => item.slug !== formAtivo.slug) || null
    : null;

  return (
    <section
      className="forms-shell"
      aria-label="Midiri SMP - Allowlist Cidade dos Vagalumes"
    >
      <SnowOverlay />

      {!formAtivo ? (
        <div className="forms-hero-card">
          <span className="forms-badge-temporada">5ª Temporada • Formulários</span>

          <h1 className="forms-titulo">
            Midiri SMP - Allowlist
            <br />
            <span className="forms-subtitulo">Cidade dos Vagalumes</span>
          </h1>

          <p className="forms-descricao">
            Escolha abaixo o formulário correspondente ao seu perfil para preencher sua inscrição
            diretamente por aqui.
          </p>

          <div className="forms-botoes-grid">
            {ALLOWLIST_FORMS.map((item) => (
              <button
                key={item.slug}
                type="button"
                className="btn-form-azul-claro"
                onClick={() => onNavegar(`/formularios/${item.slug}`)}
              >
                <span className="btn-form-azul-titulo">{item.labelBotao}</span>
                <span className="btn-form-azul-desc">{item.descricaoBotao}</span>
              </button>
            ))}
          </div>

          <div className="forms-hero-acoes-secundarias">
            <button
              type="button"
              className="btn-admin-secundario"
              onClick={onVoltarSite}
            >
              <IconeSetaVoltar />
              <span>Voltar ao site</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={onVoltarAdmin}
              >
                Voltar ao Admin
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="forms-embed-container">
          <div className="forms-embed-topo">
            <div className="forms-embed-identidade">
              <h1 className="forms-embed-titulo">
                Midiri SMP - Allowlist
                <br />
                <span className="forms-subtitulo">Cidade dos Vagalumes</span>
              </h1>
              <span className="forms-pill-ativo">{formAtivo.labelBotao}</span>
            </div>

            <div className="forms-embed-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={() => onNavegar('/formularios')}
              >
                <IconeSetaVoltar />
                <span>Voltar às opções</span>
              </button>

              {outroForm && (
                <button
                  type="button"
                  className="btn-form-trocar"
                  onClick={() => onNavegar(`/formularios/${outroForm.slug}`)}
                >
                  {outroForm.labelBotao}
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={onVoltarAdmin}
                >
                  Painel Admin
                </button>
              )}
            </div>
          </div>

          <div className="forms-backup-bar">
            <p className="forms-backup-texto">
              Caso o painel não carregue ou seu navegador peça login por bloqueio de cookies de
              terceiros, abra o formulário em uma nova aba.
            </p>
            <a
              href={formAtivo.directUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-form-backup"
            >
              <span>Abrir formulário diretamente</span>
              <IconeExternoForm />
            </a>
          </div>

          <FormEmbedFrame key={formAtivo.slug} form={formAtivo} />
        </div>
      )}
    </section>
  );
}
