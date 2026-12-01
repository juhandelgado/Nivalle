// Assistente virtual gratuito da Nivalle: JavaScript local, sem API.
(() => {
  "use strict";
  // 1. ACESSO AOS PRODUTOS E ELEMENTOS DA INTERFACE
  const $ = id => document.getElementById(id);
  const painel=$("chatbotPainel"), abrir=$("chatbotToggle"), fechar=$("chatbotFechar"), mensagens=$("chatbotMensagens"), form=$("chatbotFormulario"), entrada=$("chatbotEntrada"), sugestoes=$("chatbotSugestoes");
  if(!painel||!abrir||!mensagens||!form||!entrada)return;
  const moeda=v=>Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const normalizar=t=>String(t||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\w\s]/g," ").replace(/\s+/g," ").trim();
  const contem=(t,lista)=>lista.some(x=>t.includes(x));
  // Saudações precisam ser palavras inteiras: "colar" contém "ola".
  const saudacao=t=>/\b(?:oi|ola|bom dia|boa tarde|boa noite|tudo bem|hello)\b/.test(t);
  // 2. NAVEGAÇÃO: permite que o chatbot selecione uma categoria na loja.
  function mostrarCategoria(nome){
    const botao=[...document.querySelectorAll(".categoria-card[data-categoria]")].find(b=>b.dataset.categoria===nome);
    if(botao)botao.click();
    document.getElementById("produtos")?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  // 3. MENSAGENS: cria e exibe as mensagens na janela do chatbot.
  function mensagem(texto,tipo="bot"){
    const linha=document.createElement("div");linha.className=`chatbot-mensagem ${tipo}`;
    const balao=document.createElement("div");balao.className="chatbot-balao";balao.textContent=texto;linha.appendChild(balao);
    const hora=document.createElement("time");hora.textContent=new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});linha.appendChild(hora);mensagens.appendChild(linha);mensagens.scrollTop=mensagens.scrollHeight;
  }
  // Consulta o catálogo atualizado e mantém o contexto da conversa.
  let contexto = { categorias: [], lista: [], produto: null };
  const categorias = [
    {n:"Anéis", r:/\b(anel|aneis|aneis|alianca|aliancas)\b/},
    {n:"Brincos", r:/\b(brincos?|argolas?)\b/},
    {n:"Colares", r:/\b(colar|colares|correntes?|pingentes?)\b/},
    {n:"Pulseiras", r:/\b(pulseiras?|braceletes?)\b/}
  ];
  const palavras = t => normalizar(t).split(" ").filter(Boolean);
  const estoque = p => Number(p.estoque)>0 ? `${p.estoque} unidade(s) disponível(is)` : "Sem estoque";
  function resumo(lista, limite=5){
    contexto.lista=lista.slice(0,limite);
    return contexto.lista.map((p,i)=>`${i+1}. ${p.nome} — ${moeda(p.preco)}${Number(p.estoque)<=0?" (sem estoque)":""}`).join("\n");
  }
  function detalhe(p){
    contexto.produto=p;
    return `${p.nome}\n${p.descricao}\nCategoria: ${p.categoria}\nPreço: ${moeda(p.preco)}\nEstoque: ${estoque(p)}.`;
  }
  function responder(pergunta){
    const t=normalizar(pergunta);
    if(!t)return "Pode escrever sua dúvida?";
    const catalogo=Array.isArray(window.NivalleProdutos)?window.NivalleProdutos:[];
    const tem=r=>r.test(t);
    if(tem(/\b(pagamentos?|pagar|pix|cartao|cartoes|boleto|parcel\w*|credito|debito|dinheiro)\b/))return "O checkout oferece Pix, cartão de crédito e boleto. O pagamento é demonstrativo e não é processado. Parcelamento, débito e dinheiro não estão configurados.";
    if(tem(/\b(entrega|entregar|frete|prazo|envio|retirar|retirada|cep|endereco|shopping|localizacao|onde fica)\b/))return "Você pode escolher entrega na residência ou retirada no Shopping Iguatemi Campinas (Av. Iguatemi, 777, Vila Brandina). O ponto de retirada é ilustrativo. Frete e prazo não estão configurados.";
    if(tem(/\b(troca|trocar|devolucao|garantia|reembolso|defeito)\b/))return "A política de troca, devolução e garantia não está cadastrada. Confirme com a equipe da Nivalle.";
    if(tem(/\b(desconto|cupom|promocao|promocoes)\b/))return "Não tenho informações sobre cupons ou descontos ativos. Posso mostrar as peças com menor preço do catálogo.";
    if(tem(/\b(como comprar|como pedir|finalizar pedido|como funciona a sacola)\b/))return "Abra os detalhes da peça, adicione à sacola e finalize o pedido. O pedido é registrado no banco, mas o pagamento não é processado neste projeto.";
    if(tem(/\b(quem e voce|seu nome|voce e uma ia)\b/))return "Sou a assistente virtual da Nivalle, criada em JavaScript. Consulto o catálogo e respondo por regras, sem API de IA.";
    if(tem(/\b(categorias|o que voces vendem|tipos de produto)\b/))return "Temos anéis, brincos, colares e pulseiras. Qual categoria você quer conhecer?";
    const cats=categorias.filter(c=>c.r.test(t)).map(c=>c.n);
    const barato=tem(/barat|menor preco|em conta|econom|acessivel/), caro=tem(/mais car|maior preco/);
    const detalhes=tem(/detalh|descri|material|composicao|tamanho|medida|alergia|banho|caracteristica|informac/);
    const preco=tem(/preco|quanto custa|qual o valor|quanto e/);
    const disponivel=tem(/estoque|disponiv|tem ainda|quantas unidades/);
    const abrirP=tem(/\b(abrir|ver|mostrar)\b/);
    const ordinal=t.match(/\b(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|opcao [1-5]|numero [1-5])\b/);
    const ord=ordinal?(["primeir","segund","terceir","quart","quint"].findIndex(x=>ordinal[0].startsWith(x))+1 || Number(ordinal[0].slice(-1))):0;
    const nomeExato=catalogo.filter(p=>normalizar(p.nome).length>2 && (` ${t} `).includes(` ${normalizar(p.nome)} `)).sort((a,b)=>b.nome.length-a.nome.length);
    const ignorar=new Set(["anel","aneis","colar","colares","pulseira","pulseiras","brinco","brincos","de","da","do","com","e","a","o","em"]);
    const candidatos=catalogo.filter(p=>{const w=palavras(p.nome).filter(x=>!ignorar.has(x));return w.length>0&&w.every(x=>palavras(t).includes(x))&&(!cats.length||cats.some(c=>normalizarCategoria(c)===normalizarCategoria(p.categoria)));});
    let produto=nomeExato[0] || (ord?contexto.lista[ord-1]:null) || (candidatos.length===1?candidatos[0]:null);
    if(!produto&&!cats.length&&(detalhes||preco||disponivel||abrirP)&&!barato&&!caro)produto=contexto.produto;
    if(produto&&!barato&&!caro){
      if(abrirP&&typeof abrirDetalhes==="function"&&tem(/abrir|ver a peca|ver produto|ver foto/))abrirDetalhes(produto.id);
      return detalhe(produto)+(detalhes?"\nInformações de material, medidas e composição só podem ser confirmadas quando constam na descrição acima.":"");
    }
    if(candidatos.length>1&&!barato&&!caro&&(detalhes||preco||disponivel))return "Encontrei mais de uma peça. Qual delas?\n"+resumo(candidatos);
    const valor=pergunta.match(/(?:at[eé]|abaixo de|menos de|no m[aá]ximo|por|entre)\s*(?:R\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?)(?:\s*(?:e|a)\s*(?:R\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?))?/i);
    const presente=tem(/presente|presentear|aniversario|namorada|mae|amiga|recomend|sugest/);
    if(cats.length||barato||caro||valor||presente||disponivel||tem(/catalogo|produtos|pecas|joias|opcoes/)){
      if(!catalogo.length)return "O catálogo ainda não está disponível. Aguarde o carregamento ou confira a conexão com o Supabase.";
      const usar=cats.length?cats:tem(/todos|todas|loja inteira|geral/)?[]:contexto.categorias;
      contexto.categorias=usar;contexto.produto=null;
      let lista=catalogo.filter(p=>!usar.length||usar.some(c=>normalizarCategoria(c)===normalizarCategoria(p.categoria)));
      if(valor){const num=x=>Number(x.replace(/\./g,"").replace(",","."));const v=num(valor[1]);lista=lista.filter(p=>valor[2]?p.preco>=Math.min(v,num(valor[2]))&&p.preco<=Math.max(v,num(valor[2])):tem(/menos de|abaixo de/)?p.preco<v:p.preco<=v);}
      if(disponivel||presente)lista=lista.filter(p=>Number(p.estoque)>0);
      if(barato||valor||presente)lista.sort((a,b)=>a.preco-b.preco);else if(caro)lista.sort((a,b)=>b.preco-a.preco);
      if(cats.length===1)mostrarCategoria(cats[0]);
      if(!lista.length){contexto.lista=[];return "Não encontrei peças com esses critérios. Quer tentar outra categoria ou faixa de preço?";}
      return `${lista.length} peça(s) encontrada(s)${usar.length?" em "+usar.join(" e "):""}. ${barato?"Menores preços:":caro?"Maiores preços:":"Confira algumas opções:"}\n${resumo(lista)}\nVocê pode pedir os detalhes pelo nome ou número da opção.`;
    }
    if(detalhes||preco)return "Qual é o nome da peça? Posso consultar sua descrição, preço e estoque.";
    if(tem(/obrigad|valeu/))return "Por nada! ♡ Posso ajudar com mais alguma peça?";
    if(tem(/tchau|ate mais|ate logo/))return "Obrigada pela visita à Nivalle! ♡";
    if(saudacao(t))return "Olá! ♡ Posso ajudar a encontrar joias, comparar preços, consultar estoque e explicar o pagamento. O que procura?";
    return "Não consegui identificar sua dúvida. Experimente: ‘anéis mais baratos’, ‘pulseiras até R$ 100’, ‘detalhes da primeira opção’ ou ‘formas de pagamento’.";
  }
  // 5. ENVIO E CONTROLES: formulário, sugestões e abrir/fechar o painel.
  function enviar(texto){texto=texto.trim();if(!texto)return;mensagem(texto,"usuario");entrada.value="";window.setTimeout(()=>mensagem(responder(texto)),250);}
  function alternar(aberto){painel.hidden=!aberto;abrir.setAttribute("aria-expanded",String(aberto));if(aberto)entrada.focus();}
  abrir.addEventListener("click",()=>alternar(painel.hidden));fechar.addEventListener("click",()=>alternar(false));
  form.addEventListener("submit",e=>{e.preventDefault();enviar(entrada.value);});
  sugestoes.addEventListener("click",e=>{const b=e.target.closest("button[data-pergunta]");if(b)enviar(b.dataset.pergunta);});
})();
