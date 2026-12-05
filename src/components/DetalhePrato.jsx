import { useEffect, useState } from 'react'
import { formatarPreco } from '../lib/supabase'

// Ficha do prato: foto, descrição, botão de 3D/AR e, quando a pessoa está numa mesa,
// quantidade + observação para colocar no pedido.
export default function DetalhePrato({ prato, podePedir, onVer3D, onAdicionar, onFechar }) {
  const [quantidade, setQuantidade] = useState(1)
  const [observacao, setObservacao] = useState('')
  const tem3d = Boolean(prato.modelo_glb_url)

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar()
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [onFechar])

  const adicionar = (e) => {
    e.preventDefault()
    onAdicionar(prato, quantidade, observacao)
  }

  return (
    <div className="guia-fundo" role="dialog" aria-modal="true" aria-label={prato.nome} onClick={onFechar}>
      <form className="guia detalhe" onClick={(e) => e.stopPropagation()} onSubmit={adicionar}>
        <div className="guia-topo">
          <h2>{prato.nome}</h2>
          <button type="button" className="btn-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </div>

        {prato.imagem_url ? (
          <img className="detalhe-foto" src={prato.imagem_url} alt={prato.nome} />
        ) : tem3d ? (
          <model-viewer
            className="detalhe-foto"
            src={prato.modelo_glb_url}
            alt={`Modelo 3D de ${prato.nome}`}
            auto-rotate
            interaction-prompt="none"
            environment-image="neutral"
            style={{ pointerEvents: 'none' }}
          />
        ) : null}

        {prato.descricao && <p className="detalhe-desc">{prato.descricao}</p>}
        <p className="preco detalhe-preco">{formatarPreco(prato.preco)}</p>

        {tem3d && (
          <button type="button" className="btn ver3d" onClick={() => onVer3D(prato)}>
            <span className="tag3d">3D</span> Ver em 3D e na minha mesa
          </button>
        )}

        {podePedir && (
          <>
            <label className="detalhe-obs">
              Observação (opcional)
              <textarea rows={2} maxLength={200} placeholder="Ex.: sem cebola, ponto da carne…"
                value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </label>
            <div className="detalhe-acoes">
              <div className="contador" aria-label="Quantidade">
                <button type="button" onClick={() => setQuantidade((q) => Math.max(1, q - 1))} aria-label="Menos um">−</button>
                <span aria-live="polite">{quantidade}</span>
                <button type="button" onClick={() => setQuantidade((q) => Math.min(50, q + 1))} aria-label="Mais um">+</button>
              </div>
              <button className="btn primario adicionar">
                Adicionar · {formatarPreco(Number(prato.preco) * quantidade)}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
