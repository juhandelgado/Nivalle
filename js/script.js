// NIVALLE — catálogo interativo, galeria, zoom, recomendações e sacola.

// 1. CATÁLOGO DE PRODUTOS
// Os produtos agora são carregados exclusivamente da tabela public.produtos no Supabase.
// O array permanece o mesmo para que window.NivalleProdutos e as funções da loja
// continuem compartilhando a lista atualizada.
const produtos = [];
window.NivalleProdutos = produtos;

// 2. ESTADO DA INTERFACE
// Variáveis que guardam a categoria, os filtros, a sacola e o produto selecionado.
let categoriaAtual = "Todos";
let filtroPrecoAtual = "todos";
let produtoDetalheAtual = null;
let sacola = [];
let ultimoPedido = null;
let indiceFotoDetalhe = 0;
let zoomAtivo = false;
const imagensAtuais = {};

const formatarPreco = valor => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Notificações dentro do site, substituindo as caixas nativas do navegador.
function mostrarNotificacao(mensagem, tipo) {
  let container = document.getElementById("notificacoesNivalle");
  if (!container) {
    container = document.createElement("div");
    container.id = "notificacoesNivalle";
    container.className = "notificacoes-nivalle";
    container.setAttribute("aria-live", "polite");
    container.setAttribute("aria-atomic", "false");
    document.body.appendChild(container);
  }

  const texto = String(mensagem || "Ocorreu uma situação inesperada.");
  const tipoDetectado = tipo || (/salv[oa]|sucesso|obrigado|pedido nº/i.test(texto)
    ? "sucesso"
    : (/não foi possível|erro|falha|inválid|não apareceu|não foi/i.test(texto) ? "erro" : "info"));
  const aviso = document.createElement("div");
  aviso.className = `notificacao-nivalle notificacao-${tipoDetectado}`;
  aviso.setAttribute("role", tipoDetectado === "erro" ? "alert" : "status");

  const icone = document.createElement("span");
  icone.className = "notificacao-icone";
  icone.setAttribute("aria-hidden", "true");
  icone.textContent = tipoDetectado === "sucesso" ? "✓" : tipoDetectado === "erro" ? "!" : "i";

  const conteudo = document.createElement("span");
  conteudo.className = "notificacao-texto";
  conteudo.textContent = texto;

  const fechar = document.createElement("button");
  fechar.className = "notificacao-fechar";
  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar notificação");
  fechar.textContent = "×";
  fechar.addEventListener("click", () => aviso.remove());

  aviso.append(icone, conteudo, fechar);
  container.appendChild(aviso);
  requestAnimationFrame(() => aviso.classList.add("visivel"));
  window.setTimeout(() => {
    aviso.classList.remove("visivel");
    window.setTimeout(() => aviso.remove(), 250);
  }, tipoDetectado === "erro" ? 6500 : 4500);
}


// Carrega o catálogo exclusivamente do Supabase, sem misturar produtos fixos do JavaScript.
async function carregarProdutosSupabase() {
  const cliente = window.supabaseClient;
  if (!cliente) {
    console.error("Nivalle: cliente Supabase indisponível. Confira js/supabase.js.");
    return;
  }

  try {
    const { data, error } = await cliente
      .from("produtos")
      .select("id, nome, descricao, categoria, preco, imagem, segunda_imagem, estoque")
      .order("id", { ascending: true });

    if (error) throw error;

    // Converte o caminho/URL salvo no banco em um endereço que o navegador consiga abrir.
    function resolverImagem(valor) {
      const caminho = String(valor || "").trim();
      if (!caminho) return "";
      if (/^https?:\/\//i.test(caminho)) return caminho;
      if (caminho.startsWith("img/") || caminho.startsWith("./") || caminho.startsWith("../")) {
        return caminho;
      }

      // Arquivos enviados para o bucket público "produtos" podem ser salvos no banco
      // apenas pelo nome, por exemplo: anel.jpg.
      const { data: arquivo } = cliente.storage.from("produtos").getPublicUrl(caminho);
      return arquivo?.publicUrl || "";
    }

    const produtosDoBanco = (data || []).map(registro => {
      const imagemPrincipal = resolverImagem(registro.imagem);
      const imagemSecundaria = resolverImagem(registro.segunda_imagem);
      const imagens = [imagemPrincipal, imagemSecundaria].filter(Boolean);

      return {
        id: registro.id,
        nome: registro.nome || "Produto Nivalle",
        categoria: registro.categoria || "Bijuterias",
        preco: Number(registro.preco) || 0,
        descricao: registro.descricao || "Conheça esta peça da coleção Nivalle.",
        imagens: imagens.length ? imagens : ["img/Anel.jpg"],
        estoque: Number(registro.estoque) || 0,
        origem: "supabase"
      };
    });

    // Atualiza a lista compartilhada sem manter nenhum catálogo fixo antigo.
    produtos.splice(0, produtos.length, ...produtosDoBanco);
    mostrarProdutos();
    window.NivalleProdutos = produtos;
    console.info(`Nivalle: ${produtos.length} produto(s) carregado(s) do Supabase.`);
  } catch (erro) {
    console.error("Nivalle: não foi possível carregar os produtos do Supabase.", erro.message || erro);
    const area = document.getElementById("listaProdutos");
    if (area) {
      area.innerHTML = '<p class="nenhum-produto">Não foi possível carregar os produtos agora. Confira a conexão com o Supabase.</p>';
    }
  }
}

// 3. PESQUISA, FILTROS E EXIBIÇÃO DO CATÁLOGO
// Padroniza singular/plural e acentos para comparar os botões com o Supabase.
// Ex.: "Anéis" (botão) e "Anel" (banco) passam a representar a mesma categoria.
function normalizarCategoria(valor) {
  const texto = String(valor || "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const categorias = {
    "anel": "anel", "aneis": "anel",
    "colar": "colar", "colares": "colar",
    "brinco": "brinco", "brincos": "brinco",
    "pulseira": "pulseira", "pulseiras": "pulseira"
  };

  return categorias[texto] || texto;
}

function normalizarPesquisa(valor) {
  return String(valor || "").toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/)
    .map(normalizarCategoria).join(" ");
}

function obterProdutosVisiveis() {
  const pesquisa = normalizarPesquisa(document.getElementById("pesquisa").value);
  const termos = pesquisa.split(" ").filter(Boolean);
  return produtos.filter(produto => {
    const categoriaOk = categoriaAtual === "Todos" || normalizarCategoria(produto.categoria) === normalizarCategoria(categoriaAtual);
    const texto = normalizarPesquisa(`${produto.nome} ${produto.categoria} ${produto.descricao || ""}`);
    const pesquisaOk = termos.every(termo => texto.includes(termo));
    let precoOk = true;
    if (filtroPrecoAtual === "1000") precoOk = produto.preco <= 1000;
    else if (filtroPrecoAtual === "2000") precoOk = produto.preco <= 2000;
    else if (filtroPrecoAtual === "3000") precoOk = produto.preco <= 3000;
    else if (filtroPrecoAtual === "2001") precoOk = produto.preco > 2000;
    return categoriaOk && pesquisaOk && precoOk;
  });
}

