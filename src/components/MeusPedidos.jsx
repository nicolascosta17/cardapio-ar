import { useEffect, useState } from 'react'
import { formatarPreco } from '../lib/supabase'
import { consultarPedido, STATUS } from '../lib/pedidos'

const ETAPAS = ['recebido', 'preparando', 'pronto', 'entregue']

// Mostra ao cliente a situação dos pedidos feitos neste celular (atualiza a cada 10 s)
export default function MeusPedidos({ slug }) {
  const chave = `pedidos:${slug}`
  const [ids, setIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem(chave)) || [] } catch { return [] }
  })
  const [pedidos, setPedidos] = useState({})

  // Outros componentes avisam quando um pedido novo é enviado
  useEffect(() => {
    const novo = (e) => setIds((atual) => [e.detail, ...atual.filter((x) => x !== e.detail)].slice(0, 5))
    window.addEventListener('pedido-enviado', novo)
    return () => window.removeEventListener('pedido-enviado', novo)
  }, [])
  useEffect(() => { try { localStorage.setItem(chave, JSON.stringify(ids)) } catch { /* ignora */ } }, [chave, ids])

  useEffect(() => {
    if (ids.length === 0) return
    let ativo = true
    const atualizar = async () => {
      const lista = await Promise.all(ids.map((id) => consultarPedido(id).catch(() => null)))
      if (!ativo) return
      const mapa = {}
      lista.forEach((p, n) => { if (p) mapa[ids[n]] = p })
      setPedidos(mapa)
    }
    atualizar()
    const t = setInterval(atualizar, 10000)
    return () => { ativo = false; clearInterval(t) }
  }, [ids])

  // Só mostra pedidos das últimas 6 horas que ainda existem
  const visiveis = ids
    .map((id) => pedidos[id])
    .filter((p) => p && Date.now() - new Date(p.created_at).getTime() < 6 * 3600 * 1000)
  if (visiveis.length === 0) return null

  return (
    <section className="meus-pedidos" aria-live="polite">
      <h2>Seus pedidos</h2>
      {visiveis.map((p) => (
        <div key={p.id} className={`pedido-cliente ${p.status}`}>
          <div className="linha-pedido">
            <strong>Pedido #{p.numero}</strong>
            <span>{formatarPreco(p.total)}</span>
          </div>
          {p.status === 'cancelado' ? (
            <p className="erro">Cancelado pelo restaurante. Fale com o garçom.</p>
          ) : (
            <ol className="etapas">
              {ETAPAS.map((e) => (
                <li key={e} className={ETAPAS.indexOf(e) <= ETAPAS.indexOf(p.status) ? 'feita' : ''}>{STATUS[e]}</li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </section>
  )
}
