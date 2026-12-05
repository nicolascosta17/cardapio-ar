import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, formatarPreco } from '../lib/supabase'
import { STATUS, PROXIMO_STATUS } from '../lib/pedidos'

const ABERTOS = ['recebido', 'preparando', 'pronto']
const ROTULO_BOTAO = { recebido: 'Começar preparo', preparando: 'Marcar pronto', pronto: 'Marcar entregue' }

// Bipe curto quando chega pedido novo (o navegador só libera som depois de um toque na página)
function tocarAviso() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const osc = ctx.createOscillator()
    const vol = ctx.createGain()
    osc.frequency.value = 880
    vol.gain.setValueAtTime(0.2, ctx.currentTime)
    vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    osc.connect(vol).connect(ctx.destination)
    osc.start(); osc.stop(ctx.currentTime + 0.6)
  } catch { /* sem som */ }
}

const horario = (d) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const minutosDesde = (d) => Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000))

// Tela da cozinha/garçom: pedidos da loja chegam em tempo real
export default function Pedidos({ loja }) {
  const [pedidos, setPedidos] = useState([])
  const [verFechados, setVerFechados] = useState(false)
  const [erro, setErro] = useState('')
  const [conectado, setConectado] = useState(false)
  const conhecidos = useRef(new Set())
  const [, forcar] = useState(0)

  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - 12 * 3600 * 1000).toISOString()
    let q = supabase.from('pedidos')
      .select('id, numero, mesa_numero, nome_cliente, observacao, status, total, created_at, itens_pedido(id, nome, quantidade, preco_unitario, observacao)')
      .eq('loja_id', loja.id)
      .gte('created_at', desde)
      .order('created_at', { ascending: false })
    if (!verFechados) q = q.in('status', ABERTOS)
    const { data, error } = await q
    if (error) { setErro('Não foi possível carregar os pedidos.'); return }
    setErro('')
    const novos = (data || []).filter((p) => p.status === 'recebido' && !conhecidos.current.has(p.id))
    if (conhecidos.current.size > 0 && novos.length > 0) tocarAviso()
    data.forEach((p) => conhecidos.current.add(p.id))
    setPedidos(data || [])
  }, [loja.id, verFechados])

  useEffect(() => { conhecidos.current = new Set(); carregar() }, [carregar])

  // Tempo real: qualquer mudança em pedidos desta loja recarrega a lista
  useEffect(() => {
    const canal = supabase.channel(`pedidos-${loja.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos', filter: `loja_id=eq.${loja.id}` }, () => carregar())
      .subscribe((s) => setConectado(s === 'SUBSCRIBED'))
    // Rede de segurança caso o tempo real caia: recarrega a cada 30 s e atualiza os minutos
    const t = setInterval(() => { carregar(); forcar((n) => n + 1) }, 30000)
    return () => { supabase.removeChannel(canal); clearInterval(t) }
  }, [loja.id, carregar])

  const mudarStatus = async (p, status) => {
    if (status === 'cancelado' && !window.confirm(`Cancelar o pedido #${p.numero}?`)) return
    const { error } = await supabase.from('pedidos').update({ status }).eq('id', p.id)
    if (error) setErro('Não foi possível atualizar: ' + error.message)
    else carregar()
  }

  return (
    <section className="cozinha">
      <div className="cozinha-topo">
        <span className={conectado ? 'ao-vivo' : 'ao-vivo off'}>{conectado ? '● Ao vivo' : '○ Reconectando…'}</span>
        <label className="check"><input type="checkbox" checked={verFechados} onChange={(e) => setVerFechados(e.target.checked)} /> Mostrar entregues e cancelados</label>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {pedidos.length === 0 && !erro && <p className="status">Nenhum pedido aberto agora. Esta tela atualiza sozinha.</p>}

      <ul className="lista-pedidos">
        {pedidos.map((p) => (
          <li key={p.id} className={`pedido ${p.status}`}>
            <div className="pedido-topo">
              <h3>Mesa {p.mesa_numero || '?'} <small>#{p.numero}</small></h3>
              <span className={`selo-status ${p.status}`}>{STATUS[p.status]}</span>
            </div>
            <p className="pedido-meta">
              {horario(p.created_at)} · há {minutosDesde(p.created_at)} min{p.nome_cliente ? ` · ${p.nome_cliente}` : ''}
            </p>
            <ul className="pedido-itens">
              {p.itens_pedido.map((i) => (
                <li key={i.id}>
                  <strong>{i.quantidade}×</strong> {i.nome}
                  {i.observacao && <em> — {i.observacao}</em>}
                </li>
              ))}
            </ul>
            {p.observacao && <p className="pedido-obs">Obs.: {p.observacao}</p>}
            <div className="pedido-rodape">
              <span className="preco">{formatarPreco(p.total)}</span>
              {PROXIMO_STATUS[p.status] && (
                <div className="linha">
                  <button className="btn perigo" onClick={() => mudarStatus(p, 'cancelado')}>Cancelar</button>
                  <button className="btn primario" onClick={() => mudarStatus(p, PROXIMO_STATUS[p.status])}>{ROTULO_BOTAO[p.status]}</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