function mostrarProdutos() {
  const area = document.getElementById("listaProdutos");
  const lista = obterProdutosVisiveis();
  area.innerHTML = "";
  if (!lista.length) {
    area.innerHTML = '<p class="nenhum-produto">Não encontramos peças com esses filtros. Experimente outra categoria ou faixa de preço.</p>';
    return;
  }

  lista.forEach(produto => {
    const indice = imagensAtuais[produto.id] || 0;
    const card = document.createElement("article");
    card.className = "produto";
    card.innerHTML = `
      <div class="produto-foto" role="button" tabindex="0" aria-label="Ver detalhes de ${produto.nome}">
        <img src="${produto.imagens[indice]}" alt="${produto.nome}" loading="lazy">
        <span class="foto-contador">${indice + 1} / ${produto.imagens.length}</span>
        <button class="seta-foto anterior" type="button" aria-label="Foto anterior">‹</button>
        <button class="seta-foto proxima" type="button" aria-label="Próxima foto">›</button>
        <span class="ver-produto">Ver peça <span>↗</span></span>
      </div>
      <div class="produto-info">
        <span class="produto-categoria">${produto.categoria}</span>
        <h3><button class="titulo-produto" type="button">${produto.nome}</button></h3>
        <p class="preco">${formatarPreco(produto.preco)}</p>
        <p class="estoque-produto ${produto.estoque > 0 ? "disponivel" : "esgotado"}">${produto.estoque > 0 ? `${produto.estoque} ${produto.estoque === 1 ? "unidade disponível" : "unidades disponíveis"}` : "Produto esgotado"}</p>
        <button class="botao-detalhes" type="button">Ver detalhes <span>↗</span></button>
      </div>`;
    const imagemCard = card.querySelector(".produto-foto img");
    const contadorFoto = card.querySelector(".foto-contador");
    // Ao passar o mouse, mostra a segunda imagem; ao sair, restaura a imagem selecionada.
    if (produto.imagens.length > 1) {
      const restaurarFoto = () => {
        const indiceAtual = imagensAtuais[produto.id] || 0;
        imagemCard.src = produto.imagens[indiceAtual];
        contadorFoto.textContent = `${indiceAtual + 1} / ${produto.imagens.length}`;
      };
      card.querySelector(".produto-foto").addEventListener("mouseenter", () => {
        imagemCard.src = produto.imagens[1];
        contadorFoto.textContent = `2 / ${produto.imagens.length}`;
      });
      card.querySelector(".produto-foto").addEventListener("mouseleave", restaurarFoto);
    }
    const trocarFoto = passo => {
      imagensAtuais[produto.id] = ((imagensAtuais[produto.id] || 0) + passo + produto.imagens.length) % produto.imagens.length;
      mostrarProdutos();
    };
    card.querySelector(".anterior").addEventListener("click", event => { event.stopPropagation(); trocarFoto(-1); });
    card.querySelector(".proxima").addEventListener("click", event => { event.stopPropagation(); trocarFoto(1); });
    const areaFoto = card.querySelector(".produto-foto");
    const imagemProduto = areaFoto.querySelector("img");

    // Ao passar o mouse, mostra a segunda foto disponível do produto.
    // Ao retirar o mouse, volta para a foto selecionada no catálogo.
    areaFoto.addEventListener("mouseenter", () => {
      if (produto.imagens.length > 1) {
        imagemProduto.src = produto.imagens[((imagensAtuais[produto.id] || 0) + 1) % produto.imagens.length];
      }
    });
    areaFoto.addEventListener("mouseleave", () => {
      imagemProduto.src = produto.imagens[imagensAtuais[produto.id] || 0];
    });

    areaFoto.addEventListener("click", event => {
      if (!event.target.closest(".seta-foto")) abrirDetalhes(produto.id);
    });
    card.querySelector(".produto-foto").addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); abrirDetalhes(produto.id); }
    });
    card.querySelector(".titulo-produto").addEventListener("click", () => abrirDetalhes(produto.id));
    card.querySelector(".botao-detalhes").addEventListener("click", () => abrirDetalhes(produto.id));
    area.appendChild(card);
  });
}

function selecionarCategoria(categoria) {
  document.getElementById("pesquisa").value = "";
  categoriaAtual = categoria;
  document.querySelectorAll(".categoria-card").forEach(botao => botao.classList.toggle("ativo", botao.dataset.categoria === categoria));
  mostrarProdutos();
  if (categoria !== "Todos") document.getElementById("produtos").scrollIntoView({ behavior: "smooth", block: "start" });
}

