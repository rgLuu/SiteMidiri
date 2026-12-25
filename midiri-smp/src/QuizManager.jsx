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

function criarRascunhoDePergunta(item) {
  return {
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

function QuizFormFields({ draft, onChangeField, disabled = false }) {
  const respostasPreview = useMemo(
    () => extrairRespostasDoTexto(draft.answersText),
    [draft.answersText]
  );

  return (
    <>
      <div className="admin-campo">
        <span className="admin-campo-label">Enunciado da Pergunta *</span>
        <textarea
          className="admin-input admin-textarea"
          rows={3}
          maxLength={600}
          placeholder="Ex.: Qual é o nome completo do autor do Segredo de Vazio?"
          value={draft.question}
          disabled={disabled}
          onChange={(e) => onChangeField('question', e.target.value)}
        />
      </div>

      <div className="admin-campo">
        <span className="admin-campo-label">Respostas Aceitas (uma por linha) *</span>
        <textarea
          className="admin-input admin-textarea"
          rows={4}
          placeholder={'Ex.:\nAldric Shafianski\nAldric'}
          value={draft.answersText}
          disabled={disabled}
          onChange={(e) => onChangeField('answersText', e.target.value)}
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
            value={draft.difficulty}
            disabled={disabled}
            onChange={(e) => onChangeField('difficulty', e.target.value)}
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
            value={draft.book}
            disabled={disabled}
            onChange={(e) => onChangeField('book', e.target.value)}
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
            value={draft.category}
            disabled={disabled}
            onChange={(e) => onChangeField('category', e.target.value)}
          />
        </div>

        <div className="admin-campo">
          <span className="admin-campo-label">Capítulo (opcional)</span>
          <input
            type="text"
            className="admin-input"
            maxLength={120}
            placeholder="Ex.: Apresentação"
            value={draft.chapter}
            disabled={disabled}
            onChange={(e) => onChangeField('chapter', e.target.value)}
          />
        </div>

        <div className="admin-campo">
          <span className="admin-campo-label">ID da Pergunta (opcional)</span>
          <input
            type="text"
            className="admin-input"
            maxLength={48}
            placeholder="Automático se vazio (ex.: L1-150)"
            value={draft.id}
            disabled={disabled}
            onChange={(e) => onChangeField('id', e.target.value)}
          />
        </div>
      </div>

      <label className="embed-check-linha">
        <input
          type="checkbox"
          checked={Boolean(draft.caseSensitive)}
          disabled={disabled}
          onChange={(e) => onChangeField('caseSensitive', e.target.checked)}
        />
        <span>Marcar como sensível a maiúsculas/minúsculas (metadado)</span>
      </label>
    </>
  );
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

  // Estado independente para criação de nova pergunta (no topo)
  const [criandoNovo, setCriandoNovo] = useState(false);
  const [formNovo, setFormNovo] = useState(() => criarFormularioVazio());
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [erroNovo, setErroNovo] = useState('');

  // Estado independente por ID para múltiplas edições inline simultâneas
  const [rascunhosEdicao, setRascunhosEdicao] = useState({});
  const [salvandoPorId, setSalvandoPorId] = useState({});
  const [erroPorId, setErroPorId] = useState({});

  const [excluindoId, setExcluindoId] = useState('');
  const [perguntaParaExcluir, setPerguntaParaExcluir] = useState(null);
  const [exportando, setExportando] = useState(false);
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

  const qtdEmEdicao = Object.keys(rascunhosEdicao).length;

  const abrirNovaPergunta = () => {
    setFormNovo(criarFormularioVazio());
    setErroNovo('');
    setCriandoNovo(true);
    setFeedback(null);
  };

  const fecharNovaPergunta = () => {
    setCriandoNovo(false);
    setErroNovo('');
    setFormNovo(criarFormularioVazio());
  };

  const atualizarFormNovo = (campo, valor) => {
    setFormNovo((prev) => ({ ...prev, [campo]: valor }));
  };

  const abrirEdicaoInline = (item) => {
    const itemId = item.id;
    if (!itemId) return;
    setRascunhosEdicao((prev) => {
      if (prev[itemId]) return prev;
      return {
        ...prev,
        [itemId]: criarRascunhoDePergunta(item),
      };
    });
    setErroPorId((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const atualizarRascunhoEdicao = (originalId, campo, valor) => {
    setRascunhosEdicao((prev) => {
      const atual = prev[originalId];
      if (!atual) return prev;
      return {
        ...prev,
        [originalId]: { ...atual, [campo]: valor },
      };
    });
  };

  const cancelarEdicaoInline = (originalId) => {
    setRascunhosEdicao((prev) => {
      if (!prev[originalId]) return prev;
      const next = { ...prev };
      delete next[originalId];
      return next;
    });
    setErroPorId((prev) => {
      if (!prev[originalId]) return prev;
      const next = { ...prev };
      delete next[originalId];
      return next;
    });
  };

  const handleSalvarNovaPergunta = async (e) => {
    e.preventDefault();
    const enunciado = formNovo.question.trim();
    const respostas = extrairRespostasDoTexto(formNovo.answersText);
    if (!enunciado) {
      setErroNovo('Digite o enunciado da pergunta.');
      return;
    }
    if (respostas.length === 0) {
      setErroNovo('Informe pelo menos uma resposta aceita.');
      return;
    }

    setSalvandoNovo(true);
    setErroNovo('');
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/quiz/questions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: {
            id: formNovo.id.trim() || undefined,
            question: enunciado,
            answers: respostas,
            difficulty: formNovo.difficulty,
            book: formNovo.book.trim() ? Number(formNovo.book.trim()) : null,
            chapter: formNovo.chapter.trim(),
            category: formNovo.category.trim(),
            caseSensitive: formNovo.caseSensitive,
            answerType: formNovo.answerType.trim(),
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
      fecharNovaPergunta();
      setFeedback({
        tipo: 'ok',
        texto: `Pergunta "${data.question?.id || 'nova'}" adicionada ao quiz do bot!`,
      });
    } catch (err) {
      setErroNovo(err?.message || 'Erro ao salvar pergunta do quiz.');
    } finally {
      setSalvandoNovo(false);
    }
  };

  const handleSalvarEdicaoInline = async (originalId, e) => {
    e.preventDefault();
    const rascunho = rascunhosEdicao[originalId];
    if (!rascunho) return;

    const enunciado = rascunho.question.trim();
    const respostas = extrairRespostasDoTexto(rascunho.answersText);
    if (!enunciado) {
      setErroPorId((prev) => ({ ...prev, [originalId]: 'Digite o enunciado da pergunta.' }));
      return;
    }
    if (respostas.length === 0) {
      setErroPorId((prev) => ({ ...prev, [originalId]: 'Informe pelo menos uma resposta aceita.' }));
      return;
    }

    setSalvandoPorId((prev) => ({ ...prev, [originalId]: true }));
    setErroPorId((prev) => {
      if (!prev[originalId]) return prev;
      const next = { ...prev };
      delete next[originalId];
      return next;
    });
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/bot/quiz/questions', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalId,
          question: {
            id: rascunho.id.trim() || undefined,
            question: enunciado,
            answers: respostas,
            difficulty: rascunho.difficulty,
            book: rascunho.book.trim() ? Number(rascunho.book.trim()) : null,
            chapter: rascunho.chapter.trim(),
            category: rascunho.category.trim(),
            caseSensitive: rascunho.caseSensitive,
            answerType: rascunho.answerType.trim(),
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
      cancelarEdicaoInline(originalId);
      setFeedback({
        tipo: 'ok',
        texto: `Pergunta "${data.question?.id || rascunho.id || originalId}" atualizada no quiz do bot!`,
      });
    } catch (err) {
      setErroPorId((prev) => ({
        ...prev,
        [originalId]: err?.message || 'Erro ao salvar pergunta do quiz.',
      }));
    } finally {
      setSalvandoPorId((prev) => {
        if (!prev[originalId]) return prev;
        const next = { ...prev };
        delete next[originalId];
        return next;
      });
    }
  };

  const handleExportarJson = async () => {
    setExportando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/bot/quiz/questions/export', {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        let erroMsg = 'Não foi possível exportar as perguntas do quiz.';
        try {
          const data = await res.json();
          if (data?.error) erroMsg = data.error;
        } catch {
          // Mantém mensagem padrão se resposta não for JSON
        }
        throw new Error(erroMsg);
      }

      const textoJson = await res.text();
      let parsed;
      try {
        parsed = JSON.parse(textoJson);
      } catch {
        throw new Error('O arquivo retornado pelo servidor não é um JSON válido.');
      }

      if (!Array.isArray(parsed?.perguntas) || parsed.perguntas.length === 0) {
        throw new Error('Não há perguntas cadastradas para exportar.');
      }

      const disposition = res.headers.get('Content-Disposition') || '';
      const matchNome = disposition.match(/filename="([^"]+)"/i);
      let dataLocal;
      try {
        dataLocal = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
      } catch {
        dataLocal = new Date().toISOString().slice(0, 10);
      }
      const nomeArquivo = matchNome?.[1] || `perguntas_quiz_${dataLocal}.json`;

      const blob = new Blob([textoJson], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = nomeArquivo;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setFeedback({
        tipo: 'ok',
        texto: `Exportação concluída! ${parsed.perguntas.length} ${
          parsed.perguntas.length === 1 ? 'pergunta exportada' : 'perguntas exportadas'
        } em "${nomeArquivo}".`,
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao exportar perguntas do quiz.',
      });
    } finally {
      setExportando(false);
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
      cancelarEdicaoInline(targetId);
      setSalvandoPorId((prev) => {
        if (!prev[targetId]) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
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
      {/* Datalist único reutilizado pelo formulário de criação e por todos os editores inline */}
      <datalist id="quiz-categorias-datalist">
        {categoriasDisponiveis.map((cat) => (
          <option key={cat} value={cat} />
        ))}
      </datalist>

      <div className="admin-secao-topo">
        <div>
          <h2>Perguntas do Quiz</h2>
          <p>
            Consulte, adicione, edite ou remova perguntas do banco oficial do quiz do{' '}
            <strong>MidiriBOT</strong> (<code>data/quiz_questions.json</code>). As alterações passam
            a valer imediatamente na próxima partida.
          </p>
        </div>

        <div className="admin-form-acoes">
          <span className="pill-meta">{resumo.total} total</span>
          <span className="quiz-diff-pill diff-facil">{resumo.facil} fáceis</span>
          <span className="quiz-diff-pill diff-media">{resumo.media} médias</span>
          <span className="quiz-diff-pill diff-dificil">{resumo.dificil} difíceis</span>
          <button
            type="button"
            className="btn-admin-secundario"
            onClick={handleExportarJson}
            disabled={exportando}
            title="Baixar todas as perguntas cadastradas no quiz em formato .json"
          >
            {exportando ? 'Exportando...' : 'Exportar JSON'}
          </button>
          <button
            type="button"
            className="btn-admin-salvar"
            onClick={abrirNovaPergunta}
            disabled={salvandoNovo}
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

      {/* Formulário de Criação (no topo, independente das edições inline) */}
      {criandoNovo && (
        <form className="quiz-editor-card" onSubmit={handleSalvarNovaPergunta}>
          <div className="embed-grupo-header">
            <div>
              <h3>Adicionar nova pergunta ao Quiz</h3>
              <p className="admin-campo-desc">
                Informe o enunciado e cada variação aceita de resposta (uma por linha). O bot ignora
                acentos e pontuação final automaticamente.
              </p>
            </div>
            <button
              type="button"
              className="btn-admin-secundario"
              onClick={fecharNovaPergunta}
              disabled={salvandoNovo}
            >
              Cancelar
            </button>
          </div>

          {erroNovo && (
            <div className="admin-alerta-erro" role="alert">
              <span>{erroNovo}</span>
            </div>
          )}

          <QuizFormFields
            draft={formNovo}
            onChangeField={atualizarFormNovo}
            disabled={salvandoNovo}
          />

          <div className="quiz-editor-rodape">
            <span className="admin-campo-desc">Campos marcados com * são obrigatórios.</span>
            <div className="admin-form-acoes">
              <button
                type="button"
                className="btn-admin-secundario"
                onClick={fecharNovaPergunta}
                disabled={salvandoNovo}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn-admin-salvar"
                disabled={salvandoNovo || !botConnected}
              >
                {salvandoNovo ? 'Salvando no bot...' : 'Adicionar pergunta'}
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
        <div className="admin-form-acoes">
          <span>
            Exibindo <strong>{perguntasPagina.length}</strong> de{' '}
            <strong>{perguntasFiltradas.length}</strong>{' '}
            {perguntasFiltradas.length === 1 ? 'pergunta encontrada' : 'perguntas encontradas'}
          </span>
          {qtdEmEdicao > 0 && (
            <span className="pill-meta">
              {qtdEmEdicao === 1
                ? '1 pergunta em edição'
                : `${qtdEmEdicao} perguntas em edição`}
            </span>
          )}
        </div>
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

      {/* Lista de Perguntas com Edição Inline Múltipla */}
      {perguntasPagina.length === 0 ? (
        <div className="admin-punicoes-vazio">
          {listaPerguntas.length === 0
            ? 'Nenhuma pergunta sincronizada ainda. Aguarde a conexão do MidiriBOT ou clique em "+ Nova Pergunta".'
            : 'Nenhuma pergunta encontrada com esses filtros.'}
        </div>
      ) : (
        <div className="quiz-lista">
          {perguntasPagina.map((item) => {
            const rascunho = rascunhosEdicao[item.id];
            const editando = Boolean(rascunho);
            const salvandoItem = Boolean(salvandoPorId[item.id]);
            const erroItem = erroPorId[item.id] || '';
            const removendoItem = excluindoId === item.id;

            return (
              <article
                key={item.id}
                className={`quiz-card ${editando ? 'editando' : ''}`}
              >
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
                    {editando && <span className="pill-meta">Editando</span>}
                  </div>

                  <div className="quiz-card-acoes">
                    <button
                      type="button"
                      className="btn-field-mini"
                      onClick={() =>
                        editando ? cancelarEdicaoInline(item.id) : abrirEdicaoInline(item)
                      }
                      disabled={salvandoItem || removendoItem}
                    >
                      {editando ? 'Fechar edição' : 'Editar'}
                    </button>
                    <button
                      type="button"
                      className="btn-field-mini danger"
                      onClick={() => setPerguntaParaExcluir(item)}
                      disabled={salvandoItem || removendoItem || !botConnected}
                    >
                      {removendoItem ? 'Removendo...' : 'Excluir'}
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

                {editando && (
                  <form
                    className="quiz-inline-editor"
                    onSubmit={(e) => handleSalvarEdicaoInline(item.id, e)}
                    aria-label={`Editar pergunta ${item.id}`}
                  >
                    <div className="quiz-inline-editor-topo">
                      <strong>Editando pergunta {item.id}</strong>
                      <span className="admin-campo-desc">
                        O bot ignora acentos e pontuação final automaticamente.
                      </span>
                    </div>

                    {erroItem && (
                      <div className="admin-alerta-erro" role="alert">
                        <span>{erroItem}</span>
                      </div>
                    )}

                    <QuizFormFields
                      draft={rascunho}
                      onChangeField={(campo, valor) =>
                        atualizarRascunhoEdicao(item.id, campo, valor)
                      }
                      disabled={salvandoItem}
                    />

                    <div className="quiz-editor-rodape">
                      <span className="admin-campo-desc">
                        Campos marcados com * são obrigatórios.
                      </span>
                      <div className="admin-form-acoes">
                        <button
                          type="button"
                          className="btn-admin-secundario"
                          onClick={() => cancelarEdicaoInline(item.id)}
                          disabled={salvandoItem}
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="btn-admin-salvar"
                          disabled={salvandoItem || !botConnected}
                        >
                          {salvandoItem ? 'Salvando...' : 'Salvar'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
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
                Esta ação remove a pergunta diretamente do banco do quiz no MidiriBOT e não pode ser
                desfeita.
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
