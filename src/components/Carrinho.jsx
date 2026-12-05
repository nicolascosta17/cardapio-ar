import { useEffect, useState } from 'react'
import { formatarPreco } from '../lib/supabase'
import { enviarPedido } from '../lib/pedidos'

// Barra fixa com o total e a tela de revisão do pedido antes de enviar
export default function Carrinho({ carrinho, slug, mesa, onEnviado }) {
  const [aberto, setAberto] = useState(false)
  const [nome, setNome] = useState('')
  const [observacao, setObservacao] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!aberto) return
    const esc = (e) => e.key === 'Escape' && setAberto(false)
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [aberto])

  useEffect(() => { if (carrinho.quantidade === 0) setAberto(false) }, [carrinho.quantidade])

  if (carrinho.quantidade === 0) return null

  const enviar = async () => {
    setEnviando(true); setErro('')
    try {
      const pedido = await enviarPedido({ slug, codigoMesa: mesa.codigo, itens: carrinho.itens, nome, observacao })
      carrinho.limpar()
      setAberto(false); setNome(''); setObservacao('')
      onEnviado(pedido)
    } catch (e) {
      setErro(e.message || 'Não foi possível enviar o pedido. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <button className="barra-carrinho" onClick={() => setAberto(true)}>
        <span className="barra-qtd">{carrinho.quantidade}</span>
        Ver pedido
        <strong>{formatarPreco(carrinho.total)}</strong>
      </button>

      {aberto && (
        <div className="guia-fundo" role="dialog" aria-modal="true" aria-label="Seu pedido" onClick={() => setAberto(false)}>
          <div className="guia" onClick={(e) => e.stopPropagation()}>
            <div className="guia-topo">
              <h2>Seu pedido · Mesa {mesa.numero}</h2>
              <button className="btn-fechar" onClick={() => setAberto(false)} aria-label="Fechar">✕</button>
            </div>

            <ul className="itens-carrinho">
              {carrinho.itens.map((i) => (
                <li key={i.chave}>
                  <div>
                    <strong>{i.prato.nome}</strong>
                    {i.observacao && <small>{i.observacao}</small>}
                    <span className="preco">{formatarPreco(Number(i.prato.preco) * i.quantidade)}</span>
                  </div>
                  <div className="contador pequeno">
                    <button type="button" onClick={() => carrinho.mudarQuantidade(i.chave, -1)} aria-label={`Tirar um ${i.prato.nome}`}>−</button>
                    <span>{i.quantidade}</span>
                    <button type="button" onClick={() => carrinho.mudarQuantidade(i.chave, 1)} aria-label={`Mais um ${i.prato.nome}`}>+</button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="form">
              <label>Seu nome (opcional)<input maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
              <label>Observação do pedido (opcional)<textarea rows={2} maxLength={300} value={observacao} onChange={(e) => setObservacao(e.target.value)} /></label>
            </div>

            {erro && <p className="erro">{erro}</p>}
            <button className="btn primario guia-ok" onClick={enviar} disabled={enviando}>
              {enviando ? 'Enviando…' : `Enviar pedido · ${formatarPreco(carrinho.total)}`}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