document.querySelectorAll(".categoria-card").forEach(botao => {
  botao.addEventListener("click", () => selecionarCategoria(botao.dataset.categoria));
});
document.querySelectorAll(".filtros-preco button").forEach(botao => {
  botao.addEventListener("click", () => {
    filtroPrecoAtual = botao.dataset.preco;
    document.querySelectorAll(".filtros-preco button").forEach(item => item.classList.toggle("ativo", item === botao));
    mostrarProdutos();
    document.getElementById("produtos").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});
document.getElementById("pesquisa").addEventListener("input", () => {
  categoriaAtual = "Todos";
  filtroPrecoAtual = "todos";
  document.querySelectorAll(".categoria-card").forEach(botao =>
    botao.classList.toggle("ativo", botao.dataset.categoria === "Todos" && botao === document.querySelector('.categoria-card[data-categoria="Todos"]')));
  document.querySelectorAll(".filtros-preco button").forEach(botao =>
    botao.classList.toggle("ativo", botao.dataset.preco === "todos"));
  mostrarProdutos();
});
document.getElementById("categoriaAnterior").addEventListener("click", () => document.getElementById("listaCategorias").scrollBy({ left: -300, behavior: "smooth" }));
document.getElementById("categoriaProxima").addEventListener("click", () => document.getElementById("listaCategorias").scrollBy({ left: 300, behavior: "smooth" }));

// 4. DETALHES DO PRODUTO, GALERIA, ZOOM E RECOMENDAÇÕES
function abrirDetalhes(id) {
  produtoDetalheAtual = produtos.find(produto => produto.id === id);
  if (!produtoDetalheAtual) return;
  indiceFotoDetalhe = imagensAtuais[id] || 0;
  zoomAtivo = false;
  document.getElementById("categoriaDetalhe").textContent = produtoDetalheAtual.categoria;
  document.getElementById("nomeDetalhe").textContent = produtoDetalheAtual.nome;
  document.getElementById("descricaoDetalhe").textContent = produtoDetalheAtual.descricao;
  document.getElementById("precoDetalhe").textContent = formatarPreco(produtoDetalheAtual.preco);
  let estoqueDetalhe = document.getElementById("estoqueDetalhe");
  if (!estoqueDetalhe) {
    estoqueDetalhe = document.createElement("p");
    estoqueDetalhe.id = "estoqueDetalhe";
    estoqueDetalhe.className = "estoque-detalhe";
    document.getElementById("precoDetalhe").insertAdjacentElement("afterend", estoqueDetalhe);
  }
  estoqueDetalhe.textContent = produtoDetalheAtual.estoque > 0
    ? `${produtoDetalheAtual.estoque} ${produtoDetalheAtual.estoque === 1 ? "unidade disponível" : "unidades disponíveis"}`
    : "Produto esgotado";
  estoqueDetalhe.classList.toggle("esgotado", produtoDetalheAtual.estoque <= 0);
  const botaoAdicionar = document.getElementById("adicionarDetalhe");
  botaoAdicionar.disabled = produtoDetalheAtual.estoque <= 0;
  botaoAdicionar.innerHTML = produtoDetalheAtual.estoque > 0 ? 'Adicionar à sacola <span>♡</span>' : 'Produto esgotado';
  document.getElementById("areaZoom").classList.remove("zoomado");
  desenharGaleria();
  mostrarRelacionados();
  renderizarAvaliacoes(produtoDetalheAtual.id);
  document.getElementById("modal").classList.add("aberto");
  document.body.classList.add("modal-aberto");
  document.getElementById("fecharModal").focus();
}

function desenharGaleria() {
  if (!produtoDetalheAtual) return;
  const imagem = document.getElementById("imagemDetalhe");
  imagem.src = produtoDetalheAtual.imagens[indiceFotoDetalhe];
  imagem.alt = `${produtoDetalheAtual.nome}, foto ${indiceFotoDetalhe + 1}`;
  imagem.style.transformOrigin = "center center";
  document.getElementById("miniaturas").innerHTML = "";
  produtoDetalheAtual.imagens.forEach((src, indice) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `miniatura ${indice === indiceFotoDetalhe ? "ativa" : ""}`;
    botao.setAttribute("aria-label", `Ver foto ${indice + 1}`);
    botao.innerHTML = `<img src="${src}" alt="">`;
    botao.addEventListener("click", () => {
      indiceFotoDetalhe = indice;
      zoomAtivo = false;
      document.getElementById("areaZoom").classList.remove("zoomado");
      desenharGaleria();
    });
    document.getElementById("miniaturas").appendChild(botao);
  });
  document.getElementById("botaoZoom").classList.toggle("ativo", zoomAtivo);
  document.getElementById("zoomInstrucao").textContent = zoomAtivo ? "Mova o cursor para explorar os detalhes" : "Ative o zoom para observar os detalhes";
}

function trocarFotoDetalhe(passo) {
  if (!produtoDetalheAtual) return;
  indiceFotoDetalhe = (indiceFotoDetalhe + passo + produtoDetalheAtual.imagens.length) % produtoDetalheAtual.imagens.length;
  imagensAtuais[produtoDetalheAtual.id] = indiceFotoDetalhe;
  zoomAtivo = false;
  document.getElementById("areaZoom").classList.remove("zoomado");
  desenharGaleria();
  mostrarProdutos();
}

function mostrarRelacionados() {
  const relacionados = produtos.filter(p => normalizarCategoria(p.categoria) === normalizarCategoria(produtoDetalheAtual.categoria) && p.id !== produtoDetalheAtual.id);
  const extras = produtos.filter(p => normalizarCategoria(p.categoria) !== normalizarCategoria(produtoDetalheAtual.categoria));
  const sugestoes = [...relacionados.slice(0, 3), ...extras.slice(0, Math.max(0, 4 - relacionados.slice(0, 3).length))].slice(0, 4);
  const area = document.getElementById("listaRelacionados");
  area.innerHTML = "";
  sugestoes.forEach(produto => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "relacionado";
    item.innerHTML = `<img src="${produto.imagens[0]}" alt="${produto.nome}"><span class="relacionado-categoria">${produto.categoria}</span><strong>${produto.nome}</strong><span class="relacionado-preco">${formatarPreco(produto.preco)}</span>`;
    item.addEventListener("click", () => abrirDetalhes(produto.id));
    area.appendChild(item);
  });
}

function fecharDetalhes() {
  document.getElementById("modal").classList.remove("aberto");
  document.body.classList.remove("modal-aberto");
  zoomAtivo = false;
}

document.getElementById("fecharModal").addEventListener("click", fecharDetalhes);
document.getElementById("modal").addEventListener("click", event => {
  if (event.target.id === "modal") fecharDetalhes();
});
document.getElementById("botaoZoom").addEventListener("click", () => {
  zoomAtivo = !zoomAtivo;
  document.getElementById("areaZoom").classList.toggle("zoomado", zoomAtivo);
  document.getElementById("botaoZoom").classList.toggle("ativo", zoomAtivo);
  document.getElementById("zoomInstrucao").textContent = zoomAtivo ? "Mova o cursor para explorar os detalhes" : "Ative o zoom para observar os detalhes";
  if (!zoomAtivo) document.getElementById("imagemDetalhe").style.transformOrigin = "center center";
});
document.getElementById("areaZoom").addEventListener("mousemove", event => {
  if (!zoomAtivo) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  document.getElementById("imagemDetalhe").style.transformOrigin = `${x}% ${y}%`;
});
document.getElementById("areaZoom").addEventListener("mouseleave", () => {
  if (!zoomAtivo) document.getElementById("imagemDetalhe").style.transformOrigin = "center center";
});
document.addEventListener("keydown", event => {
  if (!document.getElementById("modal").classList.contains("aberto")) {
    if (event.key === "Escape") { fecharSacola(); fecharCheckout(); document.getElementById("confirmacaoPedido").classList.remove("aberto"); }
    return;
  }
  if (event.key === "Escape") fecharDetalhes();
  if (event.key === "ArrowLeft") trocarFotoDetalhe(-1);
  if (event.key === "ArrowRight") trocarFotoDetalhe(1);
});

// 5. SACOLA DE COMPRAS
// Adiciona itens, atualiza quantidades e calcula o subtotal.
function adicionarNaSacola(id) {
  const produto = produtos.find(p => p.id === id);
  if (!produto) return;
  if (Number(produto.estoque) <= 0) {
    mostrarNotificacao("Este produto está esgotado no momento.", "erro");
    return;
  }
  const existente = sacola.find(item => item.id === id);
  if (existente) {
    if (existente.quantidade >= Number(produto.estoque)) {
      mostrarNotificacao(`Só temos ${produto.estoque} unidade(s) de ${produto.nome} em estoque.`, "info");
      return;
    }
    existente.quantidade++;
  } else sacola.push({ ...produto, quantidade: 1 });
  atualizarSacola();
  fecharDetalhes();
  const mensagem = document.getElementById("mensagemSacola");
  mensagem.textContent = `${produto.nome} foi adicionado à sua sacola.`;
  mensagem.classList.add("visivel");
  window.setTimeout(() => mensagem.classList.remove("visivel"), 2800);
}
document.getElementById("adicionarDetalhe").addEventListener("click", () => {
  if (produtoDetalheAtual) adicionarNaSacola(produtoDetalheAtual.id);
});

