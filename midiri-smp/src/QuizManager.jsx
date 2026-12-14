import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

const ITENS_POR_PAGINA = 25;

const DIFICULDADE_LABEL = {
  facil: 'Fácil',
  media: 'Média',
  dificil: 'Difícil',
};

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function criarFormularioVazio() {
  return {
    originalId: '',
    id: '',
    question: '',
    answersText: '',
    difficulty: 'media',
    book: '',
    chapter: '',
    category: '',
    caseSensitive: false,
    answerType: '',
  };
}

function extrairRespostasDoTexto(texto) {
  const linhas = String(texto || '').split(/\r?\n/);
  const unicas = [];
  const vistas = new Set();
  for (const linha of linhas) {
    const limpa = linha.trim();
    if (!limpa) continue;
    const chave = limpa.toLowerCase();
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    unicas.push(limpa);
  }
  return unicas;
}

export default function QuizManager({
  questions = [],
  botConnected = false,
  onQuestionsChange,
}) {
  const listaPerguntas = useMemo(
    () => (Array.isArray(questions) ? questions : []),
    [questions]
  );

  const [busca, setBusca] = useState('');
  const [filtroDificuldade, setFiltroDificuldade] = useState('todas');
  const [filtroLivro, setFiltroLivro] = useState('todos');
  const [filtroCategoria, setFiltroCategoria] = useState('todas');
  const [pagina, setPagina] = useState(1);

  const [editorAberto, setEditorAberto] = useState(false);
  const [form, setForm] = useState(() => criarFormularioVazio());
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState('');
  const [perguntaParaExcluir, setPerguntaParaExcluir] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const resumo = useMemo(() => {
    let facil = 0;
    let media = 0;
    let dificil = 0;
    for (const q of listaPerguntas) {
      if (q.difficulty === 'facil') facil += 1;
      else if (q.difficulty === 'dificil') dificil += 1;
      else media += 1;
    }
    return { total: listaPerguntas.length, facil, media, dificil };
  }, [listaPerguntas]);

  const livrosDisponiveis = useMemo(() => {
    const set = new Set();
    for (const q of listaPerguntas) {
      if (q.book !== null && q.book !== undefined) set.add(Number(q.book));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [listaPerguntas]);

  const categoriasDisponiveis = useMemo(() => {
    const set = new Set();
    for (const q of listaPerguntas) {
      if (q.category) set.add(q.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [listaPerguntas]);

  const perguntasFiltradas = useMemo(() => {
    const termo = normalizarTexto(busca);
    return listaPerguntas.filter((q) => {
      if (filtroDificuldade !== 'todas' && q.difficulty !== filtroDificuldade) return false;
      if (filtroLivro !== 'todos') {
        if (filtroLivro === 'sem_livro') {
          if (q.book !== null && q.book !== undefined) return false;
        } else if (String(q.book) !== filtroLivro) {
          return false;
        }
      }
      if (filtroCategoria !== 'todas' && q.category !== filtroCategoria) return false;
      if (!termo) return true;
      const emPergunta = normalizarTexto(q.question).includes(termo);
      const emId = normalizarTexto(q.id).includes(termo);
      const emCategoria = normalizarTexto(q.category).includes(termo);
      const emCapitulo = normalizarTexto(q.chapter).includes(termo);
      const emRespostas = Array.isArray(q.answers)
        ? q.answers.some((ans) => normalizarTexto(ans).includes(termo))
        : false;
      return emPergunta || emId || emCategoria || emCapitulo || emRespostas;
    });
  }, [listaPerguntas, busca, filtroDificuldade, filtroLivro, filtroCategoria]);

  const totalPaginas = Math.max(1, Math.ceil(perguntasFiltradas.length / ITENS_POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const perguntasPagina = useMemo(() => {
    const inicio = (paginaSegura - 1) * ITENS_POR_PAGINA;
    return perguntasFiltradas.slice(inicio, inicio + ITENS_POR_PAGINA);
  }, [perguntasFiltradas, paginaSegura]);

  const respostasPreview = useMemo(
    () => extrairRespostasDoTexto(form.answersText),
    [form.answersText]
  );

  const abrirNovaPergunta = () => {
    setForm(criarFormularioVazio());
    setEditorAberto(true);
    setFeedback(null);
  };

  const abrirEdicao = (item) => {
    setForm({
      originalId: item.id || '',
      id: item.id || '',
      question: item.question || '',
      answersText: Array.isArray(item.answers) ? item.answers.join('\n') : '',
      difficulty: item.difficulty || 'media',
      book: item.book !== null && item.book !== undefined ? String(item.book) : '',
      chapter: item.chapter || '',
      category: item.category || '',
      caseSensitive: Boolean(item.caseSensitive),
      answerType: item.answerType || '',
    });
    setEditorAberto(true);
    setFeedback(null);
  };

  const fecharEditor = () => {
    setEditorAberto(false);
    setForm(criarFormularioVazio());
  };

  const handleSalvarPergunta = async (e) => {
    e.preventDefault();
    const enunciado = form.question.trim();
    const respostas = extrairRespostasDoTexto(form.answersText);
    if (!enunciado) {
      setFeedback({ tipo: 'erro', texto: 'Digite o enunciado da pergunta.' });
      return;
    }
    if (respostas.length === 0) {
      setFeedback({ tipo: 'erro', texto: 'Informe pelo menos uma resposta aceita.' });
      return;
    }

    setSalvando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/quiz/questions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalId: form.originalId || undefined,
          question: {
            id: form.id.trim() || undefined,
            question: enunciado,
            answers: respostas,
            difficulty: form.difficulty,
            book: form.book.trim() ? Number(form.book.trim()) : null,
            chapter: form.chapter.trim(),
            category: form.category.trim(),
            caseSensitive: form.caseSensitive,
            answerType: form.answerType.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível salvar a pergunta do quiz.');
      }
      if (Array.isArray(data.quizQuestions)) {
        onQuestionsChange?.(data.quizQuestions);
      }
      const eraEdicao = Boolean(form.originalId);
      setEditorAberto(false);
      setForm(criarFormularioVazio());
      setFeedback({
        tipo: 'ok',
        texto: eraEdicao
          ? `Pergunta "${data.question?.id || form.id}" atualizada no quiz do bot!`
          : `Pergunta "${data.question?.id || 'nova'}" adicionada ao quiz do bot!`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao salvar pergunta do quiz.',
      });
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExclusao = async () => {
    if (!perguntaParaExcluir?.id) return;
    const targetId = perguntaParaExcluir.id;
    setPerguntaParaExcluir(null);
    setExcluindoId(targetId);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/quiz/questions/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: targetId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível remover a pergunta do quiz.');
      }
      if (Array.isArray(data.quizQuestions)) {
        onQuestionsChange?.(data.quizQuestions);
      }
      if (form.originalId === targetId) {
        fecharEditor();
      }
      setFeedback({
        tipo: 'ok',
        texto: `Pergunta "${targetId}" removida permanentemente do banco do quiz.`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao excluir pergunta do quiz.',
      });
    } finally {
      setExcluindoId('');
    }
  };

  return (
    <section className="admin-painel-secao" aria-label="Gerenciamento de Perguntas do Quiz">
      <div className="admin-secao-topo">
        <div>
          <h2>Perguntas do Quiz</h2>
          <p>
            Consulte, adicione, edite ou remova perguntas do banco oficial do quiz do{' '}
            <strong>MidiriBOT</strong> (<code>quiz_questions.json</code>). As alterações passam a
            valer imediatamente na próxima partida.
          </p>
        </div>

        <div className="admin-form-acoes">
          <span className="pill-meta">{resumo.total} total</span>
          <span className="quiz-diff-pill diff-facil">{resumo.facil} fáceis</span>
          <span className="quiz-diff-pill diff-media">{resumo.media} médias</span>
          <span className="quiz-diff-pill diff-dificil">{resumo.dificil} difíceis</span>
          <button
            type="button"
            className="btn-admin-salvar"
            onClick={abrirNovaPergunta}
            disabled={salvando}
          >
            + Nova Pergunta
          </button>
        </div>
      </div>

      {!botConnected && (
        <div className="aviso-status">
          <small>
            O MidiriBOT não está conectado em tempo real no momento. Você pode consultar a lista em
            cache, mas para adicionar, editar ou excluir perguntas o bot precisa estar online.
          </small>
        </div>
      )}

      {feedback && (
        <div
          className={feedback.tipo === 'erro' ? 'admin-alerta-erro' : 'admin-alerta-sucesso'}
          role="status"
        >
          <span>{feedback.texto}</span>
        </div>
      )}

      {/* Formulário de Criação / Edição */}
      {editorAberto && (
        <form className="quiz-editor-card" onSubmit={handleSalvarPergunta}>
          <div className="embed-grupo-header">
            <div>
              <h3>
                {form.originalId
                  ? `Editando pergunta ${form.originalId}`
                  : 'Adicionar nova pergunta ao Quiz'}
              </h3>
              <p className="admin-campo-desc">
                Informe o enunciado e cada variação aceita de resposta (uma por linha). O bot ignora
                acentos e pontuação final automaticamente.
              </p>
            </div>
            <button
              type="button"
              className="btn-admin-secundario"
              onClick={fecharEditor}
              disabled={salvando}
            >
              Cancelar
            </button>
          </div>

          <div className="admin-campo">
            <span className="admin-campo-label">Enunciado da Pergunta *</span>
            <textarea
              className="admin-input admin-textarea"
              rows={3}
              maxLength={600}
              placeholder="Ex.: Qual é o nome completo do autor do Segredo de Vazio?"
              value={form.question}
              onChange={(e) => setForm((prev) => ({ ...prev, question: e.target.value }))}
            />
          </div>

          <div className="admin-campo">
            <span className="admin-campo-label">Respostas Aceitas (uma por linha) *</span>
            <textarea
              className="admin-input admin-textarea"
              rows={4}
              placeholder={'Ex.:\nAldric Shafianski\nAldric'}
              value={form.answersText}
              onChange={(e) => setForm((prev) => ({ ...prev, answersText: e.target.value }))}
            />
            {respostasPreview.length > 0 && (
              <div className="quiz-respostas-chips" aria-label="Respostas reconhecidas">
                {respostasPreview.map((resp, idx) => (
                  <span key={`${resp}-${idx}`} className="quiz-resposta-chip">
                    {resp}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="quiz-editor-meta-grid">
            <div className="admin-campo">
              <span className="admin-campo-label">Dificuldade</span>
              <select
                className="admin-input admin-select"
                value={form.difficulty}
                onChange={(e) => setForm((prev) => ({ ...prev, difficulty: e.target.value }))}
              >
                <option value="facil">Fácil</option>
                <option value="media">Média</option>
                <option value="dificil">Difícil</option>
              </select>
            </div>

            <div className="admin-campo">
              <span className="admin-campo-label">Livro (opcional)</span>
              <input
                type="number"
                className="admin-input"
                min={1}
                max={99}
                placeholder="Ex.: 1, 2, 3, 4"
                value={form.book}
                onChange={(e) => setForm((prev) => ({ ...prev, book: e.target.value }))}
              />
            </div>

            <div className="admin-campo">
              <span className="admin-campo-label">Categoria (opcional)</span>
              <input
                type="text"
                list="quiz-categorias-datalist"
                className="admin-input"
                maxLength={80}
                placeholder="Ex.: Personagens, Deuses, Magia..."
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
              />
              <datalist id="quiz-categorias-datalist">
                {categoriasDisponiveis.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div className="admin-campo">
              <span className="admin-campo-label">Capítulo (opcional)</span>
              <input
                type="text"
                className="admin-input"
                maxLength={120}
                placeholder="Ex.: Apresentação"
                value={form.chapter}
                onChange={(e) => setForm((prev) => ({ ...prev, chapter: e.target.value }))}
              />
            </div>

            <div className="admin-campo">
              <span className="admin-campo-label">ID da Pergunta (opcional)</span>
              <input
                type="text"
                className="admin-input"
                maxLength={48}
                placeholder="Automático se vazio (ex.: L1-150)"
                value={form.id}
                onChange={(e) => setForm((prev) => ({ ...prev, id: e.target.value }))}
              />
            </div>
          </div>

          <div className="quiz-editor-rodape">
            <label className="embed-check-linha">
              <input
                type="checkbox"
                checked={form.caseSensitive}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, caseSensitive: e.target.checked }))
                }
              />
              <span>Marcar como sensível a maiúsculas/minúsculas (metadado)</span>
            </label>

            <div className="admin-form-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={fecharEditor}
                disabled={salvando}
              >
                Cancelar
              </button>
              <button type="submit" className="btn-admin-salvar" disabled={salvando || !botConnected}>
                {salvando
                  ? 'Salvando no bot...'
                  : form.originalId
                    ? 'Salvar alterações'
                    : 'Adicionar pergunta'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Barra de Busca e Filtros */}
      <div className="quiz-filtros-barra">
        <input
          type="search"
          className="admin-input quiz-busca-input"
          placeholder="Pesquisar por pergunta, resposta, ID, categoria ou capítulo..."
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setPagina(1);
          }}
        />

        <div className="quiz-filtros-selects">
          <div className="admin-filtros-grupo" role="group" aria-label="Filtrar por dificuldade">
            {[
              { id: 'todas', label: 'Todas' },
              { id: 'facil', label: 'Fácil' },
              { id: 'media', label: 'Média' },
              { id: 'dificil', label: 'Difícil' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`admin-filtro-pill ${filtroDificuldade === item.id ? 'selecionado' : ''}`}
                onClick={() => {
                  setFiltroDificuldade(item.id);
                  setPagina(1);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            className="admin-input admin-select quiz-filtro-select"
            aria-label="Filtrar por livro"
            value={filtroLivro}
            onChange={(e) => {
              setFiltroLivro(e.target.value);
              setPagina(1);
            }}
          >
            <option value="todos">Todos os livros</option>
            {livrosDisponiveis.map((num) => (
              <option key={num} value={String(num)}>
                Livro {num}
              </option>
            ))}
            <option value="sem_livro">Sem livro</option>
          </select>

          <select
            className="admin-input admin-select quiz-filtro-select"
            aria-label="Filtrar por categoria"
            value={filtroCategoria}
            onChange={(e) => {
              setFiltroCategoria(e.target.value);
              setPagina(1);
            }}
          >
            <option value="todas">Todas categorias</option>
            {categoriasDisponiveis.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="quiz-resultado-meta">
        <span>
          Exibindo <strong>{perguntasPagina.length}</strong> de{' '}
          <strong>{perguntasFiltradas.length}</strong>{' '}
          {perguntasFiltradas.length === 1 ? 'pergunta encontrada' : 'perguntas encontradas'}
        </span>
        {(busca || filtroDificuldade !== 'todas' || filtroLivro !== 'todos' || filtroCategoria !== 'todas') && (
          <button
            type="button"
            className="btn-admin-link"
            onClick={() => {
              setBusca('');
              setFiltroDificuldade('todas');
              setFiltroLivro('todos');
              setFiltroCategoria('todas');
              setPagina(1);
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Lista de Perguntas */}
      {perguntasPagina.length === 0 ? (
        <div className="admin-punicoes-vazio">
          {listaPerguntas.length === 0
            ? 'Nenhuma pergunta sincronizada ainda. Aguarde a conexão do MidiriBOT ou clique em "+ Nova Pergunta".'
            : 'Nenhuma pergunta encontrada com esses filtros.'}
        </div>
      ) : (
        <div className="quiz-lista">
          {perguntasPagina.map((item) => (
            <article key={item.id} className="quiz-card">
              <div className="quiz-card-topo">
                <div className="quiz-card-badges">
                  <span className="quiz-id-badge">{item.id}</span>
                  <span className={`quiz-diff-pill diff-${item.difficulty || 'media'}`}>
                    {DIFICULDADE_LABEL[item.difficulty] || 'Média'}
                  </span>
                  {item.book !== null && item.book !== undefined && (
                    <span className="pill-meta">Livro {item.book}</span>
                  )}
                  {item.category && <span className="pill-meta">{item.category}</span>}
                  {item.chapter && <span className="pill-meta">{item.chapter}</span>}
                </div>

                <div className="quiz-card-acoes">
                  <button
                    type="button"
                    className="btn-field-mini"
                    onClick={() => abrirEdicao(item)}
                    disabled={salvando || excluindoId === item.id}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn-field-mini danger"
                    onClick={() => setPerguntaParaExcluir(item)}
                    disabled={salvando || excluindoId === item.id || !botConnected}
                  >
                    {excluindoId === item.id ? 'Removendo...' : 'Excluir'}
                  </button>
                </div>
              </div>

              <p className="quiz-card-enunciado">{item.question}</p>

              <div className="quiz-respostas-chips">
                <span className="quiz-respostas-label">Respostas aceitas:</span>
                {(item.answers || []).map((ans, idx) => (
                  <span key={`${item.id}-a-${idx}`} className="quiz-resposta-chip">
                    {ans}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Paginação */}
      {totalPaginas > 1 && (
        <div className="quiz-paginacao" aria-label="Paginação de perguntas do quiz">
          <button
            type="button"
            className="btn-admin-secundario"
            disabled={paginaSegura <= 1}
            onClick={() => setPagina((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span className="quiz-paginacao-info">
            Página <strong>{paginaSegura}</strong> de <strong>{totalPaginas}</strong>
          </span>
          <button
            type="button"
            className="btn-admin-secundario"
            disabled={paginaSegura >= totalPaginas}
            onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
          >
            Próxima
          </button>
        </div>
      )}

      {/* Modal de confirmação de exclusão */}
      {perguntaParaExcluir && (() => {
        const modalExcluir = (
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-excluir-quiz-titulo"
            onClick={() => setPerguntaParaExcluir(null)}
          >
            <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
              <span className="pill-punicao ban">Excluir pergunta do quiz</span>
              <h3 id="modal-excluir-quiz-titulo">
                Remover a pergunta {perguntaParaExcluir.id}?
              </h3>
              <p className="quiz-modal-preview">&ldquo;{perguntaParaExcluir.question}&rdquo;</p>
              <p>
                Esta ação remove a pergunta diretamente de <code>quiz_questions.json</code> no
                MidiriBOT e não pode ser desfeita.
              </p>
              <div className="admin-modal-acoes">
                <button
                  type="button"
                  className="btn-admin-secundario"
                  onClick={() => setPerguntaParaExcluir(null)}
                >
                  Cancelar
                </button>
                <button type="button" className="btn-admin-sair" onClick={confirmarExclusao}>
                  Sim, excluir pergunta
                </button>
              </div>
            </div>
          </div>
        );
        const portalTarget =
          typeof document !== 'undefined' ? document.getElementById('midiri-overlay-root') : null;
        return portalTarget ? createPortal(modalExcluir, portalTarget) : modalExcluir;
      })()}
    </section>
  );
}
