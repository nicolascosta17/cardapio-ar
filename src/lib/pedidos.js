import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

// Situações de um pedido, na ordem em que acontecem
export const STATUS = {
  recebido: 'Recebido',
  preparando: 'Preparando',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelado: 'Cancelado'
}
export const PROXIMO_STATUS = { recebido: 'preparando', preparando: 'pronto', pronto: 'entregue' }

// Confere no servidor se o código da mesa (do QR code) é desta loja.
// Devolve o número da mesa ou null.
export async function buscarMesa(slug, codigo) {
  if (!codigo) return null
  const { data, error } = await supabase.rpc('mesa_da_loja', { p_slug: slug, p_codigo: codigo })
  if (error) return null
  return data || null
}

// Envia o pedido. O servidor confere os pratos e recalcula o total.
export async function enviarPedido({ slug, codigoMesa, itens, nome, observacao }) {
  const { data, error } = await supabase.rpc('criar_pedido', {
    p_slug: slug,
    p_codigo_mesa: codigoMesa,
    p_itens: itens.map((i) => ({ prato_id: i.prato.id, quantidade: i.quantidade, observacao: i.observacao || null })),
    p_nome: nome || null,
    p_observacao: observacao || null
  })
  if (error) throw new Error(error.message)
  return data // { id, numero, total }
}

export async function consultarPedido(id) {
  const { data, error } = await supabase.rpc('status_pedido', { p_id: id })
  if (error) throw error
  return Array.isArray(data) ? data[0] : data
}

// Carrinho guardado no próprio celular, separado por loja
export function useCarrinho(slug) {
  const chave = `carrinho:${slug}`
  const [itens, setItens] = useState(() => {
    try { return JSON.parse(localStorage.getItem(chave)) || [] } catch { return [] }
  })
  useEffect(() => {
    try { localStorage.setItem(chave, JSON.stringify(itens)) } catch { /* ignora */ }
  }, [chave, itens])

  const adicionar = useCallback((prato, quantidade, observacao) => {
    setItens((atual) => {
      const obs = (observacao || '').trim()
      const igual = atual.findIndex((i) => i.prato.id === prato.id && (i.observacao || '') === obs)
      if (igual >= 0) {
        const novo = [...atual]
        novo[igual] = { ...novo[igual], quantidade: Math.min(50, novo[igual].quantidade + quantidade) }
        return novo
      }
      const { id, nome, preco, imagem_url } = prato
      return [...atual, { chave: crypto.randomUUID(), prato: { id, nome, preco, imagem_url }, quantidade, observacao: obs }]
    })
  }, [])
  const mudarQuantidade = useCallback((chaveItem, delta) => {
    setItens((atual) => atual
      .map((i) => (i.chave === chaveItem ? { ...i, quantidade: Math.min(50, i.quantidade + delta) } : i))
      .filter((i) => i.quantidade > 0))
  }, [])
  const limpar = useCallback(() => setItens([]), [])

  const total = itens.reduce((s, i) => s + Number(i.prato.preco) * i.quantidade, 0)
  const quantidade = itens.reduce((s, i) => s + i.quantidade, 0)
  return { itens, adicionar, mudarQuantidade, limpar, total, quantidade }
}