function atualizarSacola() {
  const quantidade = sacola.reduce((total, item) => total + item.quantidade, 0);
  const subtotal = sacola.reduce((total, item) => total + item.preco * item.quantidade, 0);
  document.getElementById("quantidade").textContent = quantidade;
  document.getElementById("subtotalSacola").textContent = formatarPreco(subtotal);
  const botaoCheckout = document.getElementById("iniciarCheckout");
  if (botaoCheckout) botaoCheckout.disabled = sacola.length === 0;
  const area = document.getElementById("itensSacola");
  area.innerHTML = "";
  if (!sacola.length) {
    area.innerHTML = '<p class="sacola-vazia">Sua sacola está esperando por uma joia especial.</p>';
    return;
  }
  sacola.forEach(item => {
    const linha = document.createElement("div");
    linha.className = "item-sacola";
    linha.innerHTML = `<img src="${item.imagens[0]}" alt="${item.nome}"><div class="item-sacola-info"><strong>${item.nome}</strong><span>${formatarPreco(item.preco)}</span><div class="quantidade-controle"><button type="button" aria-label="Diminuir quantidade">−</button><span>${item.quantidade}</span><button type="button" aria-label="Aumentar quantidade">+</button></div></div><button class="remover-item" type="button" aria-label="Remover ${item.nome}">×</button>`;
    const botoes = linha.querySelectorAll(".quantidade-controle button");
    botoes[0].addEventListener("click", () => alterarQuantidade(item.id, -1));
    botoes[1].addEventListener("click", () => alterarQuantidade(item.id, 1));
    linha.querySelector(".remover-item").addEventListener("click", () => {
      sacola = sacola.filter(produto => produto.id !== item.id);
      atualizarSacola();
    });
    area.appendChild(linha);
  });
}
function alterarQuantidade(id, delta) {
  const item = sacola.find(produto => produto.id === id);
  if (!item) return;
  const novaQuantidade = item.quantidade + delta;
  if (delta > 0 && novaQuantidade > Number(item.estoque)) {
    mostrarNotificacao(`Só temos ${item.estoque} unidade(s) de ${item.nome} em estoque.`, "info");
    return;
  }
  item.quantidade = novaQuantidade;
  if (item.quantidade <= 0) sacola = sacola.filter(produto => produto.id !== id);
  atualizarSacola();
}
// 6. FINALIZAÇÃO DA COMPRA (CHECKOUT DEMONSTRATIVO)
// Preenche os campos a partir do perfil salvo neste navegador.
function preencherCheckoutComPerfil() {
  const perfil = obterPerfilSalvo();
  if (!perfil) return;
  const form = document.getElementById("formCheckout");
  ["nome", "email", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "estado"].forEach(campo => {
    if (perfil[campo] && form.elements[campo] && !form.elements[campo].value) form.elements[campo].value = perfil[campo];
  });
}
function abrirCheckout() {
  if (!sacola.length) {
    const mensagem = document.getElementById("mensagemSacola");
    mensagem.textContent = "Adicione uma joia à sacola antes de finalizar a compra.";
    mensagem.classList.add("visivel");
    window.setTimeout(() => mensagem.classList.remove("visivel"), 2800);
    return;
  }
  const totalItens = sacola.reduce((total, item) => total + item.quantidade, 0);
  const subtotal = sacola.reduce((total, item) => total + item.preco * item.quantidade, 0);
  preencherCheckoutComPerfil();
  document.getElementById("resumoQuantidade").textContent = `${totalItens} ${totalItens === 1 ? "item" : "itens"}`;
  document.getElementById("resumoSubtotal").textContent = formatarPreco(subtotal);
  fecharSacola();
  document.getElementById("checkoutOverlay").classList.add("aberto");
  document.body.classList.add("modal-aberto");
  document.getElementById("fecharCheckout").focus();
}
function fecharCheckout() {
  document.getElementById("checkoutOverlay").classList.remove("aberto");
  if (!document.getElementById("modal").classList.contains("aberto")) document.body.classList.remove("modal-aberto");
}
document.getElementById("iniciarCheckout").addEventListener("click", abrirCheckout);
document.getElementById("fecharCheckout").addEventListener("click", fecharCheckout);
document.getElementById("checkoutOverlay").addEventListener("click", event => {
  if (event.target.id === "checkoutOverlay") fecharCheckout();
});
document.getElementById("fecharConfirmacao").addEventListener("click", () => {
  document.getElementById("confirmacaoPedido").classList.remove("aberto");
  document.body.classList.remove("modal-aberto");
});
document.getElementById("formCheckout").addEventListener("submit", async event => {
  event.preventDefault();
  if (!sacola.length) return;
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const cliente = window.supabaseClient;
  if (!cliente) { mostrarNotificacao("Não foi possível conectar ao Supabase. Atualize a página e tente novamente."); return; }

  // Os pedidos pertencem a uma conta autenticada (pedidos.usuario_id).
  const { data: sessao, error: erroSessao } = await cliente.auth.getUser();
  if (erroSessao || !sessao?.user) {
    mostrarNotificacao("Para salvar seu pedido no banco, entre ou crie uma conta primeiro. Sua sacola será mantida.");
    fecharCheckout();
    await abrirConta();
    if (!sessaoNivalleConfirmada) {
      definirModoAuth("login");
      document.getElementById("tituloConta").textContent = "Entre para finalizar";
      document.getElementById("textoConta").textContent = "Entre na sua conta para registrar o pedido no Supabase.";
    }
    return;
  }

  const dados = Object.fromEntries(new FormData(form).entries());
  const total = sacola.reduce((soma, item) => soma + item.preco * item.quantidade, 0);
  const quantidade = sacola.reduce((soma, item) => soma + item.quantidade, 0);
  const botao = form.querySelector('[type="submit"]');
  const textoBotao = botao.innerHTML;
  botao.disabled = true;
  botao.textContent = "Salvando pedido...";

  try {
    const ehRetirada = dados.tipoEntrega === "retirada";
    const enderecoRetirada = "Shopping Iguatemi Campinas — Av. Iguatemi, 777, Vila Brandina, Campinas - SP, CEP 13092-902";
    const pedidoPayload = {
      forma_entrega: ehRetirada ? "retirada" : "residencia",
      status: "recebido",
      cep: ehRetirada ? null : String(dados.cep || "").trim(),
      endereco: ehRetirada ? null : String(dados.rua || "").trim(),
      numero: ehRetirada ? null : String(dados.numero || "").trim(),
      complemento: ehRetirada ? null : String(dados.complemento || "").trim(),
      bairro: ehRetirada ? null : String(dados.bairro || "").trim(),
      cidade: ehRetirada ? null : String(dados.cidade || "").trim(),
      estado: ehRetirada ? null : String(dados.estado || "").trim().toUpperCase(),
      local_retirada: ehRetirada ? enderecoRetirada : null,
      nome_cliente: String(dados.nome || "").trim(),
      email: String(dados.email || sessao.user.email || "").trim(),
      telefone: String(dados.telefone || "").trim(),
      forma_pagamento: String(dados.pagamento || "").trim()
    };
    const itensPayload = sacola.map(item => ({
      produto_id: Number(item.id),
      quantidade: Number(item.quantidade)
    }));

    // A função no banco valida o estoque, calcula o total com os preços reais,
    // cria o pedido/itens e baixa o estoque em uma única transação.
    const { data: resultadoPedido, error: erroPedido } = await cliente.rpc(
      "finalizar_pedido_nivalle",
      { p_pedido: pedidoPayload, p_itens: itensPayload }
    );
    if (erroPedido) throw new Error(`Não foi possível finalizar o pedido: ${erroPedido.message}`);
    const pedido = Array.isArray(resultadoPedido) ? resultadoPedido[0] : resultadoPedido;
    if (!pedido?.id) throw new Error("O banco não retornou o número do pedido.");
    const totalConfirmado = Number(pedido.total);

    ultimoPedido = { id: pedido.id, dados, itens: sacola.map(item => ({ nome: item.nome, quantidade: item.quantidade, preco: item.preco })), total: totalConfirmado, criadoEm: new Date().toISOString() };
    const recebimento = ehRetirada ? " Você escolheu retirar no Shopping Iguatemi Campinas." : " Você escolheu receber no endereço informado.";
    document.getElementById("textoConfirmacao").textContent = `Obrigado, ${dados.nome}! Seu pedido nº ${pedido.id} foi salvo no banco: ${quantidade} ${quantidade === 1 ? "item" : "itens"}, total de ${formatarPreco(totalConfirmado)}.${recebimento} O pagamento continua demonstrativo e nenhuma cobrança foi feita.`;
    fecharCheckout();
    document.getElementById("confirmacaoPedido").classList.add("aberto");
    sacola = [];
    atualizarSacola();
    await carregarProdutosSupabase();
    form.reset();
    atualizarTipoEntrega();
  } catch (erro) {
    console.error("Nivalle: falha ao salvar pedido no Supabase", erro);
    mostrarNotificacao(erro.message || "Não foi possível salvar o pedido. Confira as políticas RLS e tente novamente.");
  } finally {
    botao.disabled = false;
    botao.innerHTML = textoBotao;
  }
});
function abrirSacola() {
  document.getElementById("painelSacola").classList.add("aberto");
  document.getElementById("fundoSacola").classList.add("aberto");
}
function fecharSacola() {
  document.getElementById("painelSacola").classList.remove("aberto");
  document.getElementById("fundoSacola").classList.remove("aberto");
}
document.getElementById("abrirSacola").addEventListener("click", abrirSacola);
document.getElementById("fecharSacola").addEventListener("click", fecharSacola);
document.getElementById("fundoSacola").addEventListener("click", fecharSacola);


