import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '../lib/supabase'

const linkDaMesa = (loja, mesa) => `${window.location.origin}/${loja.slug}?mesa=${mesa.codigo}`

function QrMesa({ loja, mesa }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    QRCode.toString(linkDaMesa(loja, mesa), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg)
  }, [loja, mesa])
  // O SVG é gerado aqui mesmo pela biblioteca, a partir do link da mesa
  return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
}

// Cadastro de mesas e QR codes para imprimir
export default function Mesas({ loja }) {
  const [mesas, setMesas] = useState([])
  const [numero, setNumero] = useState('')
  const [msg, setMsg] = useState('')
  const [salvando, setSalvando] = useState(false)

  const carregar = async () => {
    const { data, error } = await supabase.from('mesas').select('*').eq('loja_id', loja.id).order('created_at')
    if (error) setMsg('Erro: ' + error.message)
    else setMesas(data || [])
  }
  useEffect(() => { carregar(); setMsg('') }, [loja.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Aceita "12" ou um intervalo como "1-10" para criar várias de uma vez
  const adicionar = async (e) => {
    e.preventDefault()
    const texto = numero.trim()
    const intervalo = texto.match(/^(\d+)\s*-\s*(\d+)$/)
    let numeros = [texto]
    if (intervalo) {
      const [a, b] = [Number(intervalo[1]), Number(intervalo[2])]
      if (b < a || b - a > 99) { setMsg('Erro: use um intervalo de até 100 mesas, como 1-20.'); return }
      numeros = Array.from({ length: b - a + 1 }, (_, n) => String(a + n))
    }
    const existentes = new Set(mesas.map((m) => m.numero))
    const novas = numeros.filter((n) => n && !existentes.has(n))
    if (novas.length === 0) { setMsg('Erro: essas mesas já existem.'); return }
    setSalvando(true)
    const { error } = await supabase.from('mesas').insert(novas.map((n) => ({ loja_id: loja.id, numero: n })))
    setSalvando(false)
    if (error) { setMsg('Erro: ' + error.message); return }
    setMsg(novas.length === 1 ? `Mesa ${novas[0]} criada.` : `${novas.length} mesas criadas.`)
    setNumero('')
    carregar()
  }

  const alternar = async (m) => {
    await supabase.from('mesas').update({ ativo: !m.ativo }).eq('id', m.id)
    carregar()
  }
  const apagar = async (m) => {
    if (!window.confirm(`Apagar a mesa ${m.numero}? O QR code impresso deixa de funcionar.`)) return
    const { error } = await supabase.from('mesas').delete().eq('id', m.id)
    if (error) setMsg('Erro: ' + error.message)
    carregar()
  }

  return (
    <>
      <form onSubmit={adicionar} className="form card-form nao-imprimir">
        <h2>Mesas e QR codes</h2>
        <p className="email">Cada mesa tem um QR code próprio. O cliente escaneia, escolhe os pratos e o pedido chega na aba Pedidos com o número da mesa.</p>
        <div className="linha">
          <label>Número da mesa (ou intervalo, ex.: 1-20)<input value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={20} required /></label>
        </div>
        {msg && <p className={msg.startsWith('Erro') ? 'erro' : 'ok'}>{msg}</p>}
        <div className="linha">
          <button className="btn primario" disabled={salvando}>{salvando ? 'Criando…' : 'Adicionar'}</button>
          {mesas.length > 0 && <button type="button" className="btn" onClick={() => window.print()}>Imprimir QR codes</button>}
        </div>
      </form>

      <ul className="grade-mesas">
        {mesas.map((m) => (
          <li key={m.id} className={m.ativo ? 'cartao-mesa' : 'cartao-mesa inativo'}>
            <QrMesa loja={loja} mesa={m} />
            <strong>Mesa {m.numero}</strong>
            <small className="imprimir-so">{loja.nome} · aponte a câmera para ver o cardápio e pedir</small>
            <div className="linha nao-imprimir">
              <a className="btn" href={linkDaMesa(loja, m)} target="_blank" rel="noreferrer">Abrir</a>
              <button className="btn" onClick={() => alternar(m)}>{m.ativo ? 'Pausar' : 'Ativar'}</button>
              <button className="btn perigo" onClick={() => apagar(m)}>Apagar</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
