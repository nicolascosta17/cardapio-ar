# Cardápio AR 🍽️📱

Cardápio web para restaurantes onde o cliente vê o prato em **3D** e, pelo celular, **em cima da própria mesa** (realidade aumentada) — sem instalar app.

- **Front:** React + Vite + [`<model-viewer>`](https://modelviewer.dev) (Google)
- **Banco e arquivos:** Supabase (projeto `cardapio-ar`, região São Paulo)
- **Hospedagem:** Netlify (já configurado em `netlify.toml`)

## Rotas
| Rota | O que é |
|---|---|
| `/` | Página inicial da plataforma |
| `/nome-da-loja` | Cardápio público de cada loja |
| `/nome-da-loja?mesa=CODIGO` | Link do QR code de cada mesa: libera o carrinho e o envio do pedido |
| `/admin/login` | Login do administrador |
| `/admin` | Painel protegido para cadastrar pratos, fotos e modelos 3D |

## Rodar no computador
```bash
npm install
npm run dev
```
Abra o endereço "Network" que aparece no terminal pelo celular (mesmo Wi-Fi) para testar. O AR de verdade precisa de **HTTPS**, então teste a câmera depois de publicar no Netlify.

## Várias lojas (plataforma)
- **Dono da plataforma** (tabela `admins`): no `/admin`, aba **Lojas**, cadastra cada empresa (nome, endereço e e-mail do responsável). O sistema gera um **link de acesso** para mandar pelo WhatsApp; o responsável cria a própria senha por ele.
- **Responsável da loja** (tabela `loja_membros`): entra no mesmo `/admin` e só vê/edita os pratos da própria loja.
- A criação de usuários roda na Edge Function `supabase/functions/gestao-lojas` (usa a chave secreta só no servidor e confere se quem chama é o dono da plataforma).

## Pedidos pela mesa
1. No `/admin`, aba **Mesas**, cadastre as mesas (uma por vez ou um intervalo, como `1-20`) e clique em **Imprimir QR codes**.
2. O cliente escaneia o QR da mesa, abre um prato, escolhe quantidade e observação, e envia o pedido pela barra "Ver pedido". Ele acompanha a situação (recebido → preparando → pronto → entregue) no topo do cardápio.
3. A cozinha ou o garçom deixa a aba **Pedidos** aberta: os pedidos chegam em tempo real, com um bipe, e cada um tem botões para avançar o status ou cancelar.
- Sem `?mesa=` no link, o cardápio funciona só para ver os pratos (sem carrinho).
- O pedido é criado pela função `criar_pedido` no banco: ela confere a mesa e os pratos e recalcula o total no servidor; ninguém consegue mudar o preço pelo navegador. Há um limite de 10 pedidos por mesa a cada 10 minutos.
- Clientes não leem a tabela de pedidos; só acompanham o próprio pedido pelo id (função `status_pedido`).

## Criar o primeiro administrador
1. No Supabase: **Authentication → Users → Add user** (e-mail + senha, marque "Auto confirm").
2. No **SQL Editor**, rode:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'seu@email.com';
   ```
3. Entre em `/admin/login` com esse e-mail e senha.
4. Recomendado: em **Authentication → Sign In / Providers → Email**, desative "Allow new users to sign up" (só você cria usuários).

## Como gerar o modelo 3D de um prato
1. Escaneie com um app de fotogrametria (Polycam, Luma AI, RealityScan ou Reality Composer no iPhone). Luz uniforme, sem reflexo, prato numa base giratória, 40–80 fotos ao redor.
2. Exporte em **.glb** (obrigatório) e, se possível, **.usdz** (melhor no iPhone; sem ele o model-viewer converte o .glb sozinho).
3. Deixe o arquivo leve: até ~5 MB. Dá para comprimir em https://gltf.report ou com `npx @gltf-transform/cli optimize prato.glb prato-otimizado.glb`.
4. Confira a **escala em metros** (um prato real tem ~0,27 m) — é ela que faz o prato aparecer no tamanho certo na mesa.
5. Envie pelo `/admin`.

## Login com e-mail ou nome de usuário
- Cada pessoa pode ter um nome de usuário (`public.perfis`), definido por ela mesma em "Meu usuário" no painel, ou já na hora de cadastrar a loja/gerar um link de acesso.
- Em `/admin/login`, o campo aceita e-mail ou nome de usuário; quando é um nome de usuário, a Edge Function `resolver-login` descobre o e-mail correspondente (sem exigir login) para então entrar normalmente. Essa função tem limite de tentativas por IP para não virar uma forma de descobrir nomes de usuário cadastrados.

## Segurança
- A chave `sb_publishable_...` é pública por natureza; a proteção vem das regras **RLS**:
  - qualquer pessoa só **lê** pratos ativos;
  - só usuários na tabela `admins` criam/editam/apagam pratos e arquivos;
  - cada pessoa só lê/edita o próprio nome de usuário em `public.perfis`.
- O painel valida a sessão no servidor (`getUser`), sai sozinho após 30 min parado, bloqueia o login por 5 min após 5 senhas erradas e não é indexado por buscadores.
- O código do admin é carregado à parte; o cliente do cardápio nunca o baixa.
- Uploads aceitam só imagens (até 5 MB) e .glb/.usdz (até 30 MB).
- Nunca coloque a chave `service_role`/secret no front.

## Estrutura
```
src/
  main.jsx                 rotas
  lib/supabase.js          cliente + upload de arquivos
  lib/pedidos.js           carrinho, envio e acompanhamento de pedidos
  pages/Cardapio.jsx       cardápio público
  components/DetalhePrato.jsx     ficha do prato (quantidade, observação, 3D)
  components/Carrinho.jsx         barra e revisão do pedido
  components/MeusPedidos.jsx      situação dos pedidos do cliente
  components/Visualizador3D.jsx   3D + botão "Ver na minha mesa"
  admin/                   login, pratos (Painel), Pedidos (cozinha), Mesas (QR codes), Lojas
supabase/migrations/       esquema do banco (todas já aplicadas)
```