// 7. CADASTRO / MINHA CONTA — autenticação e perfil no Supabase
// A senha é enviada diretamente ao Supabase Auth e nunca é salva no localStorage.
const CHAVE_PERFIL_NIVALLE = "nivalle_perfil_cliente_v1";
let modoAuthNivalle = "cadastro";
// Só exibimos o nome no cabeçalho depois de validar uma sessão real do Supabase.
let sessaoNivalleConfirmada = false;

function obterPerfilSalvo() {
  try { return JSON.parse(localStorage.getItem(CHAVE_PERFIL_NIVALLE) || "null"); }
  catch { return null; }
}
function salvarPerfilLocal(perfil) {
  try { localStorage.setItem(CHAVE_PERFIL_NIVALLE, JSON.stringify(perfil)); }
  catch (erro) { console.warn("Não foi possível guardar os dados auxiliares do perfil neste navegador.", erro); }
}
function perfilDosMetadados(user) {
  const meta = user?.user_metadata || {};
  return {
    nome: meta.nome || "",
    email: user?.email || meta.email || "",
    telefone: meta.telefone || "",
    cep: meta.cep || "",
    rua: meta.rua || "",
    numero: meta.numero || "",
    complemento: meta.complemento || "",
    bairro: meta.bairro || "",
    cidade: meta.cidade || "",
    estado: meta.estado || ""
  };
}
// Converte os dados do perfil para as colunas da tabela public.perfis.
function payloadPerfilBanco(user, perfil) {
  const rua = String(perfil.rua || "").trim();
  const numero = String(perfil.numero || "").trim();
  const complemento = String(perfil.complemento || "").trim();
  const bairro = String(perfil.bairro || "").trim();
  const cidade = String(perfil.cidade || "").trim();
  const estado = String(perfil.estado || "").trim().toUpperCase();
  const partesEndereco = [
    rua && numero ? `${rua}, ${numero}` : (rua || numero),
    complemento,
    bairro,
    cidade && estado ? `${cidade} - ${estado}` : (cidade || estado)
  ].filter(Boolean);
  return {
    id: user.id,
    nome: String(perfil.nome || "").trim(),
    telefone: String(perfil.telefone || "").trim(),
    cep: String(perfil.cep || "").trim(),
    endereco: partesEndereco.join(", "),
    rua,
    numero,
    complemento,
    bairro,
    cidade,
    estado
  };
}

// Persiste o perfil do cliente e devolve os dados atualizados do banco.
async function salvarPerfilNoSupabase(user, perfil) {
  const cliente = window.supabaseClient;
  if (!cliente || !user?.id) throw new Error("Não foi possível identificar a conta para salvar o perfil.");
  const payload = payloadPerfilBanco(user, perfil);
  const { data, error } = await cliente
    .from("perfis")
    .upsert(payload, { onConflict: "id" })
    .select("id, nome, telefone, cep, endereco, rua, numero, complemento, bairro, cidade, estado")
    .single();
  if (error) throw new Error(`Não foi possível salvar o perfil no Supabase: ${error.message}`);
  return {
    nome: data.nome || "",
    email: user.email || perfil.email || "",
    telefone: data.telefone || "",
    cep: data.cep || "",
    rua: data.rua || "",
    numero: data.numero || "",
    complemento: data.complemento || "",
    bairro: data.bairro || "",
    cidade: data.cidade || "",
    estado: data.estado || ""
  };
}

