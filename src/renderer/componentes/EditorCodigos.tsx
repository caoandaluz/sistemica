import { useEffect, useMemo, useState } from 'react';
import type { CodigoInfo } from '../../compartilhado/tipos';
import { normalizar } from '../tabela/colunas';

export const AVISO_MODO_ADMIN = 'Ligue o modo administrador em Configurações para editar códigos.';

type Props = {
  codigos: CodigoInfo[];
  marcados: Set<string>;
  somenteLeitura: boolean;
  aoAplicar: (marcados: Set<string>) => void;
  aoAbrirFicha?: () => void;
};

function iguais(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

/** Lista de códigos com procura e caixas de marcar, agrupada por supercategoria. Usada pelas Tarefas 8 e 9. */
export function EditorCodigos({ codigos, marcados, somenteLeitura, aoAplicar, aoAbrirFicha }: Props) {
  const [rascunho, setRascunho] = useState<Set<string>>(() => new Set(marcados));
  const [procura, setProcura] = useState('');
  useEffect(() => setRascunho(new Set(marcados)), [marcados]);

  const grupos = useMemo(() => {
    const termo = normalizar(procura.trim());
    const ativos = codigos
      .filter((c) => c.ativo || marcados.has(c.id))
      .filter((c) => termo === '' || normalizar(c.nome).includes(termo) || normalizar(c.supercategoria).includes(termo))
      .sort((a, b) => a.ordem - b.ordem);
    const porSuper = new Map<string, CodigoInfo[]>();
    for (const c of ativos) porSuper.set(c.supercategoria, [...(porSuper.get(c.supercategoria) ?? []), c]);
    return [...porSuper];
  }, [codigos, procura, marcados]);

  const alternar = (id: string) => {
    if (somenteLeitura) return;
    setRascunho((r) => {
      const n = new Set(r);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  };

  return (
    <div className="editor-codigos" data-testid="editor-codigos">
      {somenteLeitura && (
        <p className="editor-aviso" role="note">
          {AVISO_MODO_ADMIN}
        </p>
      )}
      <input
        type="text"
        className="editor-procura"
        placeholder="Procurar código"
        aria-label="Procurar código"
        value={procura}
        onChange={(e) => setProcura(e.target.value)}
      />
      <div className="editor-lista">
        {grupos.length === 0 && <p className="suave">Nenhum código encontrado.</p>}
        {grupos.map(([super_, itens]) => (
          <fieldset key={super_} className="editor-grupo">
            <legend>{super_}</legend>
            {itens.map((c) => (
              <label key={c.id} className="editor-item">
                <input type="checkbox" checked={rascunho.has(c.id)} disabled={somenteLeitura} onChange={() => alternar(c.id)} />
                <span>{c.nome}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="editor-rodape">
        {aoAbrirFicha && (
          <button type="button" className="botao" onClick={aoAbrirFicha}>
            Abrir na ficha
          </button>
        )}
        {!somenteLeitura && (
          <button type="button" className="botao botao-principal" disabled={iguais(rascunho, marcados)} onClick={() => aoAplicar(new Set(rascunho))}>
            Aplicar
          </button>
        )}
      </div>
    </div>
  );
}
