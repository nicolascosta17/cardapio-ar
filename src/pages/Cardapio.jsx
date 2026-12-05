import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { supabase, formatarPreco } from '../lib/supabase'
import { buscarMesa, useCarrinho } from '../lib/pedidos'
import Visualizador3D from '../components/Visualizador3D'
import DetalhePrato from '../components/DetalhePrato'
import Carrinho from '../components/Carrinho'
import MeusPedidos from '../components/MeusPedidos'

export default function Cardapio() {
  const { slug } = useParams()
  const [loja, setLoja] = useState(null)
  const [pratos, setPratos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [categoria, setCategoria] = useState('Todos')
  const [aberto, setAberto] = useState(null) // prato aberto em 3D
  const [detalhe, setDetalhe] = useState(null) // ficha do prato
  const [aviso, setAviso] = useState('')

  // Mesa vem do QR code: /nome-da-loja?mesa=CODIGO. Fica guardada para não se perder ao recarregar.
  const [params] = useSearchParams()
  const [mesa, setMesa] = useState(null)
  const carrinho = useCarrinho(slug)
  useEffect(() => {
    const chave = `mesa:${slug}`
    let codigo = params.get('mesa')
    if (!codigo) try { codigo = sessionStorage.getItem(chave) } catch { /* ignora */ }
    let ativo = true
    buscarMesa(slug, codigo).then((numero) => {
      if (!ativo) return
      if (numero) {
        setMesa({ codigo, numero })
        try { sessionStorage.setItem(chave, codigo) } catch { /* ignora */ }
      } else setMesa(null)
    })
    return () => { ativo = false }
  }, [slug, params])

  const adicionar = (prato, quantidade, observacao) => {
    carrinho.adicionar(prato, quantidade, observacao)
    setDetalhe(null)
    setAviso(`${quantidade}× ${prato.nome} no pedido`)
    setTimeout(() => setAviso(''), 2500)
  }
  const pedidoEnviado = (pedido) => {
    window.dispatchEvent(new CustomEvent('pedido-enviado', { detail: pedido.id }))
    setAviso(`Pedido #${pedido.numero} enviado para a cozinha!`)
    setTimeout(() => setAviso(''), 4000)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    let ativo = true
    setCarregando(true); setErro(''); setLoja(null); setPratos([]); setCategoria('Todos')
    ;(async () => {
      const buscarLoja = () => supabase.from('lojas').select('id, nome, slug, logo_url').eq('slug', slug).eq('ativo', true).maybeSingle()
      let { data: l, error: e1 } = await buscarLoja()
      if (e1) ({ data: l, error: e1 } = await buscarLoja()) // tenta de novo uma vez
      if (!ativo) return
      if (e1) { setErro('Não foi possível carregar o cardápio.'); setCarregando(false); return }
      if (!l) { setErro('nao-encontrada'); setCarregando(false); return }
      setLoja(l)
      document.title = `${l.nome} · Cardápio 3D`
      const { data, error } = await supabase.from('pratos').select('*')
        .eq('loja_id', l.id).eq('ativo', true).order('categoria').order('ordem')
      if (!ativo) return
      if (error) setErro('Não foi possível carregar o cardápio.')
      else setPratos(data)
      setCarregando(false)
    })()
    return () => { ativo = false }
  }, [slug])

  const categorias = useMemo(
    () => ['Todos', ...new Set(pratos.map((p) => p.categoria))],
    [pratos]
  )
  const visiveis = categoria === 'Todos' ? pratos : pratos.filter((p) => p.categoria === categoria)

  return (
    <main className="cardapio">
      <header className="hero">
        <p className="sobre">Cardápio em realidade aumentada</p>
        <div className="hero-marca">
          {loja?.logo_url && <img className="hero-logo" src={loja.logo_url} alt={'Logo de ' + loja.nome} />}
          <h1>{loja?.nome || ' '}</h1>
        </div>
        <p>Toque em um prato com <span className="tag3d">3D</span> para vê-lo de todos os ângulos — e em cima da sua mesa.</p>
        {mesa && <p className="mesa-atual">Mesa {mesa.numero} · escolha os pratos e envie o pedido por aqui</p>}
      </header>

      <MeusPedidos slug={slug} />

      {categorias.length > 1 && (
        <nav className="filtros" aria-label="Categorias do cardápio">
          {categorias.map((c) => (
            <button type="button" key={c} className={c === categoria ? 'ativo' : ''}
              aria-pressed={c === categoria} onClick={() => setCategoria(c)}>
              {c}
            </button>
          ))}
        </nav>
      )}

      {carregando && <p className="status">Carregando…</p>}
      {erro === 'nao-encontrada' ? (
        <p className="status">Cardápio não encontrado. <Link to="/">Voltar</Link></p>
      ) : erro && <p className="status erro">{erro}</p>}

      {!carregando && !erro && pratos.length === 0 && (
        <p className="status">O cardápio desta loja está sendo preparado. Volte em breve!</p>
      )}

      <ul className="lista">
        {visiveis.map((p) => {
          const tem3d = Boolean(p.modelo_glb_url)
          return (
            <li key={p.id}>
              <button className="card" onClick={() => setDetalhe(p)}>
                <div className="thumb">
                  {p.imagem_url ? (
                    <img src={p.imagem_url} alt="" loading="lazy" />
                  ) : tem3d ? (
                    <model-viewer
                      src={p.modelo_glb_url}
                      alt={`Modelo 3D giratório de ${p.nome}`}
                      reveal="auto"
                      loading="lazy"
                      auto-rotate
                      auto-rotate-delay="0"
                      rotation-per-second="20deg"
                      interaction-prompt="none"
                      style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
                    />
                  ) : (
                    <span className="sem-foto">🍽️</span>
                  )}
                  {tem3d && <span className="tag3d flutuante">3D · AR</span>}
                </div>
                <div className="info">
                  <h3>{p.nome}</h3>
                  {p.descricao && <p>{p.descricao}</p>}
                  <span className="preco">{formatarPreco(p.preco)}</span>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      {detalhe && (
        <DetalhePrato
          prato={detalhe}
          podePedir={Boolean(mesa)}
          onVer3D={(p) => setAberto(p)}
          onAdicionar={adicionar}
          onFechar={() => setDetalhe(null)}
        />
      )}
      {aberto && <Visualizador3D prato={aberto} onFechar={() => setAberto(null)} />}
      {mesa && <Carrinho carrinho={carrinho} slug={slug} mesa={mesa} onEnviado={pedidoEnviado} />}
      {aviso && <p className="aviso" role="status">{aviso}</p>}
    </main>
  )
}