// Busca o perfil persistido. Se ainda não existir, cria a linha com os metadados do Auth.
async function carregarPerfilDoSupabase(user) {
  const cliente = window.supabaseClient;
  const fallback = perfilDosMetadados(user);
  const { data, error } = await cliente
    .from("perfis")
    .select("id, nome, telefone, cep, endereco, rua, numero, complemento, bairro, cidade, estado")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível carregar o perfil do Supabase: ${error.message}`);
  if (!data) return await salvarPerfilNoSupabase(user, fallback);
  // Compatibilidade com perfis antigos que guardavam somente o endereço completo.
  return {
    nome: data.nome || fallback.nome || "",
    email: user.email || fallback.email || "",
    telefone: data.telefone || fallback.telefone || "",
    cep: data.cep || fallback.cep || "",
    rua: data.rua || fallback.rua || "",
    numero: data.numero || fallback.numero || "",
    complemento: data.complemento || fallback.complemento || "",
    bairro: data.bairro || fallback.bairro || "",
    cidade: data.cidade || fallback.cidade || "",
    estado: data.estado || fallback.estado || ""
  };
}

function atualizarBotaoConta() {
  const botao = document.getElementById("abrirConta");
  if (!botao) return;
  const perfil = sessaoNivalleConfirmada ? obterPerfilSalvo() : null;
  botao.innerHTML = perfil?.nome
    ? `<span class="conta-icone">♙</span><span>Olá, ${escaparTexto(perfil.nome.split(" ")[0])}</span>`
    : '<span class="conta-icone">♙</span><span>Entrar ou cadastrar</span>';
}
function escaparTexto(valor) {
  return String(valor || "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function definirModoAuth(modo) {
  modoAuthNivalle = modo;
  const form = document.getElementById("formCadastro");
  const rotulos = [...form.querySelectorAll("label")];
  const cabecalhos = [...form.querySelectorAll("h3")];
  const grades = [...form.querySelectorAll(".checkout-grid")];
  const ehCadastro = modo !== "login";
  const ehPerfil = modo === "perfil";

  // No login, somente e-mail e senha ficam visíveis. No perfil, mostramos os dados sem pedir senha.
  rotulos.forEach(rotulo => {
    const nome = rotulo.querySelector("input")?.name;
    rotulo.hidden = modo === "login" && !["email", "senha"].includes(nome);
  });
  cabecalhos.forEach((h3, indice) => { h3.hidden = modo === "login" || (ehPerfil && indice === 2); });
  // No login, escondemos somente o bloco de endereço. O bloco da senha precisa continuar visível.
  grades.forEach((grade, indice) => { grade.hidden = modo === "login" && indice === 1; });
  document.getElementById("areaSenhaCadastro").hidden = ehPerfil;
  document.getElementById("senhaCadastro").closest("label").hidden = ehPerfil;
  document.getElementById("confirmarSenhaCadastro").closest("label").hidden = !ehCadastro || ehPerfil;
  document.getElementById("senhaCadastro").required = !ehPerfil;
  document.getElementById("confirmarSenhaCadastro").required = modo === "cadastro";
  form.elements.email.readOnly = ehPerfil;
  form.elements.nome.required = ehCadastro;
  form.elements.telefone.required = ehCadastro;
  document.getElementById("tituloConta").textContent = ehPerfil ? "Minha conta" : (ehCadastro ? "Criar minha conta" : "Entrar na minha conta");
  document.getElementById("textoConta").textContent = ehPerfil
    ? "Confira os dados associados à sua conta."
    : (ehCadastro ? "Cadastre seus dados para uma experiência mais prática." : "Entre com o e-mail e a senha da sua conta Nivalle.");
  document.getElementById("botaoSalvarConta").innerHTML = ehPerfil ? "Atualizar dados <span>✓</span>" : (ehCadastro ? "Criar cadastro <span>✓</span>" : "Entrar <span>→</span>");
  document.getElementById("alternarAuth").hidden = ehPerfil;
  document.getElementById("reenviarConfirmacao").hidden = modo !== "login";
  document.getElementById("sairConta").hidden = !ehPerfil;
  document.getElementById("alternarAuth").textContent = ehCadastro ? "Já tem uma conta? Entrar" : "Ainda não tem conta? Criar cadastro";
  document.getElementById("avisoCadastro").textContent = ehPerfil
    ? "Seus dados são associados à conta do Supabase."
    : (ehCadastro ? "Sua conta será criada com autenticação do Supabase. Nunca armazenamos sua senha no código do site." : "Use o e-mail e a senha cadastrados. Se a confirmação por e-mail estiver ativada, confirme seu endereço antes de entrar.");
  document.getElementById("erroCadastro").textContent = "";
}
async function abrirConta() {
  const form = document.getElementById("formCadastro");
  form.reset();
  document.getElementById("erroCadastro").textContent = "";

  // Confere a sessão real; não usa apenas o perfil antigo salvo no navegador.
  const cliente = window.supabaseClient;
  let user = null;
  if (cliente) {
    const { data } = await cliente.auth.getUser();
    user = data?.user || null;
  }
  if (user) {
    try {
      const perfil = await carregarPerfilDoSupabase(user);
      salvarPerfilLocal(perfil);
      ["nome", "email", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "estado"].forEach(campo => {
        if (form.elements[campo]) form.elements[campo].value = perfil[campo] || "";
      });
      definirModoAuth("perfil");
      document.getElementById("tituloConta").textContent = "Minha conta";
      document.getElementById("textoConta").textContent = `Você está conectado como ${user.email}.`;
      document.getElementById("avisoCadastro").textContent = "Seus dados são carregados e salvos no banco de dados da Nivalle.";
    } catch (erro) {
      document.getElementById("erroCadastro").textContent = erro.message || "Não foi possível carregar seus dados do banco.";
      const perfil = perfilDosMetadados(user);
      salvarPerfilLocal(perfil);
      ["nome", "email", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "estado"].forEach(campo => {
        if (form.elements[campo]) form.elements[campo].value = perfil[campo] || "";
      });
      definirModoAuth("perfil");
    }
  } else {
    definirModoAuth("cadastro");
  }
  document.getElementById("contaOverlay").classList.add("aberto");
  document.body.classList.add("modal-aberto");
}
function fecharConta() {
  document.getElementById("contaOverlay").classList.remove("aberto");
  if (!document.getElementById("checkoutOverlay").classList.contains("aberto") && !document.getElementById("modal").classList.contains("aberto")) document.body.classList.remove("modal-aberto");
}
document.getElementById("abrirConta").addEventListener("click", abrirConta);
document.getElementById("fecharConta").addEventListener("click", fecharConta);
document.getElementById("contaOverlay").addEventListener("click", event => { if (event.target.id === "contaOverlay") fecharConta(); });
document.getElementById("alternarAuth").addEventListener("click", () => {
  definirModoAuth(modoAuthNivalle === "cadastro" ? "login" : "cadastro");
});

// Reenvia o e-mail de confirmação para uma conta que ainda não foi confirmada.
document.getElementById("reenviarConfirmacao").addEventListener("click", async () => {
  const cliente = window.supabaseClient;
  const email = String(document.querySelector('#formCadastro [name="email"]').value || "").trim();
  const erroEl = document.getElementById("erroCadastro");
  const botao = document.getElementById("reenviarConfirmacao");
  erroEl.style.color = "#a22b2b";
  if (!cliente) {
    erroEl.textContent = "A conexão com o Supabase não foi iniciada. Atualize a página e tente novamente.";
    return;
  }
  if (!email) {
    erroEl.textContent = "Digite seu e-mail no campo acima antes de solicitar outro link.";
    document.querySelector('#formCadastro [name="email"]').focus();
    return;
  }
  botao.disabled = true;
  erroEl.textContent = "Solicitando novo e-mail de confirmação...";
  erroEl.style.color = "#786b60";
  try {
    const emailRedirectTo = window.location.origin + window.location.pathname;
    const { error } = await cliente.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo }
    });
    if (error) throw error;
    erroEl.style.color = "#28633a";
    erroEl.textContent = "Se esse endereço estiver cadastrado e precisar de confirmação, enviaremos um novo link. Confira também o spam e use o e-mail mais recente.";
  } catch (erro) {
    erroEl.style.color = "#a22b2b";
    erroEl.textContent = erro.message || "Não foi possível reenviar a confirmação. Confira o e-mail e tente novamente.";
  } finally {
    botao.disabled = false;
  }
});
document.getElementById("sairConta").addEventListener("click", async () => {
  try {
    const { error } = await window.supabaseClient.auth.signOut();
    if (error) throw error;
    sessaoNivalleConfirmada = false;
    localStorage.removeItem(CHAVE_PERFIL_NIVALLE);
    atualizarBotaoConta();
    fecharConta();
    document.getElementById("mensagemConta").textContent = "Você saiu da sua conta.";
    document.getElementById("mensagemConta").classList.add("visivel");
    setTimeout(() => document.getElementById("mensagemConta").classList.remove("visivel"), 2500);
  } catch (erro) {
    document.getElementById("erroCadastro").textContent = erro.message || "Não foi possível sair da conta.";
  }
});
document.getElementById("formCadastro").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;

  const cliente = window.supabaseClient;
  const erroEl = document.getElementById("erroCadastro");
  const botao = document.getElementById("botaoSalvarConta");
  if (!cliente) {
    erroEl.textContent = "Não foi possível iniciar a conexão. Atualize a página e tente novamente.";
    return;
  }
  const dados = Object.fromEntries(new FormData(form).entries());
  const modo = modoAuthNivalle;
  botao.disabled = true;
  erroEl.textContent = "";

  try {
    let resultado;
    if (modo === "login") {
      resultado = await cliente.auth.signInWithPassword({
        email: String(dados.email || "").trim(),
        password: dados.senha
      });
    } else if (modo === "perfil") {
      const { data: userData, error: userError } = await cliente.auth.getUser();
      if (userError || !userData?.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const perfilMeta = {};
      ["nome", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "estado"].forEach(campo => {
        perfilMeta[campo] = String(dados[campo] || "").trim();
      });
      const { data, error } = await cliente.auth.updateUser({ data: perfilMeta });
      if (error) throw error;
      const perfil = await salvarPerfilNoSupabase(data.user, { ...perfilMeta, email: data.user.email || dados.email });
      salvarPerfilLocal(perfil);
      atualizarBotaoConta();
      preencherCheckoutComPerfil();
      document.getElementById("mensagemConta").textContent = "Dados da conta atualizados!";
      document.getElementById("mensagemConta").classList.add("visivel");
      setTimeout(() => document.getElementById("mensagemConta").classList.remove("visivel"), 2500);
      fecharConta();
      return;
    } else {
      if (dados.senha !== dados.confirmarSenha) throw new Error("As senhas não são iguais. Confira e tente novamente.");
      const metadados = {};
      ["nome", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "estado"].forEach(campo => {
        metadados[campo] = String(dados[campo] || "").trim();
      });
      resultado = await cliente.auth.signUp({
        email: String(dados.email || "").trim(),
        password: dados.senha,
        options: {
          data: metadados,
          emailRedirectTo: window.location.origin + window.location.pathname
        }
      });
    }

    if (resultado.error) throw resultado.error;
    const user = resultado.data?.user;
    const session = resultado.data?.session;
    if (modo === "login") {
      if (!user) throw new Error("Não foi possível confirmar a conta. Confira o e-mail e a senha.");
      const perfil = await carregarPerfilDoSupabase(user);
      sessaoNivalleConfirmada = true;
      salvarPerfilLocal(perfil);
      atualizarBotaoConta();
      preencherCheckoutComPerfil();
      document.getElementById("mensagemConta").textContent = "Login realizado com sucesso!";
      document.getElementById("mensagemConta").classList.add("visivel");
      fecharConta();
      setTimeout(() => document.getElementById("mensagemConta").classList.remove("visivel"), 2500);
    } else if (session && user) {
      const perfil = await salvarPerfilNoSupabase(user, perfilDosMetadados(user));
      sessaoNivalleConfirmada = true;
      salvarPerfilLocal(perfil);
      atualizarBotaoConta();
      preencherCheckoutComPerfil();
      document.getElementById("mensagemConta").textContent = "Conta criada e login realizado!";
      document.getElementById("mensagemConta").classList.add("visivel");
      fecharConta();
      setTimeout(() => document.getElementById("mensagemConta").classList.remove("visivel"), 2500);
    } else {
      erroEl.style.color = "#28633a";
      erroEl.textContent = "Cadastro criado! Confira sua caixa de entrada para confirmar o e-mail e depois entre na sua conta.";
      form.elements.senha.value = "";
      form.elements.confirmarSenha.value = "";
    }
  } catch (erro) {
    const mensagem = erro?.message || "Não foi possível concluir a operação.";
    erroEl.style.color = "#a22b2b";
    if (/invalid login credentials/i.test(mensagem)) erroEl.textContent = "E-mail ou senha incorretos.";
    else if (/user already registered/i.test(mensagem)) erroEl.textContent = "Este e-mail já tem uma conta. Clique em “Já tem uma conta? Entrar”.";
    else erroEl.textContent = mensagem;
  } finally {
    botao.disabled = false;
  }
});

// Restaura o nome exibido no cabeçalho quando há sessão válida no Supabase.
window.addEventListener("DOMContentLoaded", async () => {
  if (!window.supabaseClient) return;
  try {
    const { data, error } = await window.supabaseClient.auth.getUser();
    if (error) throw error;
    if (data?.user) {
      sessaoNivalleConfirmada = true;
      try {
        salvarPerfilLocal(await carregarPerfilDoSupabase(data.user));
      } catch (erroPerfil) {
        console.warn("Não foi possível carregar o perfil da tabela perfis; usando metadados do Auth como alternativa.", erroPerfil);
        salvarPerfilLocal(perfilDosMetadados(data.user));
      }
    } else {
      sessaoNivalleConfirmada = false;
      localStorage.removeItem(CHAVE_PERFIL_NIVALLE);
    }
    atualizarBotaoConta();
  } catch (erro) {
    console.warn("Não foi possível recuperar a sessão do Supabase.", erro);
  }
}, { once: true });

// 8. AVALIAÇÕES DOS PRODUTOS — persistência no Supabase.
async function renderizarAvaliacoes(produtoId) {
  const resumo = document.getElementById("resumoAvaliacoes");
  const area = document.getElementById("listaAvaliacoes");
  if (!resumo || !area) return;
  const cliente = window.supabaseClient;
  if (!cliente) {
    resumo.textContent = "Não foi possível conectar para carregar as avaliações.";
    area.innerHTML = "";
    return;
  }

  resumo.textContent = "Carregando avaliações...";
  area.innerHTML = "";
  try {
    const { data, error } = await cliente
      .from("avaliacoes")
      .select("id, nome, nota, comentario, criado_em")
      .eq("produto_id", Number(produtoId))
      .order("criado_em", { ascending: false });
    if (error) throw error;
    const lista = data || [];
    if (!lista.length) {
      resumo.textContent = "Ainda não há avaliações para esta peça. Entre na sua conta para ser a primeira pessoa a avaliar!";
      return;
    }
    const media = lista.reduce((soma, item) => soma + Number(item.nota), 0) / lista.length;
    resumo.innerHTML = `<strong>${media.toFixed(1).replace(".", ",")} / 5</strong> <span class="estrelas-avaliacao">${"★".repeat(Math.round(media))}${"☆".repeat(5-Math.round(media))}</span> <span>(${lista.length} ${lista.length === 1 ? "avaliação" : "avaliações"})</span>`;
    lista.forEach(item => {
      const card = document.createElement("article");
      card.className = "avaliacao-cliente";
      const dataFormatada = item.criado_em ? new Date(item.criado_em).toLocaleDateString("pt-BR") : "";
      card.innerHTML = `<div class="avaliacao-cliente-topo"><strong>${escaparTexto(item.nome || "Cliente Nivalle")}</strong><span class="estrelas-avaliacao">${"★".repeat(Number(item.nota))}${"☆".repeat(5-Number(item.nota))}</span></div><p>${escaparTexto(item.comentario)}</p><small>${dataFormatada}</small>`;
      area.appendChild(card);
    });
  } catch (erro) {
    console.error("Nivalle: não foi possível carregar avaliações", erro);
    resumo.textContent = "Não foi possível carregar as avaliações. Confira as políticas RLS da tabela avaliacoes.";
  }
}

document.getElementById("formAvaliacao")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!produtoDetalheAtual) return;
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const cliente = window.supabaseClient;
  if (!cliente) { mostrarNotificacao("Não foi possível conectar ao Supabase."); return; }

  const { data: sessao, error: erroSessao } = await cliente.auth.getUser();
  if (erroSessao || !sessao?.user) {
    mostrarNotificacao("Para publicar uma avaliação, entre ou crie uma conta primeiro.");
    await abrirConta();
    if (!sessaoNivalleConfirmada) {
      definirModoAuth("login");
      document.getElementById("tituloConta").textContent = "Entre para avaliar";
      document.getElementById("textoConta").textContent = "Entre na sua conta para salvar sua avaliação no Supabase.";
    }
    return;
  }

  const dados = Object.fromEntries(new FormData(form).entries());
  const botao = form.querySelector('[type="submit"]');
  botao.disabled = true;
  try {
    const { error } = await cliente.from("avaliacoes").insert({
      produto_id: Number(produtoDetalheAtual.id),
      usuario_id: sessao.user.id,
      nome: String(dados.nomeAvaliacao || sessao.user.user_metadata?.nome || "Cliente Nivalle").trim(),
      nota: Number(dados.notaAvaliacao),
      comentario: String(dados.comentarioAvaliacao || "").trim()
    });
    if (error) throw error;
    form.reset();
    await renderizarAvaliacoes(produtoDetalheAtual.id);
    mostrarNotificacao("Sua avaliação foi salva no Supabase!");
  } catch (erro) {
    console.error("Nivalle: falha ao salvar avaliação", erro);
    mostrarNotificacao(`Não foi possível salvar a avaliação: ${erro.message || "Confira as políticas RLS da tabela avaliacoes."}`);
  } finally {
    botao.disabled = false;
  }
});

// 9. BUSCA DE ENDEREÇO PELO CEP
// Busca de endereço pelo CEP usando o serviço público ViaCEP.
async function buscarEnderecoPorCep(formId, mostrarMensagem = true) {
  const form = document.getElementById(formId);
  if (!form || !form.elements.cep) return;
  const cepCampo = form.elements.cep;
  const status = cepCampo.closest(".campo-checkout")?.querySelector(".status-cep");
  const cep = cepCampo.value.replace(/\D/g, "");
  if (cep.length !== 8) {
    if (status && mostrarMensagem) status.textContent = "Digite um CEP válido com 8 números.";
    return;
  }
  if (status) status.textContent = "Consultando CEP...";
  const botao = form.querySelector(`.buscar-cep[data-form-cep="${formId}"]`);
  if (botao) { botao.disabled = true; botao.textContent = "Buscando…"; }
  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    if (!resposta.ok) throw new Error("Falha na consulta");
    const endereco = await resposta.json();
    if (endereco.erro) {
      if (status) status.textContent = "CEP não encontrado. Confira os números.";
      return;
    }
    const valores = {
      rua: endereco.logradouro || "",
      bairro: endereco.bairro || "",
      cidade: endereco.localidade || "",
      estado: (endereco.uf || "").toUpperCase()
    };
    Object.entries(valores).forEach(([campo, valor]) => {
      if (form.elements[campo]) form.elements[campo].value = valor;
    });
    if (status) status.textContent = "Endereço encontrado! Complete o número e o complemento.";
    form.elements.numero?.focus();
  } catch {
    if (status) status.textContent = "Não foi possível consultar agora. Preencha o endereço manualmente.";
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = "Buscar"; }
  }
}
document.querySelectorAll(".buscar-cep").forEach(botao => {
  botao.addEventListener("click", () => buscarEnderecoPorCep(botao.dataset.formCep));
});
["formCadastro", "formCheckout"].forEach(formId => {
  const campo = document.querySelector(`#${formId} [name="cep"]`);
  campo?.addEventListener("blur", () => {
    if (campo.value.replace(/\D/g, "").length === 8) buscarEnderecoPorCep(formId, false);
  });
  campo?.addEventListener("input", () => {
    const digitos = campo.value.replace(/\D/g, "").slice(0, 8);
    campo.value = digitos.length > 5 ? `${digitos.slice(0,5)}-${digitos.slice(5)}` : digitos;
  });
});

// 10. ENTREGA EM CASA OU RETIRADA NA LOJA
// Alterna campos obrigatórios de acordo com a forma de recebimento.
function atualizarTipoEntrega() {
  const retirada = document.querySelector('#formCheckout [name="tipoEntrega"]:checked')?.value === "retirada";
  const endereco = document.getElementById("enderecoEntrega");
  const painelRetirada = document.getElementById("enderecoRetirada");
  if (endereco) endereco.hidden = retirada;
  if (painelRetirada) painelRetirada.hidden = !retirada;
  ["cep", "rua", "numero", "bairro", "cidade", "estado"].forEach(nome => {
    const campo = document.querySelector(`#formCheckout [name="${nome}"]`);
    if (campo) campo.required = !retirada;
  });
}
document.querySelectorAll('#formCheckout [name="tipoEntrega"]').forEach(radio => radio.addEventListener("change", atualizarTipoEntrega));
atualizarTipoEntrega();

mostrarProdutos();
carregarProdutosSupabase();
atualizarSacola();
atualizarBotaoConta();
